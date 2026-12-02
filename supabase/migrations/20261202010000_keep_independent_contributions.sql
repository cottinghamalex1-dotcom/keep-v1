-- Independent contributions: each person drafts, approves and records alone.
-- Additive and backward compatible; existing rows keep their current meaning.
ALTER TABLE public.keep_remote_invites ADD COLUMN IF NOT EXISTS self_drafted_at timestamptz;
-- One "everyone has finished" notice per Keep. Claimed atomically before
-- sending and released if delivery fails, so it is neither duplicated nor faked.
ALTER TABLE public.keeps ADD COLUMN IF NOT EXISTS collaboration_complete_notified_at timestamptz;
