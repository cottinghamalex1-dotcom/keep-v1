-- Check inactivity immediately before leasing an email.
create or replace function public.keep_email_claim(p_limit integer default 10)
returns table(id uuid,kind text,recipient text,customer_email text,reference text,detail text,subject text)
language plpgsql security definer set search_path='' as $$
begin
 perform keep_private.queue_inactivity_reminders();
 update keep_private.email_outbox q set state='unknown',detail=null,recipient=null,customer_email=null,subject=null where q.state='sending' and q.next_attempt<now()-interval '10 minutes';
 update keep_private.email_outbox q set state='skipped',detail=null,recipient=null,customer_email=null,subject=null where q.state in ('pending','retry') and q.created_at<now()-interval '24 hours';
 return query with due as (select q.id from keep_private.email_outbox q where q.state in ('pending','retry') and q.next_attempt<=now() and q.attempts<3 order by q.created_at,q.id limit greatest(1,least(coalesce(p_limit,10),10)) for update skip locked)
 update keep_private.email_outbox q set state='sending', attempts=q.attempts+1,next_attempt=now() from due where q.id=due.id
 returning q.id,q.kind,q.recipient,q.customer_email,q.reference,q.detail,q.subject;
end $$;
