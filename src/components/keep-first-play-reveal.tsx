import { useState } from "react";
import { cinematicOpeningFrame } from "@/lib/keep-cinematic-opening";
import { ArrowLeft, LoaderCircle, Play } from "lucide-react";
import "./keep-first-play-reveal.css";

type Props = {
  name: string;
  coverPhotoUrl?: string | undefined;
  onOpen: () => void;
  opening?: boolean;
  cinematic?: { seconds: number; lead: number; message?: string | undefined } | undefined;
  onCreatorExit?: (() => void) | undefined;
};

/**
 * The photo remains mounted from the invitation through the dedication.
 * Cinematic text and opacity follow the actual film clock, not a second timer.
 */
export function KeepFirstPlayReveal({
  name,
  coverPhotoUrl,
  onOpen,
  opening = false,
  cinematic,
  onCreatorExit,
}: Props) {
  const recipient = name.trim() || "You";
  const [failedCover, setFailedCover] = useState<string | undefined>();
  const hasCover = !!coverPhotoUrl && failedCover !== coverPhotoUrl;
  const frame = cinematic ? cinematicOpeningFrame(cinematic.seconds, cinematic.lead, cinematic.message) : undefined;
  const active = !!frame;
  return (
    <section
      className={`keep-first-play${hasCover ? " keep-first-play--photo" : ""}${active ? " keep-first-play--cinematic" : ""}`}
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
          <div className="keep-first-play__scrim" style={frame ? { opacity: frame.veil } : undefined} />
        </div>
      )}
      <header className="keep-first-play__header" style={frame ? { opacity: frame.titleOpacity } : undefined}>
        <span className="keep-wordmark keep-first-play__wordmark">Keep</span>
      </header>

      <div className="keep-first-play__center">
        <p className="keep-first-play__eyebrow" style={frame ? { opacity: frame.eyebrowOpacity, transform: `translateY(${-64 * frame.eyebrowLift}px)` } : undefined}>A KEEP FOR</p>
        <h1 className="keep-first-play__name" style={frame ? { opacity: frame.titleOpacity, transform: `translateY(${-10 * frame.eyebrowLift}px)` } : undefined}>{recipient}</h1>
      </div>

      {frame && frame.words.length > 0 && (
        <blockquote className="keep-first-play__dedication" aria-label={cinematic?.message}
          style={{ opacity: frame.quoteOpacity }}>
          {frame.words.map((word, i) => (
            <span key={i} aria-hidden="true" style={{ opacity: frame.wordOpacity[i] }}>{word}{" "}</span>
          ))}
        </blockquote>
      )}

      <footer className="keep-first-play__footer" style={frame ? { opacity: frame.titleOpacity, pointerEvents: "none" } : undefined}>
        <button
          type="button"
          className="keep-first-play__open"
          onClick={onOpen}
          disabled={opening || active}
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
        {onCreatorExit && !active && (
          <button type="button" className="keep-first-play__creator-exit" onClick={onCreatorExit}>
            <ArrowLeft size={14} strokeWidth={1.6} aria-hidden="true" />
            Back to editor
          </button>
        )}
      </footer>
    </section>
  );
}
