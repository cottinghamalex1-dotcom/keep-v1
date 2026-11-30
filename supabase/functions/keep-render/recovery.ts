/** Durable, nonbillable reconciliation policy. Never interpret elapsed time
 * or a lost response as permission to submit another paid render. */
export const DELAY_MS = 5 * 60_000;
export const STALL_MS = 10 * 60_000;
export const PAUSE_MS = 24 * 60 * 60_000;
export const LEASE_MS = 4 * 60_000;
export const MAX_SAVE_ATTEMPTS = 3;
export type RecoveryJob = {
  status: string; provider_render_id: string | null; provider_status?: string | null;
  created_at?: string; attempt_started_at?: string | null; last_progress_at?: string | null;
  next_check_at?: string | null; recovery_attempts?: number | null;
};
const time = (value: string | null | undefined, fallback: number) => {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
};
export function renderHealth(job: RecoveryJob, now = Date.now()) {
  const active = job.status === "rendering" || job.status === "queued";
  const start = time(job.attempt_started_at || job.created_at, now);
  const progress = time(job.last_progress_at, start);
  const age = Math.max(0, now - start);
  const stalled = active && age >= STALL_MS && now - progress >= STALL_MS;
  const submissionUnknown = job.status === "queued" && !job.provider_render_id &&
    (job.provider_status === "submission_unknown" || (job.provider_status !== "preparing" && age >= DELAY_MS));
  const canRetry = job.status === "failed" && (!job.provider_render_id || job.provider_status === "failed");
  const canRecover = !!job.provider_render_id && (active || (job.status === "failed" && job.provider_status !== "failed"));
  return { startedAt: new Date(start).toISOString(), delayed: active && age >= DELAY_MS,
    stalled, submissionUnknown, paused: active && age >= PAUSE_MS,
    canRetry, canRecover };
}
export function nextCheckAt(job: RecoveryJob, now = Date.now(), errors = 0): string | null {
  const health = renderHealth(job, now);
  if (health.paused) return null;
  const delay = errors ? Math.min(300_000, 30_000 * 2 ** Math.min(errors - 1, 4))
    : health.stalled ? 120_000 : 15_000;
  return new Date(now + delay).toISOString();
}
export function knownProviderStatus(value: unknown): string {
  return typeof value === "string" &&
    ["queued", "fetching", "preprocessing", "generating", "rendering", "saving", "done", "failed"].includes(value)
    ? value : "processing";
}
