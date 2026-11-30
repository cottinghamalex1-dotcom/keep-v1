import { useState } from "react";
import { cinematicOpeningFrame, type OpeningCoverCamera } from "@/lib/keep-cinematic-opening";
import { ArrowLeft, LoaderCircle, Play } from "lucide-react";
import { KeepCoverDetails, type KeepCoverDetails as CoverDetails } from "./keep-cover-details";
import "./keep-first-play-reveal.css";

type Props = {
  name: string;
  details?: CoverDetails | undefined;
  coverPhotoUrl?: string | undefined;
  onOpen: () => void;
  opening?: boolean;
  cinematic?: { seconds: number; lead: number; message?: string | undefined; replay?: boolean | undefined } | undefined;
  visualStyle?: string | undefined;
  camera?: OpeningCoverCamera | undefined;
  matchRenderedFrame?: boolean | undefined;
  onCreatorExit?: (() => void) | undefined;
  onOtherWays?: (() => void) | undefined;
};

/**
 * The photo remains mounted from the invitation through the dedication.
 * Cinematic text and opacity follow the actual film clock, not a second timer.
 */
export function KeepFirstPlayReveal({
  name,
  details,
  coverPhotoUrl,
  onOpen,
  opening = false,
  cinematic,
  visualStyle = "Natural",
  camera,
  matchRenderedFrame = false,
  onCreatorExit,
  onOtherWays,
}: Props) {
  const recipient = name.trim() || "You";
  const [failedCover, setFailedCover] = useState<string | undefined>();
  const hasCover = !!coverPhotoUrl && failedCover !== coverPhotoUrl;
  const frame = cinematic ? cinematicOpeningFrame(cinematic.seconds, cinematic.lead, cinematic.message) : undefined;
  const active = !!frame;
  const gradeClass = visualStyle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return (
    <section
      className={`keep-first-play${hasCover ? " keep-first-play--photo" : ""}${active ? " keep-first-play--cinematic" : ""}`}
      aria-label={`A personal Keep for ${recipient}`}
    >
      {hasCover && (
        <div className="keep-first-play__backdrop" aria-hidden="true">
          {matchRenderedFrame && (
            <div className="keep-first-play__ambient" style={{ opacity: .6 * (frame?.veil ?? 1) }}>
              <img className={`keep-first-play__ambient-photo editor-image-${gradeClass}`} src={coverPhotoUrl} alt="" />
            </div>
          )}
          <div className={`keep-first-play__photo-plane${matchRenderedFrame ? " keep-first-play__photo-plane--rendered keep-rendered-portrait-frame" : ""}`}>
            <img
              className={`keep-first-play__cover editor-image-${gradeClass}`}
              src={coverPhotoUrl}
              alt=""
              style={camera}
              fetchPriority="high"
              onError={() => setFailedCover(coverPhotoUrl)}
            />
            <div className="keep-first-play__film-shade photo-shade" />
          </div>
          <div className="keep-first-play__scrim" style={frame ? { opacity: frame.veil } : undefined} />
        </div>
      )}
      <header className="keep-first-play__header">
        <span className="keep-wordmark keep-first-play__wordmark" style={matchRenderedFrame ? {visibility:"hidden"} : undefined}>Keep</span>
      </header>
      {matchRenderedFrame && <div className="keep-first-play__wordmark-plane keep-rendered-portrait-frame">
        <img src="/brand/keep-film-wordmark.png" alt="Keep" />
      </div>}

      <div className="keep-first-play__center">
        <p className="keep-first-play__eyebrow" style={frame ? { opacity: frame.eyebrowOpacity } : undefined}>A KEEP FOR</p>
        <h1 className="keep-first-play__name" style={frame ? { opacity: frame.nameOpacity, transform: `translateY(${-17.5 * frame.nameLift}dvh) scale(${1 - .42 * frame.nameLift})` } : undefined}>{recipient}</h1>
        {!active && !opening && details && <KeepCoverDetails {...details} />}
      </div>

      {frame && frame.words.length > 0 && (
        <blockquote className={`keep-first-play__dedication${(cinematic?.message?.length ?? 0) > 108 ? " keep-first-play__dedication--long" : ""}`} aria-label={cinematic?.message}
          style={{ opacity: frame.quoteOpacity }}>
          {frame.words.map((word, i) => (
            <span key={i} aria-hidden="true" style={{ opacity: frame.wordOpacity[i] }}>{word}{" "}</span>
          ))}
        </blockquote>
      )}

      <footer className="keep-first-play__footer" style={frame ? { opacity: cinematic?.replay ? 0 : frame.invitationOpacity, pointerEvents: "none" } : undefined}>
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
        {onOtherWays && !opening && !active && (
          <button type="button" className="keep-first-play__other-ways" onClick={onOtherWays}>
            Other ways to experience
          </button>
        )}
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
