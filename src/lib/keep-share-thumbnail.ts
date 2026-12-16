/** Normalize only the private link-preview copy. The original media is never modified. */
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 52_000_000;

export async function normalizeShareJpeg(response: Response): Promise<Uint8Array<ArrayBuffer> | null> {
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  const reader = response.body.getReader();
  const pieces: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) return null;
      pieces.push(value);
    }
    const input = new Uint8Array(size);
    let offset = 0;
    for (const piece of pieces) { input.set(piece, offset); offset += piece.byteLength; }
    // Do not send spoofed image content to the decoder.
    if (input[0] !== 255 || input[1] !== 216 || input[2] !== 255) return null;
    const { default: sharp } = await import("sharp");
    const jpeg = await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" })
      .autoOrient()
      .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .timeout({ seconds: 3 })
      .toBuffer();
    // No EXIF rotation or location tags are forwarded in the derived JPEG.
    return new Uint8Array(jpeg);
  } catch {
    return null;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
