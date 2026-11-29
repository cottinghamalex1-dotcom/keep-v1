alter table public.keeps add column if not exists cover_photo_id text
  check (cover_photo_id is null or (char_length(cover_photo_id) between 1 and 100));
comment on column public.keeps.cover_photo_id is
  'Owner-selected published image ID for the My Keeps thumbnail only; null uses the first photo. Never part of a published film revision.';
