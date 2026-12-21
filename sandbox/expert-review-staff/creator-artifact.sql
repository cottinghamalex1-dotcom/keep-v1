-- QA-only: install after artifact-binding.sql, never in production migrations.
-- Creator and expert routes use the same private object; this returns metadata
-- only to the sandbox service, never to either browser.
create function public.keep_sandbox_creator_current_artifact(p_proof uuid,p_creator uuid)
returns table(object_id uuid, object_name text, object_generation text, object_etag text)
language sql stable security invoker set search_path='' as $$
 select a.artifact_id,a.artifact_name,a.artifact_generation,a.artifact_etag
 from public.keep_sandbox_review_artifacts a
 join public.keep_sandbox_expert_reviews r on r.id=a.review_id and r.purchase_id=a.purchase_id and r.state='paid'
 join public.keep_purchases p on p.id=a.purchase_id and p.keep_id=a.keep_id and p.owner_id=a.creator_id
  and p.status='reserved' and p.paid_at is not null and p.sandbox_review_offer and p.stripe_checkout_session_id ~ '^cs_test_[a-zA-Z0-9]+$'
 join public.keeps k on k.id=a.keep_id and k.owner_id=a.creator_id and k.status='ready' and k.published_at=a.revision
 join public.keep_render_jobs j on j.id=a.render_job_id and j.revision_hash=a.render_hash and j.keep_id=k.id and j.owner_id=k.owner_id and j.status='ready'
 join storage.objects o on o.id=a.artifact_id and o.name=a.artifact_name and o.version=a.artifact_generation
  and o.metadata->>'eTag'=a.artifact_etag and o.bucket_id='keep-qa-expert-review-artifacts'
  and o.archived_at is null and o.is_delete_marker is not true
 join storage.buckets b on b.id=o.bucket_id and b.public=false
 where a.proof_id=p_proof and a.creator_id=p_creator and a.approved_at is null and a.expires_at>=statement_timestamp()
  and pg_catalog.sha256(pg_catalog.convert_to(k.published_project::text,'UTF8'))=a.manifest_fingerprint;
$$;
revoke all on function public.keep_sandbox_creator_current_artifact(uuid,uuid) from public,anon,authenticated;
grant execute on function public.keep_sandbox_creator_current_artifact(uuid,uuid) to service_role;
