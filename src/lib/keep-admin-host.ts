export const KEEP_ADMIN_HOST = "admin.mykeepcard.com";

/** Restrict the admin host to the operator workspace, without touching customer or recipient URLs. */
export function adminHostResponse(request: Request): Response | null {
  const url = new URL(request.url);
  if (url.hostname !== KEEP_ADMIN_HOST) return null;
  if (url.pathname === "/admin" || url.pathname === "/admin/") return null;
  if (url.pathname === "/") return Response.redirect("https://" + KEEP_ADMIN_HOST + "/admin", 302);
  // Production assets are normally served before the server entry; allow only known static assets.
  if (/^\/(?:assets|fonts)\//.test(url.pathname) || ["/favicon.svg", "/robots.txt"].includes(url.pathname)) return null;
  return Response.redirect("https://" + KEEP_ADMIN_HOST + "/admin", 302);
}
