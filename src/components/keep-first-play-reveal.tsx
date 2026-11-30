import { useState } from "react";
import { ArrowLeft, LoaderCircle, Play } from "lucide-react";
import "./keep-first-play-reveal.css";

type Props = {
  name: string;
  coverPhotoUrl?: string | undefined;
  onOpen: () => void;
  opening?: boolean;
  onCreatorExit?: (() => void) | undefined;
};

/**
 * A quiet cover, not the film's dedication. The personal message belongs in
 * the dark musical opening AFTER the recipient taps to begin.
 */
export function KeepFirstPlayReveal({
  name,
  coverPhotoUrl,
  onOpen,
  opening = false,
  onCreatorExit,
}: Props) {
  const recipient = name.trim() || "You";
  const [failedCover, setFailedCover] = useState<string | undefined>();
  const hasCover = !!coverPhotoUrl && failedCover !== coverPhotoUrl;
  return (
    <section
      className={`keep-first-play${hasCover ? " keep-first-play--photo" : ""}`}
      aria-label={`A personal Keep for ${recipient}`}
    >
      {hasCover && (
        <div className="keep-first-play__backdrop" aria-hidden="true">
          <img
            className="keep-first-play__cover"
            src={coverPhotoUrl}
            alt=""
            fetchPriority="high"
            onError={() => setFailedCover(coverPhotoUrl)}
          />
          <div className="keep-first-play__scrim" />
        </div>
      )}
      <header className="keep-first-play__header">
        <span className="keep-wordmark keep-first-play__wordmark">Keep</span>
      </header>

      <div className="keep-first-play__center">
        <p className="keep-first-play__eyebrow">A KEEP FOR</p>
        <h1 className="keep-first-play__name">{recipient}</h1>
      </div>

      <footer className="keep-first-play__footer">
        <button
          type="button"
          className="keep-first-play__open"
          onClick={onOpen}
          disabled={opening}
          aria-busy={opening}
        >
          <span className="keep-first-play__open-mark" aria-hidden="true">
            {opening ? (
              <LoaderCircle
                size={14}
                strokeWidth={1.6}
                className="animate-spin motion-reduce:animate-none"
              />
            ) : (
              <Play size={11} strokeWidth={1.5} fill="currentColor" />
            )}
          </span>
          <span>{opening ? "Opening your Keep…" : "Experience your Keep"}</span>
        </button>
        {onCreatorExit && (
          <button type="button" className="keep-first-play__creator-exit" onClick={onCreatorExit}>
            <ArrowLeft size={14} strokeWidth={1.6} aria-hidden="true" />
            Back to editor
          </button>
        )}
      </footer>
    </section>
  );
}
