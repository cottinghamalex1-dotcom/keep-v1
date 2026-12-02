import {
  soundtrackDurationMatches,
  soundtrackIntegrity,
  soundtrackPath,
  soundtrackSourceTime,
} from "../../supabase/functions/keep-render/soundtrack";
import { claimSoundtrackFocus, releaseSoundtrackFocus } from "./keep-audio-rate";

/** Decode the verified original once into the context sample rate. No streaming
 * MP3 media decoder, resampling in JS, pitch correction, or substitute music.
 * This avoids decoder renegotiation as other mobile media elements start/seek. */
export function createSoundtrackTransport(
  ctx: AudioContext,
  destination: AudioNode,
  mood: string,
  initialTotal: number,
  onFocusLost?: () => void,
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
    const controller = new AbortController();
    request = controller;
    let timeout: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new Error("The original music took too long to prepare. Please try again."));
      }, 20000);
    });
    loading = Promise.race([
      (async () => {
        const response = await fetch(path, {
          integrity,
          signal: controller.signal,
          cache: "force-cache",
        });
        if (!response.ok) throw new Error("The original soundtrack could not load.");
        const bytes = await response.arrayBuffer();
        // Verify directly too, for browsers that may ignore Request.integrity.
        if (globalThis.crypto?.subtle) {
          const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
          if ("sha256-" + btoa(String.fromCharCode(...digest)) !== integrity)
            throw new Error("The original soundtrack failed its integrity check.");
        }
        if (controller.signal.aborted) throw new Error("Music preparation was cancelled.");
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
    ])
      .then((decoded) => {
        if (disposed || controller.signal.aborted)
          throw new Error("Music preparation was cancelled.");
        buffer = decoded;
        return decoded;
      })
      .finally(() => {
        clearTimeout(timeout);
        if (request === controller) {
          request = null;
          loading = null;
        }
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
  onInterrupted: () => void,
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
  let disposed = false,
    running = false,
    attempt = 0;
  const transport = createSoundtrackTransport(ctx, gain, mood, length, () => {
    ++attempt;
    running = false;
    onInterrupted();
  });
  const onState = () => {
    if (running && ctx.state !== "running") {
      running = false;
      ++attempt;
      transport.pause(true);
      onInterrupted();
    }
  };
  ctx.addEventListener?.("statechange", onState);
  return {
    async play() {
      if (disposed) return;
      const id = ++attempt;
      transport.reserve();
      if (ctx.state !== "running") await ctx.resume();
      if (id !== attempt || disposed) return;
      await transport.play();
      if (id === attempt && !disposed) {
        running = true;
        if (ctx.state !== "running") onState();
      }
    },
    pause() {
      ++attempt;
      running = false;
      transport.pause();
    },
    setVolume(value: number) {
      gain.gain.setTargetAtTime(Math.max(0, Math.min(1, value)), ctx.currentTime, 0.015);
    },
    stop() {
      if (disposed) return;
      disposed = true;
      ++attempt;
      running = false;
      ctx.removeEventListener?.("statechange", onState);
      transport.stop();
      gain.disconnect();
      void ctx.close().catch(() => undefined);
    },
  };
}
