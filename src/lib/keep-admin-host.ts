export const KEEP_ADMIN_HOST = "admin.mykeepcard.com";
const KEEP_PUBLIC_HOSTS = new Set([
  "app.mykeepcard.com", "open.mykeepcard.com", "keep-v1.vercel.app",
  "keep-v1-keep23.vercel.app", "keep-v1-git-main-keep23.vercel.app",
]);
const ADMIN_URL = "https://" + KEEP_ADMIN_HOST + "/admin";

/** Restrict the admin host to the operator workspace, without touching customer or recipient URLs. */
export function adminHostResponse(request: Request): Response | null {
  const url = new URL(request.url);
  const isAdminPath = url.pathname === "/admin" || url.pathname === "/admin/";
  if (KEEP_PUBLIC_HOSTS.has(url.hostname) && isAdminPath) return Response.redirect(ADMIN_URL, 302);
  if (url.hostname !== KEEP_ADMIN_HOST) return null;
  if (isAdminPath) return null;
  if (url.pathname === "/") return Response.redirect(ADMIN_URL, 302);
  // Production assets are normally served before the server entry; allow only known static assets.
  if (/^\/(?:assets|fonts)\//.test(url.pathname) || ["/favicon.svg", "/robots.txt", "/brand/keep-wordmark.svg"].includes(url.pathname)) return null;
  return Response.redirect(ADMIN_URL, 302);
}
