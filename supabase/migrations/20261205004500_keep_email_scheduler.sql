-- Apply only after operator verification of the sender and worker credential.
-- No backfill; claims are leased atomically by the worker.
select cron.schedule('keep-email-outbox','* * * * *',$cron$
  select net.http_post(
    url := 'https://lwkzhpwugtosbidxvdcr.supabase.co/functions/v1/keep-email',
    headers := jsonb_build_object('Content-Type','application/json','x-keep-email-worker',
      (select decrypted_secret from vault.decrypted_secrets where name='keep_email_worker_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 180000
  )
  where exists (select 1 from vault.secrets where name='keep_email_worker_token')
    and exists (
      select 1 from keep_private.email_outbox
      where (state in ('pending','retry') and next_attempt<=now())
         or (state='sending' and next_attempt < now()-interval '10 minutes')
    )
$cron$);
