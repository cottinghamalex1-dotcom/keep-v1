/** A rendering engine change is also a new film revision. An old MP4 may
 * remain safely stored but must not replace an updated Watch experience. */
export const RENDER_COMPOSITION_VERSION = "locked-original-soundtrack-v6";
export const PREVIOUS_RENDER_COMPOSITION_VERSION = "smooth-audio-handoff-v5";
export const OLDER_RENDER_COMPOSITION_VERSION = "full-screen-guided-framing-v4";
export async function renderRevisionHash(project:unknown, version = RENDER_COMPOSITION_VERSION) {
  const bytes=new TextEncoder().encode(JSON.stringify({version,project}));
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
}
