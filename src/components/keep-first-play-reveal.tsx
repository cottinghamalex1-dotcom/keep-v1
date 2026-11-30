import { useLayoutEffect, useRef, useState } from "react";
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
  const transitioning = opening || active;
  const sectionRef = useRef<HTMLElement>(null);
  const nameRef = useRef<HTMLHeadingElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const [nameTravel, setNameTravel] = useState<number | null>(null);
  // Measure the undisturbed layout, including multi-line names and card details.
  // offsetTop/offsetHeight ignore the animated transform so the name lands at
  // the same cinematic focal point without a layout jump.
  useLayoutEffect(() => {
    const section = sectionRef.current;
    const heading = nameRef.current;
    if (!section || !heading) return;
    const measure = () => {
      if (!section.clientHeight) return;
      // Long, multi-line names can already sit near the target on small phones.
      // Preserve a noticeable upward glide for them as well.
      setNameTravel(Math.min(-section.clientHeight * .05, section.clientHeight * .345 - heading.offsetTop - heading.offsetHeight / 2));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    for (const element of [section, heading, footerRef.current, detailsRef.current]) {
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [recipient, details?.title, details?.occasion, details?.from, details?.date, !!onOtherWays, !!onCreatorExit]);
  const nameOffset = frame ? (nameTravel === null
    ? `${-17.5 * frame.nameLift}dvh`
    : `${nameTravel * frame.nameLift}px`) : undefined;
  const gradeClass = visualStyle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return (
    <section
      ref={sectionRef}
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
        <h1 ref={nameRef} className="keep-first-play__name" data-name-settled={frame?.nameLift === 1} style={frame ? { opacity: frame.nameOpacity, transform: `translateY(${nameOffset}) scale(${1 - .42 * frame.nameLift})` } : undefined}>{recipient}</h1>
        {/* Keep the details' original layout slot; fading them must not reflow the name. */}
        {details && <div ref={detailsRef} className="keep-first-play__details" aria-hidden={transitioning}
          style={frame ? { opacity: frame.detailsOpacity } : undefined}>
          <KeepCoverDetails {...details} />
        </div>}
      </div>

      {frame && frame.words.length > 0 && (
        <blockquote className={`keep-first-play__dedication${(cinematic?.message?.length ?? 0) > 108 ? " keep-first-play__dedication--long" : ""}`} aria-label={cinematic?.message} data-reveal-started={frame.wordOpacity.some(opacity => opacity > 0)}
          style={{ opacity: frame.quoteOpacity }}>
          {frame.words.map((word, i) => (
            <span key={i} aria-hidden="true" style={{ opacity: frame.wordOpacity[i] }}>{word}{" "}</span>
          ))}
        </blockquote>
      )}

      <footer ref={footerRef} className="keep-first-play__footer" style={frame ? { opacity: cinematic?.replay ? 0 : frame.invitationOpacity, pointerEvents: "none" } : undefined}>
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
        {onOtherWays && (
          <button type="button" className="keep-first-play__other-ways" onClick={onOtherWays}
            disabled={transitioning} aria-hidden={transitioning}>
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
