import * as Dialog from "@radix-ui/react-dialog";
import { Check, ChevronRight, Image, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { KeepLibraryItem } from "./keep-library-card";
import {
  loadKeepCoverPhotos,
  saveKeepCoverPhoto,
  selectedKeepCover,
  type KeepCoverChoice,
  type KeepCoverPhoto,
} from "@/lib/keep-cover-photo";

export function KeepCoverPhotoDialog({
  keep,
  onChange,
}: {
  keep: KeepLibraryItem;
  onChange: (choice: KeepCoverChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<KeepCoverPhoto[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPhotos([]);
    setLoading(true);
    setLoadError(false);
    setError("");
    void loadKeepCoverPhotos(keep)
      .then((items) => {
        if (cancelled) return;
        setPhotos(items);
        setSelected(
          items.some((item) => item.id === keep.cover_photo_id) ? keep.cover_photo_id! : null,
        );
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, keep.id, keep.recipient_token, keep.cover_photo_id, attempt]);

  const preview = selectedKeepCover(photos, selected);
  const currentId = photos.some((photo) => photo.id === keep.cover_photo_id)
    ? keep.cover_photo_id
    : null;
  const save = async () => {
    if (saving || !preview || selected === currentId) return;
    setSaving(true);
    setError("");
    try {
      await saveKeepCoverPhoto(keep.id, selected);
      onChange({ id: selected, url: preview.url });
      setOpen(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Your cover photo couldn't be saved. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!saving) setOpen(value);
      }}
    >
      <Dialog.Trigger asChild>
        <button type="button" className="keep-library-more-option">
          <span className="keep-library-more-icon" aria-hidden="true">
            <Image className="size-4" strokeWidth={1.7} />
          </span>
          <span className="keep-library-more-label">Change cover photo</span>
          <ChevronRight className="keep-library-more-arrow" aria-hidden="true" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[200] bg-[#201913]/65 backdrop-blur-sm" />
        <Dialog.Content className="keep-details-dialog">
          <Dialog.Close asChild>
            <button
              type="button"
              disabled={saving}
              className="keep-details-close"
              aria-label="Close cover photo picker"
            >
              <X className="size-5" />
            </button>
          </Dialog.Close>
          <div className="keep-details-hero">
            <p className="keep-details-kicker">
              <Image className="size-4" aria-hidden="true" /> Your collection
            </p>
            <Dialog.Title>Choose a cover.</Dialog.Title>
            <Dialog.Description>
              Your cover appears in My Keeps, on your home page, and when someone opens this Keep.
              Your finished film stays exactly the same.
            </Dialog.Description>
          </div>
          <div className="keep-details-scroll px-5 py-5 sm:px-6">
            {loading ? (
              <div
                role="status"
                className="flex items-center justify-center gap-2 py-10 text-sm text-[#746351]"
              >
                <Loader2 className="size-4 animate-spin" /> Loading your photos…
              </div>
            ) : loadError ? (
              <div className="py-6 text-center text-sm text-[#746351]">
                <p role="alert">Your photos couldn’t load. Please try again.</p>
                <button
                  type="button"
                  onClick={() => setAttempt((value) => value + 1)}
                  className="mt-4 rounded-lg border border-[#CBB69F] px-4 py-2.5 font-medium"
                >
                  Try again
                </button>
              </div>
            ) : !photos.length ? (
              <p className="py-8 text-center text-sm leading-6 text-[#746351]">
                There are no photos in this finished Keep to use as a cover.
              </p>
            ) : (
              <>
                <div className="mb-5 flex items-center gap-4 rounded-xl border border-[#DFD2C3] bg-[#FFFDF9] p-3">
                  <img
                    src={preview?.url}
                    alt="Cover preview"
                    className="h-[112px] w-[84px] shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#92795E]">
                      Cover preview
                    </p>
                    <p className="mt-1 font-display text-2xl leading-tight text-[#302820]">
                      For {keep.recipient_name || "someone special"}
                    </p>
                    <p className="mt-2 text-xs leading-5 text-[#746351]">
                      {keep.occasion || "A personal Keep"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-pressed={selected === null}
                  disabled={saving}
                  onClick={() => setSelected(null)}
                  className="keep-library-more-option mb-4"
                >
                  <span className="keep-library-more-label">Automatic (first photo)</span>
                  {selected === null && (
                    <Check className="size-4 text-[#526F54]" aria-hidden="true" />
                  )}
                </button>
                <div
                  className="grid grid-cols-3 gap-2.5"
                  role="group"
                  aria-label="Photos in this Keep"
                >
                  {photos.map((photo, index) => (
                    <button
                      type="button"
                      key={photo.id}
                      aria-label={`Select photo ${index + 1}`}
                      aria-pressed={selected === photo.id}
                      disabled={saving}
                      onClick={() => setSelected(photo.id)}
                      className={`relative aspect-[3/4] overflow-hidden rounded-xl border-2 bg-[#E9E0D5] outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#92795E] ${selected === photo.id ? "border-[#82684E]" : "border-transparent"}`}
                    >
                      <img
                        src={photo.url}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      {selected === photo.id && (
                        <span className="absolute bottom-2 right-2 grid size-7 place-items-center rounded-full bg-[#231D18] text-[#FFF9F0] shadow">
                          <Check className="size-4" aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}
            {error && (
              <p role="alert" className="mt-4 text-sm text-[#955444]">
                {error}
              </p>
            )}
          </div>
          <div className="border-t border-[#DFD2C3] bg-[#FAF7F2] p-4 sm:p-5">
            <button
              type="button"
              onClick={() => void save()}
              disabled={loading || saving || !preview || selected === currentId}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#211B17] px-4 text-sm font-medium text-[#FFF9F1] transition-colors hover:bg-[#3B3028] disabled:opacity-40"
            >
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {saving ? "Saving…" : "Save cover photo"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
