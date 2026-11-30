-- Enable only after the compatible Edge Function is deployed. The scheduler
-- submits no duplicate render: a due preparation has explicit prior Save
-- authorization; an accepted provider job is only reconciled by ID.
select cron.schedule('keep-render-reconcile','* * * * *',$cron$
  select net.http_post(
    url := 'https://lwkzhpwugtosbidxvdcr.supabase.co/functions/v1/keep-render',
    headers := jsonb_build_object('Content-Type','application/json','x-keep-render-worker',
      (select decrypted_secret from vault.decrypted_secrets where name='keep_render_worker_token')),
    body := jsonb_build_object('action','worker','jobId',j.id),
    timeout_milliseconds := 220000
  )
  from (
    select id from public.keep_render_jobs
    where next_check_at <= now() and (lease_until is null or lease_until < now())
      and ((status='rendering' and provider_render_id is not null)
        or (status='queued' and provider_status='preparing' and provider_render_id is null))
    order by next_check_at, id limit 6
  ) j
$cron$);
