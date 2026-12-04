import { useEffect, useRef, useState } from "react";
import type { MediaItem } from "@/lib/keep-project";
import { livePhotoTransform } from "@/lib/keep-live-camera";
import { cameraMotion, transitionSeconds } from "../../supabase/functions/keep-render/composition";
import { videoWindow } from "../../supabase/functions/keep-render/video-window";

export type PhotoTransition = NonNullable<MediaItem["transition"]>;

const BEFORE_MS = 250;
const AFTER_MS = 650;
const LOAD_TIMEOUT_MS = 6000;

/**
 * A silent, one-shot preview over the existing editor canvas. The selected
 * moment stays underneath; only the incoming layer changes opacity, just as
 * in CinematicMedia. Wait for its first decoded frame before revealing it.
 * A new tap mounts a fresh instance so even the selected option replays.
 */
export function KeepPhotoTransitionPreview({
  next,
  index,
  transition,
  imageClassName,
  onFinish,
}: {
  next: MediaItem;
  index: number;
  transition: PhotoTransition;
  imageClassName: string;
  onFinish: (failed?: boolean) => void;
}) {
  const [phase, setPhase] = useState<"loading" | "ready" | "revealed">("loading");
  const finish = useRef(onFinish);
  finish.current = onFinish;
  const mounted = useRef(false);
  const fadeMs = Math.round(transitionSeconds(transition) * 1000);
  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const durationMs = reducedMotion ? 0 : fadeMs;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        if (phase === "loading") finish.current(true);
        else if (phase === "ready") setPhase("revealed");
        else finish.current();
      },
      phase === "loading" ? LOAD_TIMEOUT_MS : phase === "ready" ? BEFORE_MS : durationMs + AFTER_MS,
    );
    return () => window.clearTimeout(timer);
  }, [phase, durationMs]);

  const ready = () => setPhase((current) => (current === "loading" ? "ready" : current));
  const readyVideo = (video: HTMLVideoElement) => {
    if (video.readyState < 2 || video.seeking) return;
    const start = videoWindow(next, video.duration).start;
    if (Math.abs(video.currentTime - start) > 0.04) {
      try {
        video.currentTime = start;
      } catch {
        /* wait for seek or timeout */
      }
      return;
    }
    ready();
  };
  const { focusX, focusY } = cameraMotion(next, index);
  const mediaStyle = {
    objectPosition: `${focusX}% ${focusY}%`,
    transformOrigin: `${focusX}% ${focusY}%`,
    transform: livePhotoTransform(next, index, 0),
  };
  const mediaClass = `absolute inset-0 block h-full w-full object-cover [backface-visibility:hidden] ${imageClassName}`;
  return (
    <div
      aria-hidden="true"
      data-testid="photo-transition-preview"
      data-transition={transition}
      data-phase={phase}
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        opacity: phase === "revealed" ? 1 : 0,
        transition: durationMs ? `opacity ${durationMs}ms ease-in-out` : "none",
      }}
    >
      {next.kind === "video" ? (
        <video
          src={next.url}
          muted
          playsInline
          preload="auto"
          className={mediaClass}
          style={mediaStyle}
          onLoadedMetadata={(event) => readyVideo(event.currentTarget)}
          onLoadedData={(event) => readyVideo(event.currentTarget)}
          onSeeked={(event) => readyVideo(event.currentTarget)}
          onCanPlay={(event) => readyVideo(event.currentTarget)}
          onError={() => finish.current(true)}
        />
      ) : (
        <img
          src={next.url}
          alt=""
          className={mediaClass}
          style={mediaStyle}
          decoding="async"
          onLoad={(event) => {
            const image = event.currentTarget;
            if (typeof image.decode !== "function") {
              ready();
              return;
            }
            void image.decode().then(
              () => {
                if (mounted.current) ready();
              },
              () => {
                if (mounted.current) {
                  if (image.naturalWidth > 0) ready();
                  else finish.current(true);
                }
              },
            );
          }}
          onError={() => finish.current(true)}
        />
      )}
    </div>
  );
}
