-- psql fixture, exact isolated QA only. Requires one synthetic test purchase
-- already through canonical approved proof and assigned to an active reviewer.
-- Supply verified UUID and artifact marker from reviewer playback. No Stripe calls.
\set ON_ERROR_STOP on
begin;
set local lock_timeout='5s';
select set_config('keep.qa.review_fixture', :'review_id', true);
select set_config('keep.qa.reviewer_fixture', :'reviewer_id', true);
select set_config('keep.qa.marker_fixture', :'artifact_marker', true);
do $qa$
declare r_id uuid:=current_setting('keep.qa.review_fixture')::uuid;
 reviewer uuid:=current_setting('keep.qa.reviewer_fixture')::uuid;
 marker text:=current_setting('keep.qa.marker_fixture');
 wrong text;
 p_before text; p_after text;
begin
 if not exists(
   select 1 from public.keep_sandbox_expert_reviews r join public.keep_purchases p on p.id=r.purchase_id
   where r.id=r_id and r.assigned_reviewer=reviewer and r.state='paid'
     and p.stripe_checkout_session_id ~ '^cs_test_' and p.purchaser_email like '%@example.invalid'
  ) then raise exception 'Expected a paid assigned synthetic fixture'; end if;
 if has_function_privilege('authenticated','public.keep_sandbox_finish_review(uuid,uuid,text,boolean)','EXECUTE')
    or has_function_privilege('anon','public.keep_sandbox_finish_review(uuid,uuid,text,boolean)','EXECUTE')
    or has_table_privilege('authenticated','public.keep_sandbox_review_completions','SELECT') then
   raise exception 'Completion is not service-only';
 end if;
 select p.status into p_before from public.keep_purchases p
 join public.keep_sandbox_expert_reviews r on r.purchase_id=p.id where r.id=r_id;
 wrong := (case left(marker,1) when 'a' then 'b' else 'a' end)||substr(marker,2);
 if public.keep_sandbox_finish_review(gen_random_uuid(),r_id,marker,true)
  or public.keep_sandbox_finish_review(reviewer,r_id,marker,false)
  or public.keep_sandbox_finish_review(reviewer,r_id,wrong,true) then raise exception 'Denied completion succeeded'; end if;
 if not public.keep_sandbox_finish_review(reviewer,r_id,marker,true)
    or not public.keep_sandbox_finish_review(reviewer,r_id,marker,true) then raise exception 'Completion or idempotent retry failed'; end if;
 if (select count(*) from public.keep_sandbox_review_completions where review_id=r_id and reviewer_id=reviewer and artifact_marker=marker)<>1 then raise exception 'Completion audit missing or duplicated'; end if;
 select p.status into p_after from public.keep_purchases p
 join public.keep_sandbox_expert_reviews r on r.purchase_id=p.id where r.id=r_id and r.state='completed';
 if p_after is distinct from p_before then raise exception 'Completion changed order state'; end if;
end
$qa$;
rollback;
