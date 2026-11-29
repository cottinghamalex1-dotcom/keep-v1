import type { KeepLibraryItem } from "@/components/keep-library-card";
import { activeKeepSession } from "./keep-cloud";
import { publicationRequest } from "./keep-publish";

export type KeepCoverPhoto = { id: string; url: string };
export type KeepCoverChoice = { id: string | null; url: string };
const endpoint = "https://lwkzhpwugtosbidxvdcr.supabase.co";
const publicKey = "sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";

export function coverPhotos(moments: unknown): KeepCoverPhoto[] {
  if (!Array.isArray(moments)) return [];
  const seen = new Set<string>();
  return moments.flatMap((m) => {
    if (
      m?.kind !== "image" ||
      typeof m.id !== "string" ||
      !m.id ||
      typeof m.url !== "string" ||
      !m.url ||
      seen.has(m.id)
    )
      return [];
    seen.add(m.id);
    return [{ id: m.id, url: m.url }];
  });
}

export function selectedKeepCover(photos: readonly KeepCoverPhoto[], id?: string | null) {
  return photos.find((photo) => photo.id === id) ?? photos[0];
}

export async function loadKeepCoverPhotos(keep: KeepLibraryItem): Promise<KeepCoverPhoto[]> {
  if (keep.status !== "ready" || !keep.published_at || !keep.recipient_token) return [];
  // The existing resolver signs the private published photos. Never persist signed URLs.
  const result = await publicationRequest({ action: "resolve", token: keep.recipient_token });
  return coverPhotos(result?.project?.memories);
}

export async function loadKeepLibraryThumbnails(
  keeps: readonly KeepLibraryItem[],
  onThumbnail: (id: string, url: string) => void,
  cancelled: () => boolean,
) {
  const finished = keeps.filter((keep) => keep.status === "ready" && keep.published_at);
  // Bounded concurrency allows every saved cover to load, even in a large collection.
  for (let offset = 0; offset < finished.length && !cancelled(); offset += 6) {
    await Promise.all(
      finished.slice(offset, offset + 6).map(async (keep) => {
        try {
          const photo = selectedKeepCover(await loadKeepCoverPhotos(keep), keep.cover_photo_id);
          if (photo && !cancelled()) onThumbnail(keep.id, photo.url);
        } catch {
          /* Preserve the collection's existing fallback illustration. */
        }
      }),
    );
  }
}

export async function saveKeepCoverPhoto(keepId: string, id: string | null): Promise<void> {
  const session = await activeKeepSession();
  if (!session) throw new Error("Sign in again to change your cover photo.");
  // Scope to the owner and a finished Keep. A photo ID is metadata only; no
  // published project, rendering, recipient token or draft fields are touched.
  const params = new URLSearchParams({
    id: "eq." + keepId,
    owner_id: "eq." + session.user.id,
    status: "eq.ready",
    published_at: "not.is.null",
    select: "id,cover_photo_id",
  });
  // A concurrent republish may have removed the selected photo. Only accept
  // an image that still exists in this Keep's current published snapshot.
  if (id !== null)
    params.set("published_project->memories", "cs." + JSON.stringify([{ id, kind: "image" }]));
  const response = await fetch(endpoint + "/rest/v1/keeps?" + params, {
    method: "PATCH",
    headers: {
      apikey: publicKey,
      Authorization: "Bearer " + session.access_token,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({ cover_photo_id: id }),
  });
  if (!response.ok) throw new Error("Your cover photo couldn't be saved. Please try again.");
  const rows = await response.json();
  if (
    !Array.isArray(rows) ||
    rows.length !== 1 ||
    rows[0]?.id !== keepId ||
    rows[0]?.cover_photo_id !== id
  )
    throw new Error(
      "This Keep or photo may have changed. Close and reopen the cover picker to try again.",
    );
}
