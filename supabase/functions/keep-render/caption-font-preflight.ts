import { CAPTION_FONT_HASHES } from "./caption-font-hashes.ts";
import { captionFontUrl } from "./shotstack.ts";

/** Fail before submitting a billable render unless the public font is the
 * exact file used by the editor. Never fetches private content. */
export async function verifyCaptionFont(face: string, fetchFont: typeof fetch = fetch): Promise<boolean> {
  const expected = CAPTION_FONT_HASHES[face];
  if (!expected) return false;
  try {
    const result = await fetchFont(captionFontUrl(face), {signal: AbortSignal.timeout(8000)});
    if (!result.ok) return false;
    const bytes = await result.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const actual = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
    return expected === actual;
  } catch {
    return false;
  }
}
