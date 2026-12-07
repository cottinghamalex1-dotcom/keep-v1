import { getBlob } from "./keep-media-store";

/** The exact saved take may still be available via its live editor blob URL
 * during a temporary IndexedDB failure. Never substitute another recording.
 * Bound both reads so the UI cannot hang on a blocked database transaction. */
export async function readVoiceSourceBlob(
  audioId: string,
  audioUrl?: string,
): Promise<Blob | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const local = await Promise.race([
      getBlob(audioId),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 2000);
      }),
    ]);
    if (local?.size) return local;
  } catch {
    /* A live object URL may still contain the same take. */
  } finally {
    clearTimeout(timer);
  }
  if (!audioUrl?.startsWith("blob:")) return null;
  const controller = new AbortController();
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(audioUrl, { signal: controller.signal });
        if (!response.ok) return null;
        const blob = await response.blob();
        return blob.size ? blob : null;
      })(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => {
          resolve(null);
          controller.abort();
        }, 9000);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
