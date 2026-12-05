-- Transactional email only. No backfill; a separate operator-controlled worker
-- must be configured and enabled before delivery. Keep all payloads private.
create table keep_private.email_outbox (
 id uuid primary key default gen_random_uuid(),
 dedupe text unique not null,
 kind text not null check(kind in ('support_received','support_alert','support_customer_reply','support_staff_reply','purchase','creation_started','words_ready','voice_saved','film_ready','shipped')),
 recipient text, customer_email text, reference text not null, detail text, subject text,
 state text not null default 'pending' check(state in ('pending','sending','sent','retry','unknown','failed','skipped')),
 created_at timestamptz not null default now(), next_attempt timestamptz not null default now(), attempts integer not null default 0
);
alter table keep_private.email_outbox enable row level security;
revoke all on keep_private.email_outbox from public,anon,authenticated;
create index keep_email_due on keep_private.email_outbox(next_attempt,created_at) where state in ('pending','retry');

create function keep_private.email_enqueue(p_key text,p_kind text,p_to text,p_customer text,p_ref text,p_detail text default null,p_subject text default null)
returns void language sql security definer set search_path='' as $$
 insert into keep_private.email_outbox(dedupe,kind,recipient,customer_email,reference,detail,subject)
 values(p_key,p_kind,p_to,p_customer,p_ref,p_detail,p_subject) on conflict(dedupe) do nothing;
$$;
revoke all on function keep_private.email_enqueue(text,text,text,text,text,text,text) from public,anon,authenticated;

create function keep_private.email_support_events() returns trigger language plpgsql security definer set search_path='' as $$
declare t public.keep_support_tickets%rowtype; customer text; k text;
begin
 if tg_table_name='keep_support_tickets' then
  t:=new;
 else
  select * into t from public.keep_support_tickets where id=new.ticket_id;
 end if;
 if t.owner_id is null then customer:=nullif(t.contact_email,'');
 else select email into customer from auth.users where id=t.owner_id and email_confirmed_at is not null;
 end if;
 if tg_table_name='keep_support_tickets' then
  perform keep_private.email_enqueue('support:'||t.id||':receipt','support_received',customer,null,t.id::text);
  perform keep_private.email_enqueue('support:'||t.id||':alert','support_alert',null,customer,t.id::text,t.description,t.subject);
 else
  if new.sender='support' then k:='support_staff_reply';
  else k:='support_customer_reply'; end if;
  perform keep_private.email_enqueue('support-message:'||new.id,k,customer,customer,t.id::text,new.body,t.subject);
 end if;
 return new;
end $$;
revoke all on function keep_private.email_support_events() from public,anon,authenticated;
create trigger keep_email_support_ticket after insert on public.keep_support_tickets for each row execute function keep_private.email_support_events();
create trigger keep_email_support_message after insert on keep_private.support_messages for each row execute function keep_private.email_support_events();

-- Only persisted transitions, not browser clicks or every autosave. Previously
-- completed stages don't trigger when the migration is applied or on re-edits.
create function keep_private.email_creative_events() returns trigger language plpgsql security definer set search_path='' as $$
declare customer text; d jsonb:=coalesce(new.draft_project,'{}'::jsonb); prev jsonb:='{}'::jsonb;
 started boolean; was_started boolean; words boolean; was_words boolean; voice boolean; was_voice boolean;
begin
 select email into customer from auth.users where id=new.owner_id and email_confirmed_at is not null;
 if customer is null then return new; end if;
 if tg_op='UPDATE' then prev:=coalesce(old.draft_project,'{}'::jsonb); end if;
 started:=coalesce(d->>'active'='true' and d->>'stage' in ('interview','summary','write','message','recordPrep','record','groupRecord','recorded','memories','framing','editor','remoteInvite','collaboration','card'),false);
 was_started:=coalesce(prev->>'active'='true' and prev->>'stage' in ('interview','summary','write','message','recordPrep','record','groupRecord','recorded','memories','framing','editor','remoteInvite','collaboration','card'),false);
 words:=coalesce(d->>'stage' in ('recordPrep','record','groupRecord') and jsonb_typeof(d->'messageParagraphs')='array' and d->'messageParagraphs'<>'[]'::jsonb,false);
 was_words:=coalesce(prev->>'stage' in ('recordPrep','record','groupRecord') and jsonb_typeof(prev->'messageParagraphs')='array' and prev->'messageParagraphs'<>'[]'::jsonb,false);
 voice:=coalesce(nullif(d#>>'{finalVoiceRecording,audioId}','') is not null and d#>>'{finalVoiceRecording,demo}'='false',false);
 was_voice:=coalesce(nullif(prev#>>'{finalVoiceRecording,audioId}','') is not null and prev#>>'{finalVoiceRecording,demo}'='false',false);
 if new.status='draft' then
  if started and not was_started then perform keep_private.email_enqueue('keep:'||new.id||':started','creation_started',customer,null,new.id::text); end if;
  if words and not was_words then perform keep_private.email_enqueue('keep:'||new.id||':words','words_ready',customer,null,new.id::text); end if;
  if voice and not was_voice then perform keep_private.email_enqueue('keep:'||new.id||':voice','voice_saved',customer,null,new.id::text); end if;
 end if;
 if new.status='ready' and new.published_at is not null and new.published_project is not null then
  if tg_op='INSERT' then perform keep_private.email_enqueue('keep:'||new.id||':ready','film_ready',customer,null,new.id::text);
  elsif old.published_at is null then perform keep_private.email_enqueue('keep:'||new.id||':ready','film_ready',customer,null,new.id::text); end if;
 end if;
 return new;
end $$;
revoke all on function keep_private.email_creative_events() from public,anon,authenticated;
create trigger keep_email_creative after insert or update of draft_project,status,published_at on public.keeps for each row execute function keep_private.email_creative_events();

create function keep_private.email_order_events() returns trigger language plpgsql security definer set search_path='' as $$
declare purchase_key text; tracking text; newly_paid boolean; newly_shipped boolean;
begin
 purchase_key:=coalesce(nullif(new.stripe_checkout_session_id,''),nullif(new.shopify_order_id,''),new.id::text);
 newly_paid:=new.paid_at is not null and new.status in ('paid','reserved','approved','shipped');
 newly_shipped:=new.shipped_at is not null and new.status='shipped';
 if tg_op='UPDATE' then
  newly_paid:=newly_paid and old.paid_at is null;
  newly_shipped:=newly_shipped and old.shipped_at is null;
 end if;
 if newly_paid then perform keep_private.email_enqueue('order:'||purchase_key||':paid','purchase',new.purchaser_email,null,purchase_key); end if;
 if newly_shipped then
  select nullif(concat_ws(' · ',nullif(shipping_carrier,''),nullif(tracking_number,'')),'') into tracking from public.keep_fulfillment where purchase_id=new.id;
  perform keep_private.email_enqueue('order:'||new.id||':shipped','shipped',new.purchaser_email,null,new.id::text,tracking);
 end if;
 return new;
end $$;
revoke all on function keep_private.email_order_events() from public,anon,authenticated;
create trigger keep_email_order after insert or update of paid_at,shipped_at,status on public.keep_purchases for each row execute function keep_private.email_order_events();

-- Atomically lease jobs; uncertain provider results are not blindly resent.
-- Mark jobs older than a day as skipped so activation never blasts old customers.
create function public.keep_email_claim(p_limit integer default 10)
returns table(id uuid,kind text,recipient text,customer_email text,reference text,detail text,subject text)
language plpgsql security definer set search_path='' as $$
begin
 update keep_private.email_outbox q set state='unknown',detail=null,recipient=null,customer_email=null,subject=null where q.state='sending' and q.next_attempt<now()-interval '10 minutes';
 update keep_private.email_outbox q set state='skipped',detail=null,recipient=null,customer_email=null,subject=null where q.state in ('pending','retry') and q.created_at<now()-interval '24 hours';
 return query with due as (select q.id from keep_private.email_outbox q where q.state in ('pending','retry') and q.next_attempt<=now() and q.attempts<3 order by q.created_at,q.id limit greatest(1,least(coalesce(p_limit,10),10)) for update skip locked)
 update keep_private.email_outbox q set state='sending', attempts=q.attempts+1,next_attempt=now() from due where q.id=due.id
 returning q.id,q.kind,q.recipient,q.customer_email,q.reference,q.detail,q.subject;
end $$;
revoke all on function public.keep_email_claim(integer) from public,anon,authenticated;
grant execute on function public.keep_email_claim(integer) to service_role;
create function public.keep_email_complete(p_id uuid,p_state text) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_state is null or p_state not in ('sent','retry','unknown','failed','skipped') then raise exception 'Invalid email state'; end if;
 update keep_private.email_outbox q set state=case when p_state='retry' and q.attempts>=3 then 'failed' else p_state end,
 next_attempt=now()+interval '5 minutes',detail=case when p_state='retry' and q.attempts<3 then q.detail else null end,
 recipient=case when p_state='retry' and q.attempts<3 then q.recipient else null end,
 customer_email=case when p_state='retry' and q.attempts<3 then q.customer_email else null end,
 subject=case when p_state='retry' and q.attempts<3 then q.subject else null end
 where q.id=p_id and q.state='sending';
end $$;
revoke all on function public.keep_email_complete(uuid,text) from public,anon,authenticated;
grant execute on function public.keep_email_complete(uuid,text) to service_role;

-- Compare a separate scheduler credential inside the database without exposing
-- its value to clients, deployments, source control, or operator output.
create function public.keep_email_verify_worker(p_token text)
returns boolean language sql security definer set search_path='' as $$
 select coalesce(p_token ~ '^[a-f0-9]{64}$' and exists(
   select 1 from vault.decrypted_secrets where name='keep_email_worker_token' and decrypted_secret=p_token
 ),false);
$$;
revoke all on function public.keep_email_verify_worker(text) from public,anon,authenticated;
grant execute on function public.keep_email_verify_worker(text) to service_role;
