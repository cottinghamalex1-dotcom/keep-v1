import { RECIPIENT_HEADERS } from "./keep-view-access";

const endpoint = "https://lwkzhpwugtosbidxvdcr.supabase.co";
const publicKey = "sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";
const shareOrigin = "https://open.mykeepcard.com";

type CoverPhoto = { id: string; kind: "image"; url: string };

// Only a temporary viewing grant can request preview metadata. The publication
// resolver remains responsible for verifying its signature, scope and deadline.
function viewingToken(request: Request): string | null {
  const url = new URL(request.url);
  if (url.pathname !== "/recipient" || url.searchParams.has("owner") ||
      url.searchParams.has("keep") || url.searchParams.has("preview")) return null;
  const token = url.searchParams.get("view");
  return token && token.length <= 1100 && /^v[12]\./.test(token) ? token : null;
}

function signedPhotoUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.origin === endpoint && !url.username && !url.password &&
      url.pathname.startsWith("/storage/v1/object/sign/keep-media/") &&
      url.searchParams.has("token") ? url.href : null;
  } catch { return null; }
}

/** Select the same published cover as the recipient experience. Never use
 * the creator's private draft photos, videos or another Keep's images. */
export function selectShareCover(project: unknown): string | null {
  if (!project || typeof project !== "object") return null;
  const { coverPhotoId, memories } = project as { coverPhotoId?: unknown; memories?: unknown };
  if (!Array.isArray(memories)) return null;
  const photos: CoverPhoto[] = memories.filter((m) =>
    m && m.kind === "image" && typeof m.id === "string" && typeof m.url === "string");
  const selected = photos.find((m) => m.id === coverPhotoId) ?? photos[0];
  return signedPhotoUrl(selected?.url);
}

async function resolveShareCover(token: string): Promise<string | null> {
  try {
    const response = await fetch(endpoint + "/functions/v1/keep-publish", {
      method: "POST",
      headers: { apikey: publicKey, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "resolve", token, includeArchive: false }),
      signal: AbortSignal.timeout(4500),
      cache: "no-store",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) return null;
    const result = await response.json();
    if (typeof result?.expiresAt !== "number" || result.expiresAt <= Date.now()) return null;
    return selectShareCover(result.project);
  } catch { return null; }
}

function escapeAttribute(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

/** Supply previews in the original HTML, since messaging clients do not
 * necessarily run JavaScript. Never put signed storage URLs in that HTML. */
export async function sharePreviewMeta(request: Request): Promise<string> {
  const token = viewingToken(request);
  if (request.method !== "GET" || !token || new URL(request.url).searchParams.has("thumbnail")) return "";
  if (!await resolveShareCover(token)) return "";
  const image = new URL("/recipient", shareOrigin);
  image.searchParams.set("view", token);
  image.searchParams.set("thumbnail", "1");
  const src = escapeAttribute(image.href);
  return '<meta property="og:title" content="A Keep for you — Keep" />' +
    '<meta property="og:description" content="Something meaningful was kept for you." />' +
    '<meta property="og:image" content="' + src + '" />' +
    '<meta property="og:image:alt" content="Your Keep cover photo" />' +
    '<meta name="twitter:image" content="' + src + '" />';
}

export async function recipientPreviewImage(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/recipient" || url.searchParams.get("thumbnail") !== "1") return null;
  const missing = () => new Response(null, { status: 404, headers: RECIPIENT_HEADERS });
  const token = viewingToken(request);
  if (!token || !["GET", "HEAD"].includes(request.method)) return missing();
  const photo = await resolveShareCover(token);
  if (!photo) return missing();
  try {
    const upstream = await fetch(photo, {
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    const type = upstream.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
    // Serve only raster images; never forward active SVG/HTML or storage headers.
    if (!upstream.ok || !type || !/^image\/(jpeg|png|webp|gif|avif|heic|heif)$/.test(type)) {
      await upstream.body?.cancel();
      return missing();
    }
    if (request.method === "HEAD") await upstream.body?.cancel();
    return new Response(request.method === "HEAD" ? null : upstream.body, {
      headers: { ...RECIPIENT_HEADERS, "Content-Type": type, "X-Content-Type-Options": "nosniff" },
    });
  } catch { return missing(); }
}

export async function attachSharePreviewMeta(response: Response, meta: string): Promise<Response> {
  if (!meta || response.status !== 200 || !response.headers.get("content-type")?.includes("text/html")) return response;
  let html: string;
  try { html = await response.clone().text(); } catch { return response; }
  if (!/<\/head>/i.test(html)) return response;
  const headers = new Headers(response.headers);
  // The response is now a fresh HTML body with additional metadata.
  headers.delete("content-length");
  headers.delete("etag");
  return new Response(html.replace(/<\/head>/i, (closing) => meta + closing), {
    status: response.status, statusText: response.statusText, headers,
  });
}
