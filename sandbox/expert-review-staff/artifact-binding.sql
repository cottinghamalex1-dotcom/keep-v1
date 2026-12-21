-- QA staging only; intentionally not in migrations. Requires queue.sql and the
-- isolated review candidate. No data/API grants to browser roles.
create table public.keep_sandbox_review_artifacts (
 proof_id uuid primary key default gen_random_uuid(),
 review_id uuid not null references public.keep_sandbox_expert_reviews(id),
 purchase_id uuid not null references public.keep_purchases(id),
 keep_id uuid not null references public.keeps(id),
 creator_id uuid not null references auth.users(id),
 revision timestamptz not null,
 manifest_fingerprint bytea not null check (octet_length(manifest_fingerprint)=32),
 render_job_id uuid not null references public.keep_render_jobs(id),
 render_hash text not null check (render_hash ~ '^[a-f0-9]{64}$'),
 artifact_id uuid not null,
 artifact_name text not null unique,
 artifact_generation text not null check (length(artifact_generation)>0),
 artifact_etag text not null check (length(artifact_etag)>0),
 captured_at timestamptz not null default statement_timestamp(),
 expires_at timestamptz not null default statement_timestamp()+interval '30 minutes',
 approved_at timestamptz,
 check (expires_at>captured_at and (approved_at is null or approved_at between captured_at and expires_at))
);
alter table public.keep_sandbox_review_artifacts enable row level security;
revoke all on public.keep_sandbox_review_artifacts from public,anon,authenticated;
grant select,insert,update(approved_at) on public.keep_sandbox_review_artifacts to service_role;
create unique index keep_sandbox_review_one_approved_artifact on public.keep_sandbox_review_artifacts(review_id,revision) where approved_at is not null;

-- Restrictive policies also prevent a future permissive global storage policy
-- from enabling reads or writes for browser roles. Create the private bucket
-- keep-qa-expert-review-artifacts separately via the sandbox Storage API.
create policy keep_sandbox_artifacts_no_browser_access on storage.objects
as restrictive for all to anon, authenticated
using (bucket_id<>'keep-qa-expert-review-artifacts')
with check (bucket_id<>'keep-qa-expert-review-artifacts');

-- Only a trusted server computing the canonical render hash from the exact
-- publication and copying/verifying bytes into the private bucket may issue
-- a proof. p_artifact is Storage metadata obtained server-side, not user input.
create function public.keep_sandbox_review_prepare_proof(
 p_purchase uuid,p_owner uuid,p_revision timestamptz,p_render_hash text,p_artifact uuid
) returns uuid language plpgsql security invoker set search_path='' as $$
declare proof uuid;
begin
 insert into public.keep_sandbox_review_artifacts(
  review_id,purchase_id,keep_id,creator_id,revision,manifest_fingerprint,render_job_id,render_hash,
  artifact_id,artifact_name,artifact_generation,artifact_etag
 )
 select r.id,p.id,k.id,p_owner,k.published_at,pg_catalog.sha256(pg_catalog.convert_to(k.published_project::text,'UTF8')),
  j.id,j.revision_hash,o.id,o.name,o.version,o.metadata->>'eTag'
 from public.keep_purchases p
 join public.keep_sandbox_expert_reviews r on r.purchase_id=p.id and r.state='paid'
 join public.keeps k on k.id=p.keep_id and k.owner_id=p.owner_id and k.status='ready'
 join public.keep_render_jobs j on j.keep_id=k.id and j.owner_id=k.owner_id and j.status='ready' and j.revision_hash=p_render_hash
 join storage.objects o on o.id=p_artifact and o.bucket_id='keep-qa-expert-review-artifacts'
 join storage.buckets b on b.id=o.bucket_id and b.public=false
 where p.id=p_purchase and p.owner_id=p_owner and p.status='reserved' and p.paid_at is not null
  and p.sandbox_review_offer and p.stripe_checkout_session_id ~ '^cs_test_[a-zA-Z0-9]+$'
  and k.published_at=p_revision and k.published_project is not null
  and j.render_path like p_owner::text||'/publications/'||k.id::text||'/renders/'||j.revision_hash||'-%.mp4'
  and o.name ~ ('^'||r.id::text||'/'||j.revision_hash||'-[a-f0-9-]{36}[.]mp4$')
  and o.version is not null and nullif(o.metadata->>'eTag','') is not null
  and o.metadata->>'mimetype'='video/mp4'
  and o.archived_at is null and o.is_delete_marker is not true
 returning proof_id into proof;
 return proof;
end; $$;

-- Called only by the sandbox approval server after the verified owner watched
-- the exact assigned proof and affirmatively consented to staff review.
-- No loose owner/consent setters are used by this new path.
create function public.keep_sandbox_review_approve_proof(
 p_purchase uuid,p_owner uuid,p_proof uuid,p_artworks jsonb,p_shipping jsonb,p_explicit_consent boolean
) returns boolean language plpgsql security invoker set search_path='' as $$
declare a public.keep_sandbox_review_artifacts;
begin
 if p_explicit_consent is distinct from true then return false; end if;
 perform from public.keep_purchases p where p.id=p_purchase and p.owner_id=p_owner and p.status='reserved'
  and p.paid_at is not null and p.sandbox_review_offer and p.stripe_checkout_session_id ~ '^cs_test_[a-zA-Z0-9]+$' for update;
 if not found then return false; end if;
 select s.* into a from public.keep_sandbox_review_artifacts s
 where s.proof_id=p_proof and s.purchase_id=p_purchase and s.creator_id=p_owner
  and s.approved_at is null and s.expires_at>=statement_timestamp() for update;
 if not found then return false; end if;
 perform from public.keep_sandbox_expert_reviews r
 join public.keeps k on k.id=a.keep_id and k.owner_id=p_owner and k.published_at=a.revision and k.status='ready'
 join public.keep_render_jobs j on j.id=a.render_job_id and j.revision_hash=a.render_hash and j.keep_id=k.id and j.owner_id=p_owner and j.status='ready'
 join storage.objects o on o.id=a.artifact_id and o.bucket_id='keep-qa-expert-review-artifacts'
 join storage.buckets b on b.id=o.bucket_id and b.public=false
 where r.id=a.review_id and r.purchase_id=p_purchase and r.state='paid' and r.assigned_reviewer is null
  and pg_catalog.sha256(pg_catalog.convert_to(k.published_project::text,'UTF8'))=a.manifest_fingerprint
  and o.name=a.artifact_name and o.version=a.artifact_generation and o.metadata->>'eTag'=a.artifact_etag
  and o.archived_at is null and o.is_delete_marker is not true
 for update of r,k;
 if not found then return false; end if;
 update public.keep_sandbox_expert_reviews set consenting_owner=p_owner,revision=a.revision where id=a.review_id;
 update public.keep_sandbox_review_artifacts set approved_at=statement_timestamp() where proof_id=p_proof;
 perform public.keep_approve_production(p_purchase,p_owner,a.revision,p_artworks,p_shipping);
 -- Fail the whole transaction if the ordinary approval did not record the same revision.
 if not exists(select from public.keep_purchases p join public.keep_fulfillment f on f.purchase_id=p.id
  where p.id=p_purchase and p.keep_id=a.keep_id and p.status='approved' and f.engraving_approved and f.approved_revision=a.revision)
 then raise exception 'Sandbox proof could not be approved'; end if;
 return true;
end; $$;

-- Service-side authorization only. This does not return public URLs or media
-- bytes and is not exposed by the staged reviewer HTTP endpoint.
create function public.keep_sandbox_staff_current_artifact(p_review uuid,p_reviewer uuid)
returns table(object_id uuid, object_name text, object_generation text, object_etag text)
language sql stable security invoker set search_path='' as $$
 select a.artifact_id,a.artifact_name,a.artifact_generation,a.artifact_etag
 from public.keep_sandbox_expert_review_queue q
 join public.keep_sandbox_review_staff s on s.reviewer_id=p_reviewer and s.enabled
 join public.keep_purchases p on p.id=q.purchase_id and p.paid_at is not null and p.sandbox_review_offer and p.stripe_checkout_session_id ~ '^cs_test_[a-zA-Z0-9]+$'
 join public.keep_fulfillment f on f.purchase_id=p.id and f.engraving_approved and f.approved_revision=q.revision
 join public.keep_sandbox_review_artifacts a on a.review_id=q.review_id and a.purchase_id=p.id
  and a.keep_id=q.keep_id and a.creator_id=p.owner_id and a.revision=q.revision and a.approved_at is not null
 join public.keeps k on k.id=a.keep_id and k.owner_id=a.creator_id and k.status='ready' and k.published_at=a.revision
 join public.keep_render_jobs j on j.id=a.render_job_id and j.revision_hash=a.render_hash and j.keep_id=k.id and j.owner_id=k.owner_id and j.status='ready'
 join storage.objects o on o.id=a.artifact_id and o.name=a.artifact_name and o.version=a.artifact_generation
  and o.metadata->>'eTag'=a.artifact_etag and o.bucket_id='keep-qa-expert-review-artifacts'
  and o.archived_at is null and o.is_delete_marker is not true
 join storage.buckets b on b.id=o.bucket_id and b.public=false
 where q.review_id=p_review and q.assigned_reviewer=p_reviewer
  and pg_catalog.sha256(pg_catalog.convert_to(k.published_project::text,'UTF8'))=a.manifest_fingerprint;
$$;

revoke all on function public.keep_sandbox_review_prepare_proof(uuid,uuid,timestamptz,text,uuid),
 public.keep_sandbox_review_approve_proof(uuid,uuid,uuid,jsonb,jsonb,boolean),
 public.keep_sandbox_staff_current_artifact(uuid,uuid) from public,anon,authenticated;
grant execute on function public.keep_sandbox_review_prepare_proof(uuid,uuid,timestamptz,text,uuid),
 public.keep_sandbox_review_approve_proof(uuid,uuid,uuid,jsonb,jsonb,boolean),
 public.keep_sandbox_staff_current_artifact(uuid,uuid) to service_role;
