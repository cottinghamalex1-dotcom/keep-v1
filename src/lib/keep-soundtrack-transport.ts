import {
  soundtrackDurationMatches,
  soundtrackIntegrity,
  soundtrackPath,
  soundtrackSourceTime,
} from "../../supabase/functions/keep-render/soundtrack";
import { claimSoundtrackFocus, releaseSoundtrackFocus, acquirePlaybackSession, releasePlaybackSession } from "./keep-audio-rate";

/** Decode the verified original once into the context sample rate. No streaming
 * MP3 media decoder, resampling in JS, pitch correction, or substitute music.
 * This avoids decoder renegotiation as other mobile media elements start/seek. */
export function createSoundtrackTransport(
  ctx: AudioContext,
  destination: AudioNode,
  mood: string,
  initialTotal: number,
  onFocusLost?: () => void,
  retryOriginal = false,
) {
  const path = soundtrackPath(mood);
  const integrity = soundtrackIntegrity(mood);
  const owner = {};
  let buffer: AudioBuffer | null = null;
  let loading: Promise<AudioBuffer> | null = null;
  let request: AbortController | null = null;
  type PlayingSource = { source: AudioBufferSourceNode; gate: GainNode; anchor: number };
  let active: PlayingSource | null = null;
  let total = Math.max(0, initialTotal),
    offset = 0,
    epoch = 0,
    quietUntil = 0;
  let wanted = false,
    disposed = false;
  let starting: Promise<void> | null = null;
  const retiring = new Set<PlayingSource>();
  const fade = 0.025;
  function load() {
    if (buffer) return Promise.resolve(buffer);
    if (loading) return loading;
    if (!path || !integrity)
      return Promise.reject(new Error("The original soundtrack is unavailable."));
    const decodeOriginal = async (cache: RequestCache) => {
      if (disposed) throw new Error("Music preparation was cancelled.");
      const controller = new AbortController();
      request = controller;
      let timeout: ReturnType<typeof setTimeout>;
      const deadline = new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          controller.abort();
          reject(new Error("The original music took too long to prepare. Please try again."));
        }, retryOriginal ? 10000 : 20000);
      });
      try {
        return await Promise.race([
          (async () => {
            const response = await fetch(path, {
              integrity,
              signal: controller.signal,
              cache,
            });
            if (!response.ok) throw new Error("The original soundtrack could not load.");
            const bytes = await response.arrayBuffer();
            // Verify directly too, for browsers that may ignore Request.integrity.
            if (globalThis.crypto?.subtle) {
              const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
              if ("sha256-" + btoa(String.fromCharCode(...digest)) !== integrity)
                throw new Error("The original soundtrack failed its integrity check.");
            }
            if (controller.signal.aborted || disposed)
              throw new Error("Music preparation was cancelled.");
            const decoded = await ctx.decodeAudioData(bytes);
            if (controller.signal.aborted || disposed)
              throw new Error("Music preparation was cancelled.");
            if (
              !soundtrackDurationMatches(mood, decoded.duration) ||
              decoded.sampleRate !== ctx.sampleRate ||
              decoded.numberOfChannels !== 2 ||
              decoded.length <= 0
            )
              throw new Error("The original soundtrack failed its audio quality check.");
            return decoded;
          })(),
          deadline,
        ]);
      } finally {
        clearTimeout(timeout!);
        if (request === controller) request = null;
      }
    };
    // Optional background music gets one fresh-network retry for stale assets,
    // transient fetch/decode errors, timeouts or a corrupt cache. Never swap
    // the song or bypass its integrity/PCM checks, including on retry.
    loading = decodeOriginal("force-cache")
      .catch((error) => {
        if (!retryOriginal || disposed) throw error;
        return decodeOriginal("reload");
      })
      .then((decoded) => {
        if (disposed) throw new Error("Music preparation was cancelled.");
        buffer = decoded;
        return decoded;
      })
      .finally(() => {
        loading = null;
      });
    return loading;
  }
  const position = () =>
    Math.max(
      0,
      Math.min(total, offset + (active ? Math.max(0, ctx.currentTime - active.anchor) : 0)),
    );
  const endSource = (immediate = false) => {
    const old = active;
    if (immediate) {
      for (const instance of retiring) {
        try {
          instance.source.stop(ctx.currentTime);
        } catch {
          /* ended */
        }
        instance.source.disconnect();
        instance.gate.disconnect();
      }
      retiring.clear();
    }
    if (!old) return;
    offset = position();
    active = null;
    const now = ctx.currentTime,
      end = immediate || old.anchor > now ? now : now + fade;
    const gain = old.gate.gain;
    // The gate has exactly one attack ramp. Calculate the held value rather
    // than relying on AudioParam.value or cancelAndHoldAtTime, whose behavior
    // differs across WebKit and Chromium (including while rendering stalls).
    const held = Math.max(0, Math.min(1, (now - old.anchor) / fade));
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(held, now);
    gain.linearRampToValueAtTime(0, end);
    quietUntil = Math.max(quietUntil, end);
    try {
      old.source.stop(end);
    } catch {
      /* natural ending already occurred */
    }
    if (immediate) {
      old.source.disconnect();
      old.gate.disconnect();
    } else retiring.add(old);
  };
  const pause = (immediate = false) => {
    wanted = false;
    ++epoch;
    starting = null;
    endSource(immediate);
    // Keep focus until the short retiring fade completes, so a new owner can
    // silence it synchronously before playing.
    if (immediate || !retiring.size) releaseSoundtrackFocus(owner);
  };
  const startSource = (decoded: AudioBuffer) => {
    if (offset >= total || disposed) return;
    const source = ctx.createBufferSource(),
      gate = ctx.createGain();
    source.buffer = decoded;
    source.playbackRate.value = 1;
    source.detune.value = 0;
    source.loop = total > decoded.duration;
    gate.gain.value = 0;
    source.connect(gate);
    gate.connect(destination);
    const anchor = Math.max(ctx.currentTime, quietUntil);
    const instance = { source, gate, anchor };
    source.onended = () => {
      retiring.delete(instance);
      if (active === instance) {
        offset = position();
        active = null;
        wanted = false;
        releaseSoundtrackFocus(owner);
      }
      source.disconnect();
      gate.disconnect();
      if (!wanted && !retiring.size) releaseSoundtrackFocus(owner);
    };
    active = instance;
    gate.gain.setValueAtTime(0, anchor);
    gate.gain.linearRampToValueAtTime(1, anchor + fade);
    try {
      source.start(anchor, soundtrackSourceTime(offset, decoded.duration));
    } catch (error) {
      active = null;
      source.disconnect();
      gate.disconnect();
      throw error;
    }
  };
  const reserve = () =>
    claimSoundtrackFocus(owner, () => {
      pause(true);
      onFocusLost?.();
    });
  const play = () => {
    if (disposed) return Promise.resolve();
    if (wanted && starting) return starting;
    if (wanted && active) return Promise.resolve();
    wanted = true;
    const id = ++epoch;
    reserve();
    starting = load()
      .then((decoded) => {
        if (disposed || !wanted || id !== epoch) return;
        startSource(decoded);
      })
      .catch((error) => {
        if (disposed || id !== epoch) return;
        pause(true);
        throw error;
      })
      .finally(() => {
        if (id === epoch) starting = null;
      });
    return starting;
  };
  return {
    reserve,
    prepare: async () => { await load(); },
    play,
    pause,
    position,
    isActive: () => !!active,
    setTotal(seconds: number) {
      total = Math.max(0, seconds);
      if (active && buffer) {
        const loop = total > buffer.duration;
        if (active.source.loop !== loop) active.source.loop = loop;
      }
    },
    seek(seconds: number) {
      const next = Math.max(0, Math.min(total, Number.isFinite(seconds) ? seconds : 0));
      if (Math.abs(next - position()) < 0.001) return;
      const resume = wanted && !!active;
      endSource();
      offset = next;
      if (resume && buffer) startSource(buffer);
    },
    stop() {
      if (disposed) return;
      disposed = true;
      pause(true);
      request?.abort();
      buffer = null;
    },
  };
}

/** Standalone Read, gallery and library audition use the same verified decoder. */
export function createStandaloneSoundtrack(
  mood: string,
  volume: number,
  onInterrupted: (failed?: boolean) => void,
  length = Number.MAX_SAFE_INTEGER,
) {
  const Context =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) throw new Error("Music playback is unavailable on this device.");
  // This is a film, not a live instrument: prioritize hardware buffering
  // over interactive latency to reduce underruns on busy mobile devices.
  const ctx = new Context({ latencyHint: "playback" }),
    gain = ctx.createGain();
  gain.gain.value = volume;
  gain.connect(ctx.destination);
  const sessionOwner = {};
  let disposed = false,
    running = false,
    attempt = 0;
  let watchdog: ReturnType<typeof setInterval> | undefined;
  const clearWatchdog = () => {
    if (watchdog !== undefined) clearInterval(watchdog);
    watchdog = undefined;
  };
  const interrupt = (failed = false) => {
    ++attempt;
    running = false;
    clearWatchdog();
    transport.pause(true);
    releasePlaybackSession(sessionOwner);
    onInterrupted(failed);
  };
  const transport = createSoundtrackTransport(ctx, gain, mood, length, () => {
    interrupt();
  }, true);

  // Invoke resume directly inside the user's tap. A suspended/interrupted
  // WebKit context can leave resume() pending indefinitely; don't report
  // playback until both the context and the original PCM source are ready.
  const ensureRunning = async () => {
    if (ctx.state === "running") return;
    if (ctx.state === "closed") throw new Error("Music session closed.");
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        ctx.resume(),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error("Music could not unlock.")), 4000);
        }),
      ]);
      if ((ctx.state as AudioContextState) !== "running") throw new Error("Music could not unlock.");
    } finally {
      clearTimeout(timeout);
    }
  };
  const onState = () => {
    if (running && ctx.state !== "running") interrupt(true);
  };
  ctx.addEventListener?.("statechange", onState);
  const monitorPlayback = () => {
    clearWatchdog();
    let previousPosition = transport.position();
    let stalledChecks = 0;
    watchdog = setInterval(() => {
      if (!running || disposed) return;
      if (ctx.state !== "running" || !transport.isActive()) {
        interrupt(true);
        return;
      }
      const position = transport.position();
      if (position > previousPosition + 0.01) stalledChecks = 0;
      else if (++stalledChecks >= 3) {
        // A context can claim to be running even when its render clock has
        // frozen. Reset instead of silently showing a working Pause button.
        interrupt(true);
        return;
      }
      previousPosition = position;
    }, 1000);
  };
  return {
    async play() {
      if (disposed) throw new Error("Music session closed.");
      if (running) return;
      const id = ++attempt;
      transport.reserve();
      // Set the intentional media-playback category on the ORIGINAL gesture.
      // A running Web Audio clock can otherwise be inaudible in iOS Silent Mode.
      acquirePlaybackSession(sessionOwner, true);
      try {
        await ensureRunning();
        if (id !== attempt || disposed) return;
        // Keep unlocking and preparation separate. If iOS suspends while
        // loading/decoding, recheck after preparation before scheduling audio.
        await transport.prepare();
        if (id !== attempt || disposed) return;
        await ensureRunning();
        if (id !== attempt || disposed) return;
        await transport.play();
        if (id !== attempt || disposed) return;
        if (ctx.state !== "running" || !transport.isActive())
          throw new Error("Music source did not start.");
        running = true;
        monitorPlayback();
      } catch (error) {
        if (id === attempt && !disposed) {
          transport.pause(true);
          releasePlaybackSession(sessionOwner);
          throw error;
        }
      }
    },
    pause() {
      ++attempt;
      running = false;
      clearWatchdog();
      transport.pause();
      releasePlaybackSession(sessionOwner);
    },
    setVolume(value: number) {
      if (disposed) return;
      gain.gain.setTargetAtTime(Math.max(0, Math.min(1, value)), ctx.currentTime, 0.015);
    },
    stop() {
      if (disposed) return;
      disposed = true;
      ++attempt;
      running = false;
      clearWatchdog();
      ctx.removeEventListener?.("statechange", onState);
      transport.stop();
      gain.disconnect();
      releasePlaybackSession(sessionOwner);
      void ctx.close().catch(() => undefined);
    },
  };
}
