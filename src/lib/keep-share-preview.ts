import { normalizeShareJpeg } from "./keep-share-thumbnail";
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
  return token && token.length <= 1100 && /^v[123]\./.test(token) ? token : null;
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

/** Keep the published display values as authored, including custom occasions. */
export function sharePreviewTitle(project: unknown): string {
  const values = project && typeof project === "object" ? project as { recipientName?: unknown; occasion?: unknown } : {};
  const parts = [values.recipientName, values.occasion].flatMap(value =>
    typeof value === "string" && value.trim() ? [value.trim().replace(/\s+/g, " ")] : []);
  return parts.length ? [...parts, "Keep"].join(" · ") : "A Keep for you — Keep";
}

type SharePreview = { title: string; photo: string | null };

async function resolveSharePreview(token: string): Promise<SharePreview | null> {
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
    if (!result.project || typeof result.project !== "object") return null;
    return { title: sharePreviewTitle(result.project), photo: selectShareCover(result.project) };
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
  const preview = await resolveSharePreview(token);
  if (!preview) return "";
  const title = escapeAttribute(preview.title);
  const metadata = '<title>' + title + '</title>' +
    '<meta property="og:title" content="' + title + '" />' +
    '<meta name="twitter:title" content="' + title + '" />' +
    '<meta property="og:description" content="Something meaningful was kept for you." />';
  // Make the title personal even when no eligible cover image exists.
  if (!preview.photo) return metadata;
  const image = new URL("/recipient", shareOrigin);
  image.searchParams.set("view", token);
  image.searchParams.set("thumbnail", "1");
  image.searchParams.set("cover", "2");
  const src = escapeAttribute(image.href);
  return metadata + '<meta property="og:image" content="' + src + '" />' +
    '<meta property="og:image:alt" content="Your Keep cover photo" />' +
    '<meta name="twitter:image" content="' + src + '" />';
}

export async function recipientPreviewImage(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/recipient" || url.searchParams.get("thumbnail") !== "1") return null;
  const missing = () => new Response(null, { status: 404, headers: RECIPIENT_HEADERS });
  const token = viewingToken(request);
  if (!token || !["GET", "HEAD"].includes(request.method)) return missing();
  const photo = (await resolveSharePreview(token))?.photo;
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
    if (type === "image/jpeg") {
      const thumbnail = await normalizeShareJpeg(upstream);
      if (!thumbnail) return missing();
      return new Response(request.method === "HEAD" ? null : thumbnail, {
        headers: { ...RECIPIENT_HEADERS, "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff" },
      });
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
  // Replace the generic document title too, because some messaging clients
  // prefer it over Open Graph. Modify only the head and preserve the body.
  const personalizedHtml = html.replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i, head =>
    head.replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/gi, "")
      .replace(/<\/head\s*>/i, closing => meta + closing));
  return new Response(personalizedHtml, {
    status: response.status, statusText: response.statusText, headers,
  });
}
