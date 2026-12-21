-- Resolve a canonical source from server-computed publication hash. A separate
-- isolated server fetches, validates, and privately re-uploads those exact bytes.
create function public.keep_sandbox_review_source_for_proof(
 p_purchase uuid,p_owner uuid,p_revision timestamptz,p_render_hash text
) returns table(review_id uuid,source_path text,source_generation text,source_etag text)
language sql stable security invoker set search_path='' as $$
 select r.id,j.render_path,o.version,o.metadata->>'eTag'
 from public.keep_purchases p
 join public.keep_sandbox_expert_reviews r on r.purchase_id=p.id and r.state='paid' and r.assigned_reviewer is null
 join public.keeps k on k.id=p.keep_id and k.owner_id=p.owner_id and k.status='ready' and k.published_at=p_revision
 join public.keep_render_jobs j on j.keep_id=k.id and j.owner_id=k.owner_id and j.status='ready' and j.revision_hash=p_render_hash
 join storage.objects o on o.bucket_id='keep-media' and o.name=j.render_path
 join storage.buckets b on b.id=o.bucket_id and b.public=false
 where p.id=p_purchase and p.owner_id=p_owner and p.status='reserved' and p.paid_at is not null and p.sandbox_review_offer
  and p.stripe_checkout_session_id ~ '^cs_test_[a-zA-Z0-9]+$'
  and p_render_hash ~ '^[a-f0-9]{64}$'
  and j.render_path like p_owner::text||'/publications/'||k.id::text||'/renders/'||j.revision_hash||'-%.mp4'
  and nullif(o.version,'') is not null and nullif(o.metadata->>'eTag','') is not null and o.metadata->>'mimetype'='video/mp4'
  and o.archived_at is null and o.is_delete_marker is not true;
$$;
revoke all on function public.keep_sandbox_review_source_for_proof(uuid,uuid,timestamptz,text) from public,anon,authenticated;
grant execute on function public.keep_sandbox_review_source_for_proof(uuid,uuid,timestamptz,text) to service_role;
