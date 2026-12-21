-- Staged QA candidate. Depends on queue, artifact binding and the exact-film proxy.
-- Separate immutable completion audit. Ordinary production actions still run separately.
create table public.keep_sandbox_review_completions (
 review_id uuid primary key references public.keep_sandbox_expert_reviews(id),
 reviewer_id uuid not null references public.keep_sandbox_review_staff(reviewer_id),
 proof_id uuid not null references public.keep_sandbox_review_artifacts(proof_id),
 artifact_marker text not null check(artifact_marker ~ '^[a-f0-9]{64}$'),
 completed_at timestamptz not null default clock_timestamp()
);
alter table public.keep_sandbox_review_completions enable row level security;
revoke all on public.keep_sandbox_review_completions from public, anon, authenticated, service_role;
grant select,insert on public.keep_sandbox_review_completions to service_role;

create function public.keep_sandbox_finish_review(
 p_reviewer uuid,p_review uuid,p_marker text,p_attest boolean
) returns boolean
language plpgsql security invoker set search_path='' as $$
declare p_id uuid; p_keep uuid; p_state text; r public.keep_sandbox_expert_reviews;
 a record; p_proof uuid; expected text;
begin
 if p_reviewer is null or p_review is null or p_attest is distinct from true
    or p_marker is null or p_marker !~ '^[a-f0-9]{64}$' then return false; end if;
 perform 1 from public.keep_sandbox_review_staff where reviewer_id=p_reviewer and enabled for share;
 if not found then return false; end if;

 -- Lock purchase then review (same order as refund allocation), followed by the
 -- approval/source rows, so revision or consent changes serialize with completion.
 select purchase_id into p_id from public.keep_sandbox_expert_reviews where id=p_review;
 if not found then return false; end if;
 select keep_id,status into p_keep,p_state
 from public.keep_purchases where id=p_id and sandbox_review_offer
   and stripe_checkout_session_id ~ '^cs_test_[a-zA-Z0-9]+$' and paid_at is not null for update;
 if not found then return false; end if;
 select * into r from public.keep_sandbox_expert_reviews where id=p_review and purchase_id=p_id for update;
 if not found or r.assigned_reviewer is distinct from p_reviewer then return false; end if;
 if r.state='completed' then
   return exists(select 1 from public.keep_sandbox_review_completions
    where review_id=p_review and reviewer_id=p_reviewer and artifact_marker=p_marker);
 end if;
 if r.state<>'paid' or p_state<>'approved' then return false; end if;
 perform 1 from public.keeps where id=p_keep and published_at=r.revision and owner_id=r.consenting_owner for share;
 if not found then return false; end if;
 perform 1 from public.keep_fulfillment where purchase_id=p_id and engraving_approved
   and approved_revision=r.revision and not issue_flag for share;
 if not found then return false; end if;

 select * into a from public.keep_sandbox_staff_current_artifact(p_review,p_reviewer);
 if not found then return false; end if;
 select q.proof_id into p_proof from public.keep_sandbox_review_artifacts q
 where q.review_id=p_review and q.revision=r.revision and q.artifact_id=a.object_id and q.approved_at is not null;
 if not found then return false; end if;
 -- This exact marker is also returned by the QA film proxy to the reviewer.
 expected:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
   '['||pg_catalog.to_json(a.object_id::text)::text||','||
   pg_catalog.to_json(a.object_generation)::text||','||
   pg_catalog.to_json(pg_catalog.regexp_replace(a.object_etag,'^"|"$','','g'))::text||']','UTF8')),'hex');
 if p_marker<>expected then return false; end if;

 insert into public.keep_sandbox_review_completions(review_id,reviewer_id,proof_id,artifact_marker)
 values(p_review,p_reviewer,p_proof,expected);
 update public.keep_sandbox_expert_reviews set state='completed' where id=p_review;
 -- Never modifies purchase status, starts fulfillment, or sends mail.
 return true;
end $$;

revoke all on function public.keep_sandbox_finish_review(uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.keep_sandbox_finish_review(uuid,uuid,text,boolean) to service_role;
