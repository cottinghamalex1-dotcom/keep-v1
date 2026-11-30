-- Allow an original video to be longer than the selected 3–5 second moment.
-- Keep the existing selfie narration and source file-size constraints.
alter table public.keep_remote_media
  drop constraint keep_remote_media_duration_seconds_check,
  add constraint keep_remote_media_duration_seconds_check
  check (
    (purpose='moment' and (duration_seconds is null or (duration_seconds>0 and duration_seconds<=7200)))
    or (purpose='selfie' and duration_seconds>0 and duration_seconds<=300 and paragraph_index is not null and paragraph_index>=0 and paragraph_index<=99)
  );
