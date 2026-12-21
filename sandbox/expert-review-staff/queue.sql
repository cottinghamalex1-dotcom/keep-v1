-- Supplemental isolated QA change, after sandbox/keep-expert-review.sql.
-- Never install against production. No fixture/reviewer memberships are created.
create table public.keep_sandbox_review_staff (
  reviewer_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false
);
alter table public.keep_sandbox_review_staff enable row level security;
revoke all on table public.keep_sandbox_review_staff from public, anon, authenticated;
grant select on table public.keep_sandbox_review_staff to service_role;

create function public.keep_sandbox_review_staff_queue(p_reviewer uuid, p_action text, p_review uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare claimed uuid;
begin
  if p_reviewer is null or not exists (
    select from public.keep_sandbox_review_staff
    where reviewer_id=p_reviewer and enabled

  ) then
    return jsonb_build_object('allowed',false);
  end if;
  if p_action='claim' and p_review is not null then
    -- The row is updated only once. A competing claim cannot acquire access.
    -- Authorization and QA eligibility are rechecked here, not in the UI.
    update public.keep_sandbox_expert_reviews r set assigned_reviewer=p_reviewer
     where r.id=p_review and r.state='paid'
       and (r.assigned_reviewer is null or r.assigned_reviewer=p_reviewer)
       and exists (select from public.keep_sandbox_expert_review_queue q
         join public.keep_fulfillment f on f.purchase_id=q.purchase_id and f.engraving_approved
         join public.keep_purchases p on p.id=q.purchase_id and p.paid_at is not null
         where q.review_id=r.id)
     returning r.id into claimed;
    if claimed is null then return jsonb_build_object('allowed',true,'conflict',true); end if;
  elsif p_action is distinct from 'list' or p_review is not null then
    return jsonb_build_object('allowed',true,'invalid',true);
  end if;
  return jsonb_build_object('allowed',true,'items',(
    select coalesce(jsonb_agg(jsonb_build_object(
      'reviewId', q.review_id,
      'revision', q.revision,
      'assignment', case when q.assigned_reviewer is null then 'available' else 'mine' end
    ) order by (q.assigned_reviewer is not null) desc,q.revision,q.review_id),'[]'::jsonb)
    from (
      select q.review_id,q.revision,q.assigned_reviewer from public.keep_sandbox_expert_review_queue q
      join public.keep_fulfillment f on f.purchase_id=q.purchase_id and f.engraving_approved
      join public.keep_purchases p on p.id=q.purchase_id and p.paid_at is not null
      where q.assigned_reviewer is null or q.assigned_reviewer=p_reviewer
      order by (q.assigned_reviewer is not null) desc,q.revision,q.review_id limit 100
    ) q
  ));
end; $$;
revoke all on function public.keep_sandbox_review_staff_queue(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.keep_sandbox_review_staff_queue(uuid,text,uuid) to service_role;
