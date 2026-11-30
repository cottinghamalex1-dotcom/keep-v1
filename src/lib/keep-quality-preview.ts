/** The separate sandbox renderer is available only on Keep's Vercel
 * preview deployments. The production hostname retains its current endpoints. */
export function isKeepQualityPreview(host = typeof window === "undefined" ? "" : window.location.hostname) {
  return /^keep-v1-[a-z0-9-]+-keep23\.vercel\.app$/i.test(host);
}
