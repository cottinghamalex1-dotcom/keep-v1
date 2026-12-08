/** Launch QA only: use the branch alias, never a fixed deployment snapshot. */
export const KEEP_QA_ORIGIN = "https://keep-v1-git-keep-launch-qa-app-keep23.vercel.app";

export function qaAccountUrl(receipt?: string | null): string {
  const url = new URL("/app", KEEP_QA_ORIGIN);
  if (receipt) {
    url.searchParams.set("payment", "success");
    url.searchParams.set("session_id", receipt);
  }
  return url.href;
}
