/** A rendering engine change also creates a new film revision. Keep the
 * previous completed snapshot available until its replacement is ready. */
export const RENDER_COMPOSITION_VERSION = "quality-locked-film-v9";
export const LEGACY_RENDER_COMPOSITION_VERSIONS = [
  "continuous-opening-photo-v8",
  "caption-font-parity-v7",
  "locked-original-soundtrack-v6",
  "smooth-audio-handoff-v5",
  "full-screen-guided-framing-v4",
] as const;
export async function renderRevisionHash(project:unknown, version = RENDER_COMPOSITION_VERSION) {
  const bytes=new TextEncoder().encode(JSON.stringify({version,project}));
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
}
