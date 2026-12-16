import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { videoWindow } from "../../supabase/functions/keep-render/video-window";
import { advanceLivePhoto, livePhotoTarget, livePhotoTransform } from "@/lib/keep-live-camera";
import { cameraMotion, transitionSeconds } from "../../supabase/functions/keep-render/composition";

export type CinematicMoment = {
  url: string;
  kind: "image" | "video";
  displayDurationSec?: number | undefined;
  videoEndSec?: number | undefined;
  videoStartSec?: number | undefined; // selfie closing scene begins near the end of the filmed take
  isSelfie?: boolean | undefined;
  focusX?: number | undefined;
  focusY?: number | undefined;
  zoom?: number | undefined;
  motion?: "in" | "out" | "left" | "right" | undefined;
  transition?: "fade" | "dissolve" | "cut" | undefined;
};

type Props = {
  item: CinematicMoment;
  nextItem?: CinematicMoment | undefined;
  followingItem?: CinematicMoment | undefined;
  sceneKey?: string | number | undefined;
  motionIndex?: number | undefined;
  playing?: boolean;
  duration?: number;
  /** Narration-clock seconds within the current scene; avoids animations
   * finishing early or restarting when a user seeks or when media buffers. */
  sceneElapsed?: number;
  /** Rate-limit camera movement in Watch mode without affecting editor seeks. */
  smoothMotion?: boolean;
  /** Explicit editor seek revision; live movement stays bounded between seeks. */
  seekRevision?: number;
  className?: string;
  imageClassName?: string;
  /** Fires once the visible opening media has actually decoded. */
  onFirstFrameReady?: (() => void) | undefined;
  onMediaError?: (() => void) | undefined;
};

type Scene = { key: string; item: CinematicMoment; duration: number; motionDuration: number; imageClassName: string; index: number };
type Slot = 0 | 1;
type Layers = [Scene | null, Scene | null];
type State = { slots: Layers; active: Slot; pending: Slot | null; revealed: boolean };
type LivePhoto = { node: HTMLImageElement; scene: Scene; fraction: number; target: number; running: boolean; seekRevision?: number | undefined };

const flip = (slot: Slot): Slot => slot === 0 ? 1 : 0;

/**
 * Two persistent layers: the last decoded image/video NEVER unmounts while
 * the next frame is loading. The incoming layer is decoded behind the scenes
 * and dissolves over the existing image. Once complete, it remains mounted
 * as the active layer (no remount/black flashes on Safari).
 */
export function CinematicMedia({
  item, nextItem, followingItem, sceneKey, motionIndex = 0, playing = true, duration: suppliedDuration, sceneElapsed, smoothMotion = false, seekRevision, className = "", imageClassName = "", onFirstFrameReady, onMediaError,
}: Props) {
  const key = JSON.stringify([sceneKey ?? item.url, item.url, item.kind]);
  const authoredDuration = suppliedDuration ?? item.displayDurationSec;
  const duration = typeof authoredDuration === "number" && Number.isFinite(authoredDuration) && authoredDuration > 0 ? authoredDuration : 7;
  // A still is visible during its outgoing transition as well as its allotted
  // narration window. Reserve that time for the camera rather than ending the
  // move early and leaving a frozen photograph under the dissolve.
  const motionDuration = duration + (item.kind === "image" && nextItem ? transitionSeconds(item.transition) : 0);
  const [failedScenes,setFailedScenes]=useState<Set<string>>(()=>new Set());
  // Keep the last decoded photo available if Safari briefly paints black
  // while buffering a video. Never replace it with an undecoded image.
  const [lastReadyStill, setLastReadyStill] = useState<string | null>(null);
  const [bufferingVideos, setBufferingVideos] = useState<Set<string>>(() => new Set());
  const [state, setState] = useState<State>(() => ({
    slots: [{ key, item, duration, motionDuration, imageClassName, index: motionIndex }, null], active: 0, pending: null, revealed: false,
  }));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readyRef = useRef<string | null>(null);
  const latestKey = useRef(key);
  latestKey.current = key;
  const readyCallback = useRef(onFirstFrameReady);
  readyCallback.current = onFirstFrameReady;
  const markFirstReady = (scene: Scene, isPending: boolean) => {
    if(isPending||scene.key!==latestKey.current||readyRef.current===scene.key)return;
    readyRef.current=scene.key;
    readyCallback.current?.();
  };
  const videos = useRef<[HTMLVideoElement | null, HTMLVideoElement | null]>([null, null]);
  const decodedPhotos = useRef<[{key:string;node:HTMLImageElement} | null, {key:string;node:HTMLImageElement} | null]>([null, null]);
  const currentState = useRef(state);
  currentState.current = state;
  const photos = useRef<[HTMLImageElement | null, HTMLImageElement | null]>([null, null]);
  const livePhotos = useRef<[LivePhoto | null, LivePhoto | null]>([null, null]);
  const timed = typeof sceneElapsed === "number" && Number.isFinite(sceneElapsed);
  const liveMotion = smoothMotion && timed;
  // React updates the desired camera position, not the actual DOM transform.
  // A skipped audio sample or slow decode cannot make a visible layer catch up
  // instantly. Retain its real displayed pose across pauses and dissolves.
  useLayoutEffect(() => {
    state.slots.forEach((scene, slot) => {
      const node = photos.current[slot];
      if (!timed || !scene || scene.item.kind !== "image" || !node) {
        livePhotos.current[slot] = null;
        if (!scene || scene.item.kind !== "image") decodedPhotos.current[slot] = null;
        return;
      }
      let camera = livePhotos.current[slot];
      const freshCamera = !camera || camera.node !== node || camera.scene.key !== scene.key;
      if (!camera || freshCamera) {
        camera = { node, scene, fraction: 0, target: 0, running: false, seekRevision };
        livePhotos.current[slot] = camera;
      }
      camera.scene = scene;
      const isCurrent = scene.key === key;
      const visible = slot === state.active || (state.pending === slot && state.revealed);
      const dissolvingOut = !isCurrent && slot === state.active;
      camera.running = playing && ((isCurrent && visible) || dissolvingOut);
      if (isCurrent) {
        const target = livePhotoTarget(sceneElapsed!, scene.motionDuration, scene.index === 0);
        const explicitSeek = seekRevision !== undefined && (camera.seekRevision !== seekRevision || (freshCamera && !playing));
        if (liveMotion && !explicitSeek) camera.target = Math.max(camera.target, target);
        else camera.fraction = camera.target = target; // explicit editor scrubbing is immediate
        camera.seekRevision = seekRevision;
      } else if (dissolvingOut) {
        // Continue gently from the real painted pose once the next photo is
        // ready. Never snap to the outgoing image's final zoom when it decodes.
        camera.target = Math.max(camera.target, livePhotoTarget(scene.motionDuration, scene.motionDuration, scene.index === 0));
      }
      // A freshly mounted or outgoing photo retains its actual pose, rather
      // than being sent to 100% of the zoom while the next photo loads.
      const transform = livePhotoTransform(scene.item, scene.index, camera.fraction);
      if (node.style.transform !== transform) node.style.transform = transform;
    });
  });
  useEffect(() => {
    if (!timed || !playing || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let last: number | undefined;
    const tick = (now: number) => {
      const dt = last === undefined ? 0 : (now - last) / 1000;
      last = now;
      for (const camera of livePhotos.current) {
        if (!camera?.running || camera.fraction >= camera.target) continue;
        camera.fraction = advanceLivePhoto(camera.fraction, camera.target, dt);
        camera.node.style.transform = livePhotoTransform(camera.scene.item, camera.scene.index, camera.fraction);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [timed, playing]);
  const activeScene = state.slots[state.active];
  const transition = activeScene?.item.transition ?? "dissolve";
  const fadeMs = Math.round(transitionSeconds(transition)*1000);

  // Pre-stage the immediately following scene in the inactive layer. A short
  // trimmed video needs a chance to seek before its narration window starts;
  // the hidden element buffers only, and never starts a second playback.
  const queuedKey = nextItem?.url && typeof sceneKey === "number"
    ? JSON.stringify([sceneKey + 1, nextItem.url, nextItem.kind]) : null;
  useLayoutEffect(() => {
    const next: Scene = { key, item, duration, motionDuration, imageClassName, index: motionIndex };
    const queued: Scene | null = queuedKey && nextItem ? {
      key: queuedKey, item: nextItem, duration: nextItem.displayDurationSec ?? 7,
      motionDuration: nextItem.displayDurationSec ?? 7, imageClassName, index: motionIndex + 1,
    } : null;
    setState((previous) => {
      const current = previous.slots[previous.active];
      const incoming = previous.pending !== null ? previous.slots[previous.pending] : null;
      // Settings edits update the existing scene without triggering a slideshow cut.
      if (current?.key === key) {
        // Ignore parent renders that recreated an equivalent item object:
        // interrupting an in-flight dissolve can reveal an undecoded frame.
        const old = current.item;
        if (old.url === item.url && old.kind === item.kind &&
          old.focusX === item.focusX && old.focusY === item.focusY &&
          old.zoom === item.zoom && old.motion === item.motion &&
          old.transition === item.transition && old.videoStartSec === item.videoStartSec && old.videoEndSec === item.videoEndSec && current.duration === duration && current.motionDuration === motionDuration &&
          current.imageClassName === imageClassName && current.index === motionIndex && previous.pending === null &&
          (previous.slots[flip(previous.active)]?.key ?? null) === queuedKey) return previous;
        // A seek back to the active photo cancels the outstanding dissolve.
        // Otherwise a late decode can resurrect a scene the user left.
        const slots = [...previous.slots] as Layers;
        slots[previous.active] = next;
        slots[flip(previous.active)] = queued;
        return { ...previous, slots, pending: null, revealed: false };
      }
      if (incoming?.key === key) {
        if (incoming.item === item && incoming.duration === duration && incoming.motionDuration === motionDuration && incoming.imageClassName === imageClassName && incoming.index === motionIndex) return previous;
        const slots = [...previous.slots] as Layers;
        slots[previous.pending!] = next;
        return { ...previous, slots };
      }
      const pending = flip(previous.active);
      const slots = [...previous.slots] as Layers;
      const warmVideo = videos.current[pending];
      const warmed = previous.slots[pending]?.key === key && (
        item.kind === "video"
          ? !!warmVideo && warmVideo.readyState >= 2 && !warmVideo.seeking && canRevealVideo(warmVideo, next)
          : decodedPhotos.current[pending]?.key === key && decodedPhotos.current[pending]?.node === photos.current[pending]
      );
      slots[pending] = next;
      return { ...previous, slots, pending, revealed: warmed };
    });
  }, [key, item, duration, motionDuration, imageClassName, motionIndex, queuedKey, state.active]);

  useEffect(() => {
    const slot = state.pending !== null && state.revealed ? state.pending : state.active;
    const ready = decodedPhotos.current[slot];
    if (ready && ready.key === state.slots[slot]?.key && ready.node === photos.current[slot]) {
      setLastReadyStill(state.slots[slot]!.item.url);
    }
  }, [state.active, state.pending, state.revealed, state.slots]);

  const requestPendingVideo = (slot: Slot, scene: Scene, video: HTMLVideoElement) => {
    const live = currentState.current;
    if (!playing || live.pending !== slot || live.revealed || live.slots[slot]?.key !== scene.key ||
        scene.key !== latestKey.current || videos.current[slot] !== video || video.readyState < 1 || !video.paused) return;
    // A frame may not decode until play() is requested. Only prime the clip
    // whose actual narration window has started, never a queued clip. Pause
    // the outgoing decoder first and keep its still visible until we can reveal.
    videos.current[flip(slot)]?.pause();
    video.muted = true;
    void video.play()?.catch(() => undefined);
  };
  useEffect(() => {
    const foreground = state.pending !== null && state.revealed ? state.pending : state.active;
    const pendingSlot = state.pending;
    const pendingScene = pendingSlot === null ? null : state.slots[pendingSlot];
    const pendingVideo = pendingSlot === null ? null : videos.current[pendingSlot];
    const startingPending = Boolean(playing && !state.revealed && pendingScene?.item.kind === "video" &&
      pendingScene.key === latestKey.current && pendingVideo && pendingVideo.readyState >= 1);
    if (startingPending && pendingSlot !== null && pendingScene && pendingVideo) {
      requestPendingVideo(pendingSlot, pendingScene, pendingVideo);
      return;
    }
    videos.current.forEach((video, slot) => {
      if (!video) return;
      if (playing && slot === foreground) {
        if (video.paused) void video.play()?.catch(() => undefined);
      } else video.pause();
    });
  }, [playing, state.active, state.pending, state.revealed, state.slots[0]?.key, state.slots[1]?.key]);

  useEffect(()=>{
    // The narration clock owns video time too. A pending clip remains paused
    // until its first frame appears; it must not run ahead while invisible.
    const foreground = state.pending !== null && state.revealed ? state.pending : state.active;
    const visible = state.slots[foreground];
    if (!visible || visible.key !== key || visible.item.kind !== "video") return;
    if (typeof sceneElapsed !== "number" || !Number.isFinite(sceneElapsed)) return;
    const video = videos.current[foreground];
    if (!video || video.seeking || video.readyState < 2 || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const offset = visible.item.videoStartSec ?? 0;
    const range = videoWindow(visible.item, video.duration);
    // Small regular clips loop naturally. Modulo is essential: clamping a
    // 5-second video at its final frame while the photo scene lasts 15 seconds
    // repeatedly seeks Safari at every tick and causes black flashes.
    const loop = !visible.item.isSelfie;
    const wanted = loop
      ? visible.item.videoEndSec !== undefined ? range.start + (sceneElapsed % Math.max(.01, range.length)) : (offset + sceneElapsed) % video.duration
      : Math.max(0, Math.min(video.duration - 0.05, offset + sceneElapsed));
    const difference = Math.abs(video.currentTime - wanted);
    const drift = loop && visible.item.videoEndSec === undefined ? Math.min(difference, Math.abs(video.duration - difference)) : difference;
    if ((drift > 1.0 || (visible.item.videoEndSec !== undefined && (video.currentTime < range.start - .04 || video.currentTime >= range.end))) && !bufferingVideos.has(visible.key)) {
      try { video.currentTime = wanted; } catch { /* Safari may still be preparing this clip. */ }
    }
  }, [sceneElapsed, state.active, state.pending, state.revealed, state.slots, key]);

  const canRevealVideo = (video:HTMLVideoElement, scene:Scene) => {
    const offset=scene.item.videoStartSec;
    if(typeof offset!=="number"||offset<0.1)return true;
    // A Safari video can announce "canplay" while it still displays frame 0.
    return !video.seeking && Math.abs(video.currentTime-offset)<0.4;
  };
  const reveal = (slot: Slot, scene: Scene) => {
    let first = 0;
    let second = 0;
    first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        setState((previous) => previous.pending === slot && previous.slots[slot]?.key === scene.key && latestKey.current === scene.key && !previous.revealed
          ? { ...previous, revealed: true } : previous);
      });
    });
    // RAFs are short-lived; when a later scene arrives, its identity check wins.
    void first;
    void second;
  };

  const pendingKey = state.pending === null ? null : state.slots[state.pending]?.key;
  useEffect(() => {
    if (state.pending === null || !state.revealed || !pendingKey) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setState((previous) => {
        if (previous.pending === null || !previous.revealed || previous.slots[previous.pending]?.key !== pendingKey || latestKey.current !== pendingKey) return previous;
        const newActive = previous.pending;
        const slots = [...previous.slots] as Layers;
        slots[previous.active] = null;
        return { slots, active: newActive, pending: null, revealed: false };
      });
      timer.current = null;
    }, fadeMs + 50);
    return () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  }, [state.pending, state.revealed, fadeMs, pendingKey]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const renderMedia = (scene: Scene, slot: Slot) => {
    const moment = scene.item;
    if(failedScenes.has(scene.key)){
      // Missing files should not replace a treasured photo with a dark card.
      // Favor the last successfully loaded photograph; use a light branded
      // backdrop only when no photo is available at all.
      const still=lastReadyStill || [nextItem,followingItem].find(m=>m?.kind==="image"&&m.url)?.url;
      return <div className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden bg-[#E9E0D5] px-8 text-center">
        {still ? <img src={still} alt="" className="absolute inset-0 h-full w-full object-cover"/>
          : <span className="font-display text-[45px] text-[#564739]">Keep</span>}
      </div>;
    }
    const { focusX: x, focusY: y, from, to, shift } = cameraMotion(moment, scene.index);
    const isPending = state.pending === slot;
    const isQueued = slot !== state.active && !isPending;
    // In narrated Keeps the actual recording clock owns every frame. Do not
    // let a one-shot CSS animation finish and freeze while the photo stays up.
    // Non-live (editor) frames follow the exact authored time; live photos
    // retain their last painted pose while the next image decodes.
    const fraction = timed ? (scene.key === key
      ? Math.max(0, Math.min(1, sceneElapsed! / Math.max(0.1, scene.duration)))
      : 1) : null;
    const translate = fraction === null ? undefined : shift[0] + (shift[1] - shift[0]) * fraction;
    const scale = fraction === null ? undefined : from + (to - from) * fraction;
    const motionStyle = {
      objectPosition: `${x}% ${y}%`,
      transformOrigin: `${x}% ${y}%`,
      animation: fraction === null ? `keep-cinematic-move ${Math.max(0.1, scene.motionDuration)}s linear both` : "none",
      animationPlayState: playing && (!isPending || state.revealed) ? "running" as const : "paused" as const,
      // Live photos are painted by the bounded camera loop above; CSS
      // transitions continually retargeted by React used to stall then snap.
      ...(fraction !== null && moment.kind !== "image" ? { transform: `translateX(${translate}%) scale(${scale})` } : {}),
      ["--keep-from" as string]: `translateX(${shift[0]}%) scale(${from})`,
      ["--keep-to" as string]: `translateX(${shift[1]}%) scale(${to})`,
    };
    const mediaClass = `absolute inset-0 block h-full w-full object-cover will-change-transform [backface-visibility:hidden] ${scene.imageClassName}`;
    return moment.kind === "video"
      ? <video
          key={scene.key}
          ref={(node) => { videos.current[slot] = node; }}
          src={moment.url} muted playsInline loop={!moment.isSelfie && moment.videoEndSec === undefined} autoPlay={false}
          preload="auto" onLoadedMetadata={(event)=>{
             if(typeof moment.videoStartSec==="number" && moment.videoStartSec>0.05) {
               try{event.currentTarget.currentTime=Math.min(Math.max(0,event.currentTarget.duration-.05),moment.videoStartSec);}catch{/* Safari not ready */}
             }
             requestPendingVideo(slot, scene, event.currentTarget);
           }}
          onTimeUpdate={(event) => {
            const clip = event.currentTarget;
            if (moment.videoEndSec !== undefined && !clip.seeking) {
              const range = videoWindow(moment, clip.duration);
              if (range.length > 0 && (clip.currentTime < range.start - .04 || clip.currentTime >= range.end)) clip.currentTime = range.start;
            }
          }}
          onEnded={(event) => {
            if (moment.videoEndSec !== undefined && playing) {
              const clip = event.currentTarget;
              clip.currentTime = videoWindow(moment, clip.duration).start;
              void clip.play()?.catch(() => undefined);
            }
          }}
          onLoadedData={(event) => {
            setBufferingVideos(old => {
              if (!old.has(scene.key)) return old;
              const next = new Set(old); next.delete(scene.key); return next;
            });
            if(!canRevealVideo(event.currentTarget,scene))return;
            if(isPending)reveal(slot,scene);
            else markFirstReady(scene,isPending);
          }}
          onSeeked={(event)=>{
            if(!canRevealVideo(event.currentTarget,scene))return;
            if(isPending)reveal(slot,scene);
            else markFirstReady(scene,isPending);
          }}
          onCanPlay={(event) => {
            if(event.currentTarget.readyState<2||!canRevealVideo(event.currentTarget,scene))return;
            if(isPending)reveal(slot,scene);
            else markFirstReady(scene,isPending);
          }}
          onWaiting={() => { if (scene.key === key && (!isPending || state.revealed))
            setBufferingVideos(old => new Set(old).add(scene.key)); }}
          onStalled={() => { if (scene.key === key && (!isPending || state.revealed))
            setBufferingVideos(old => new Set(old).add(scene.key)); }}
          onPlaying={(event) => {
            const video = event.currentTarget;
            if (video.readyState < 2) return;
            setBufferingVideos(old => { if (!old.has(scene.key)) return old; const next = new Set(old); next.delete(scene.key); return next; });
            // Some browsers decode the first trimmed frame only once this
            // muted playback request starts; keep the exact trim gate.
            if (isPending && canRevealVideo(video,scene)) reveal(slot,scene);
          }}
          onError={() => { if(scene.key===key && onMediaError){onMediaError();return;} if(!isPending){setFailedScenes(old=>new Set(old).add(scene.key));markFirstReady(scene,isPending);} if (isPending) setState((old) => {
            if (old.pending !== slot) return old;
            const slots = [...old.slots] as Layers;
            slots[slot] = null;
            return { ...old, slots, pending: null, revealed: false };
          }); }}
          className={mediaClass} style={{ ...motionStyle, opacity: bufferingVideos.has(scene.key) ? 0 : 1 }}
        />
      : <img
          key={scene.key}
          data-keep-cinematic-photo
          ref={(node) => {
            photos.current[slot] = node;
            if (node && decodedPhotos.current[slot]?.node !== node) decodedPhotos.current[slot] = null;
          }}
          src={moment.url} alt="" decoding="async" fetchPriority={isQueued ? "low" : "auto"}
          onLoad={(event) => {
            const element = event.currentTarget;
            const ready = () => {
              // Ignore a late decode from a scene we have already skipped.
              if (!element.isConnected || photos.current[slot] !== element) return;
              decodedPhotos.current[slot] = {key:scene.key,node:element};
              // A pre-staged image is decoded but not yet the authored scene.
              if (scene.key !== latestKey.current) return;
              const live = currentState.current;
              if (live.slots[slot]?.key !== scene.key) return;
              setLastReadyStill(scene.item.url);
              if (live.pending === slot) reveal(slot, scene);
              else if (live.active === slot) markFirstReady(scene, false);
            };
            if (typeof element.decode === "function")
              void element.decode().catch(() => undefined).finally(ready);
            else ready();
          }}
          onError={() => {
            if (scene.key !== latestKey.current && currentState.current.active !== slot) {
              setState(old => {
                if (old.slots[slot]?.key !== scene.key || old.active === slot || old.pending === slot) return old;
                const slots = [...old.slots] as Layers; slots[slot] = null;
                return { ...old, slots };
              });
              return;
            }
            if(scene.key===latestKey.current && onMediaError){onMediaError();return;} if(!isPending){setFailedScenes(old=>new Set(old).add(scene.key));markFirstReady(scene,isPending);} if (isPending) setState((old) => {
            if (old.pending !== slot) return old;
            const slots = [...old.slots] as Layers;
            slots[slot] = null;
            return { ...old, slots, pending: null, revealed: false };
          }); }}
          className={mediaClass} style={motionStyle}
        />;
  };

  return <div className={`isolate overflow-hidden bg-[#171719] ${className}`}>
    {lastReadyStill && (activeScene?.item.kind === "video" || failedScenes.has(activeScene?.key ?? ""))
      ? <img src={lastReadyStill} alt="" aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
      : <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#E9E0D5]">
          <span className="font-display text-5xl tracking-[-.07em] text-[#564739]">Keep</span>
        </div>}
    <style>{`@keyframes keep-cinematic-move {from {transform:var(--keep-from)} to {transform:var(--keep-to)}} @media (prefers-reduced-motion:reduce) {[style*="keep-cinematic-move"] {animation:none!important} [data-keep-cinematic-photo]{transform:var(--keep-from)!important}}`}</style>
    {state.slots.map((scene, slot) => scene && <div key={slot} className="absolute inset-0 will-change-[opacity]"
      style={{
        zIndex: slot === state.pending ? 2 : 1,
        opacity: slot === state.active || (slot === state.pending && state.revealed) ? 1 : 0,
        transition: slot === state.pending && fadeMs ? `opacity ${fadeMs}ms ease-in-out` : "none",
        pointerEvents: "none",
      }}>
      {renderMedia(scene, slot as Slot)}
    </div>)}
  </div>;
}
