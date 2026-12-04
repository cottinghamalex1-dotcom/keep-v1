import { KEEP_MUSIC_LEAD_SECONDS, KEEP_MUSIC_TAIL_SECONDS, musicEnvelope, musicBalanceLevel, musicUnderLevel, musicGainPoints, KEEP_VOICE_ATTACK_SECONDS } from "../../supabase/functions/keep-render/composition";
export { KEEP_MUSIC_LEAD_SECONDS, KEEP_MUSIC_TAIL_SECONDS, musicEnvelope };
import type { AudioMix, VoiceTone } from "./keep-project";
import { normalizeSoundtrack, soundtrackPath } from "../../supabase/functions/keep-render/soundtrack";
export { MUSIC_FILES } from "../../supabase/functions/keep-render/soundtrack";
import { claimSoundtrackFocus, releaseSoundtrackFocus, lockOriginalAudioRate } from "./keep-audio-rate";
import { createSoundtrackTransport } from "./keep-soundtrack-transport";
import { createVoiceTreatment } from "./keep-voice-profiles";

export type MusicBalance = "Soft" | "Balanced" | "Full";
type MixOptions = Partial<AudioMix>;

/** iOS treats automatic Web Audio as ambient sound: the device can render
 * PCM and advance its clock silently until a real media element starts.
 * A Keep is intentional media playback, not a notification or ambient sound.
 * Acquire the playback category on the original tap, not silent preloading.
 * A lease prevents an old player closing from restoring the category under a
 * new player. Browsers without AudioSession keep their existing behavior. */
type PlaybackSession = { type: string };
let playbackSession: { session: PlaybackSession; previousType: string; owners: Set<object> } | undefined;
export function acquirePlaybackSession(owner: object) {
  try {
    const session = (navigator as unknown as { audioSession?: PlaybackSession }).audioSession;
    if (!session) return;
    const lease = playbackSession?.session === session
      ? playbackSession
      : { session, previousType: session.type, owners: new Set<object>() };
    if (session.type !== "playback") session.type = "playback";
    lease.owners.add(owner);
    playbackSession = lease;
  } catch { /* optional WebKit API; ordinary audio playback still works */ }
}
export function releasePlaybackSession(owner: object) {
  const lease = playbackSession;
  if (!lease?.owners.delete(owner) || lease.owners.size) return;
  playbackSession = undefined;
  try {
    // Do not undo a category explicitly changed elsewhere (e.g. recording).
    if (lease.session.type === "playback") lease.session.type = lease.previousType;
  } catch { /* optional API */ }
}

type MusicBed = {
  reserve: () => void;
  prepare: () => Promise<void>;
  stop: () => void;
  play: () => Promise<void>;
  pause: (immediate?: boolean) => void;
  seek: (filmSeconds: number) => void;
  position: () => number;
  configure: (balance: MusicBalance, voiceDuration: number, introSeconds: number, options: MixOptions) => void;
};

const interpolateGain = (points: Array<[number, number]>, time: number) => {
  for (let i = 1; i < points.length; i++) {
    const [start, from] = points[i - 1]!;
    const [end, to] = points[i]!;
    if (time <= end) return from + (to - from) * Math.max(0, Math.min(1, (time - start) / Math.max(0.001, end - start)));
  }
  return 0;
};

/** Volume automation is independent of the immutable, decoded PCM transport. */
function createMusicBed(ctx: AudioContext, destination: AudioNode, mood: string, balance: MusicBalance, voiceDuration: number, introSeconds: number, options: MixOptions, voiceOnly = false, onFocusLost?: () => void, tailSeconds = KEEP_MUSIC_TAIL_SECONDS): MusicBed {
  if (voiceOnly) {
    const owner = {};
    const release = () => releaseSoundtrackFocus(owner);
    return { reserve: () => claimSoundtrackFocus(owner, () => { release(); onFocusLost?.(); }), stop: release, pause: release, seek(){}, position:()=>0, configure(){}, prepare:async()=>{}, play:async()=>{} };
  }
  const gain = ctx.createGain();
  gain.gain.value = 0; gain.connect(destination);
  const transport = createSoundtrackTransport(ctx, gain, mood, introSeconds + voiceDuration + tailSeconds, onFocusLost);
  let points: Array<[number, number]> = [];
  let playing = false, epoch = 0;
  const schedule = (at: number, soften: boolean) => {
    const now = ctx.currentTime, param = gain.gain;
    if (soften && typeof param.cancelAndHoldAtTime === "function") param.cancelAndHoldAtTime(now);
    else {
      const held = soften ? param.value : 0;
      param.cancelScheduledValues(now);
      param.setValueAtTime(held, now);
    }
    const attack = soften ? .04 : 0;
    if (attack) param.linearRampToValueAtTime(interpolateGain(points, at + attack), now + attack);
    else param.setValueAtTime(interpolateGain(points, at), now);
    for (const [time, value] of points) if (time > at + attack) param.linearRampToValueAtTime(value, now + time - at);
  };
  const configure = (nextBalance: MusicBalance, nextDuration: number, nextIntro: number, nextOptions: MixOptions) => {
    const level = musicBalanceLevel(nextBalance);
    points = musicGainPoints(nextIntro, nextDuration, level, musicUnderLevel(level, nextOptions.ducking !== false), level, nextOptions.fadeIn, nextOptions.fadeOut, tailSeconds);
    transport.setTotal(Math.max(0, nextIntro) + Math.max(1, nextDuration) + tailSeconds);
    if (playing) schedule(transport.position(), true);
  };
  configure(balance, voiceDuration, introSeconds, options);
  return {
    reserve: transport.reserve, prepare: transport.prepare, position: transport.position, configure,
    async play() {
      if (playing) return;
      const id = ++epoch; await transport.play();
      if (id !== epoch) return;
      playing = true; schedule(transport.position(), false);
    },
    pause(immediate = false) {
      ++epoch; playing = false; transport.pause(immediate);
      // Let the source gate finish its ramp against the existing envelope.
      // Cancelling a pending envelope ramp here can jump its level during
      // the fade and produce a click on a buffering event or a rapid pause.
    },
    seek(seconds) { transport.seek(seconds); if (playing) schedule(transport.position(), true); },
    stop() { ++epoch; playing = false; transport.stop(); gain.disconnect(); },
  };
}

/** Await the decoder, not just the media element's optimistic currentTime.
 * On a rejected/failed seek the silent authorization must fail closed. */
export function settleNarrationPosition(audio: HTMLMediaElement, position: number): Promise<boolean> {
  const target = Math.max(0, Number.isFinite(position) ? position : 0);
  return new Promise(resolve => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (ok: boolean) => {
      if (timer !== undefined) clearTimeout(timer);
      audio.removeEventListener("seeked", check);
      audio.removeEventListener("error", fail);
      audio.removeEventListener("emptied", fail);
      resolve(ok);
    };
    const check = () => {
      if (!audio.seeking && Math.abs(audio.currentTime - target) <= 0.015) finish(true);
    };
    const fail = () => finish(false);
    audio.addEventListener("seeked", check);
    audio.addEventListener("error", fail);
    audio.addEventListener("emptied", fail);
    timer = setTimeout(fail, 8000);
    try {
      if (Math.abs(audio.currentTime - target) > 0.001) audio.currentTime = target;
      check();
    } catch { fail(); }
  });
}

export function createKeepVoiceMix(audio: HTMLAudioElement, mood: string, balance: MusicBalance, voiceDuration: number, introSeconds = 3.2, initialOptions: MixOptions = {}, voiceOnly = false, onInterrupted?: () => void, fixedVoiceProfile = false, tailSeconds = KEEP_MUSIC_TAIL_SECONDS) {
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return null;

  // Give WebKit audio rendering more headroom while images/video decode.
  const ctx: AudioContext = new AudioCtx({ latencyHint: "playback" });
  const source = ctx.createMediaElementSource(audio);
  const unlockVoiceRate = lockOriginalAudioRate(audio);
  const treatment = createVoiceTreatment(ctx, initialOptions.voiceTone ?? "natural", initialOptions.voiceTreatmentVersion ?? 2, !fixedVoiceProfile);
  const highpass = treatment.input;

  const voiceGain = ctx.createGain();
  voiceGain.gain.value = 0.6;
  // Keep the decoder's first sample (and any discontinuity after a stall)
  // behind a silent gain until narration is actually ready to play.
  const voiceOnset = ctx.createGain();
  voiceOnset.gain.value = audio.paused ? 0 : 1;
  // A media element can emit multiple playing/waiting events around a
  // stall. Reopening an already open gate used to jump to zero repeatedly.
  // Track the ramp ourselves (including WebKit without cancelAndHoldAtTime)
  // so reversing a ramp never creates an instantaneous amplitude step.
  let voiceRamp = { from: voiceOnset.gain.value, to: voiceOnset.gain.value, start: ctx.currentTime, end: ctx.currentTime };
  const setVoiceGate = (target: number) => {
    if (voiceRamp.to === target) return;
    const at = ctx.currentTime;
    const held = at >= voiceRamp.end ? voiceRamp.to : voiceRamp.from + (voiceRamp.to - voiceRamp.from) * Math.max(0, (at - voiceRamp.start) / (voiceRamp.end - voiceRamp.start));
    const end = at + (target ? KEEP_VOICE_ATTACK_SECONDS : 0.025);
    voiceOnset.gain.cancelScheduledValues(at);
    voiceOnset.gain.setValueAtTime(held, at);
    voiceOnset.gain.linearRampToValueAtTime(target, end);
    voiceRamp = { from: held, to: target, start: at, end };
  };
  let narrationHeld = false;
  const openVoice = () => { if (!narrationHeld) setVoiceGate(1); };
  const closeVoice = () => setVoiceGate(0);
  const onVoicePlay = () => { if (!audio.seeking && audio.readyState >= 2) openVoice(); };
  audio.addEventListener("play", onVoicePlay);
  audio.addEventListener("playing", openVoice);
  audio.addEventListener("pause", closeVoice);
  audio.addEventListener("waiting", closeVoice);
  audio.addEventListener("seeking", closeVoice);
  const onVoiceSeeked = () => { if (!audio.paused && audio.readyState >= 2) openVoice(); };
  audio.addEventListener("seeked", onVoiceSeeked);
  const voiceMute = ctx.createGain();
  const musicMute = ctx.createGain();
  voiceMute.gain.value = initialOptions.voiceMuted ? 0 : 1;
  musicMute.gain.value = initialOptions.musicMuted ? 0 : 1;
  const musicLevel = ctx.createGain();
  musicLevel.gain.value = 1.5;
  const master = ctx.createGain();
  master.gain.value = 0.92;

  source.connect(highpass);
  treatment.output.connect(voiceGain);
  // The optional live cleanup processor is for editing. Recipient playback
  // retains the selected voice EQ/compression/limiter but avoids per-quantum
  // JavaScript work and unused creative effects on the same real-time thread
  // that supplies the soundtrack. This is especially important on iPhones.
  let disposed = false;
  let playbackStarted = false;
  let reducer: AudioWorkletNode | null = null;
  if (!fixedVoiceProfile && ctx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
    void ctx.audioWorklet.addModule("/audio/keep-noise-reducer.js").then(() => {
      // Never rewire the audio graph after the opening music starts. The optional
      // cleanup must attach before playback, otherwise EQ/compression stay active
      // through the current playback without risking a pop or dropout.
      if (disposed || playbackStarted || !audio.paused || audio.currentTime > 0.015) return;
      try {
        const node = new AudioWorkletNode(ctx, "keep-noise-reducer");
        node.connect(highpass);
        source.disconnect(highpass);
        source.connect(node);
        reducer = node;
      } catch {
        // Never interrupt or replace the original voice when a device
        // cannot initialize the optional cleanup processor.
        try { source.disconnect(); source.connect(highpass); } catch { /* ignore */ }
      }
    }).catch(() => undefined);
  }
  voiceGain.connect(voiceOnset);
  voiceOnset.connect(voiceMute);
  voiceMute.connect(master);
  // A gentle peak limiter protects the combined voice and music from overs.
  const peakLimiter = ctx.createDynamicsCompressor();
  peakLimiter.threshold.value = -7;
  peakLimiter.knee.value = 0;
  peakLimiter.ratio.value = 18;
  peakLimiter.attack.value = 0.003;
  peakLimiter.release.value = 0.09;
  master.connect(peakLimiter);
  peakLimiter.connect(ctx.destination);

  musicLevel.connect(musicMute);
  musicMute.connect(master);
  let options: MixOptions = { ...initialOptions };
  let duration = voiceDuration;
  let lead = introSeconds;
  let currentMood = mood;
  let currentBalance = balance;
  const loseFocus = () => { audio.pause(); void pause(true).catch(() => undefined); onInterrupted?.(); };
  let music = createMusicBed(ctx, musicLevel, mood, balance, duration, lead, options, voiceOnly, loseFocus, tailSeconds);
  let desiredPlaying = false;
  let playbackEpoch = 0;
  let pendingStart: Promise<void> | null = null;
  let narrationPrimed = false;
  let pendingPrime: Promise<boolean> | null = null;
  /**
   * Safari grants audible media permission per HTMLMediaElement. Invoke
   * play() in the original Experience tap, not after the opening timer.
   * The Web Audio narration gate stays at zero for all priming events.
   * Reuse this exact element and rewind it before the soundtrack starts.
   */
  const primeNarration = (position = 0) => {
    if (disposed) return Promise.resolve(false);
    if (narrationPrimed) return Promise.resolve(true);
    if (pendingPrime) return pendingPrime;
    narrationHeld = true;
    closeVoice();
    let nativePlay: Promise<void>;
    try { nativePlay = audio.play(); } catch { return Promise.resolve(false); }
    const prime = Promise.resolve(nativePlay).then(async () => {
      if (disposed) return false;
      audio.pause();
      // currentTime is only the requested position during an asynchronous
      // WebKit seek, not evidence that the decoder has actually rewound.
      if (!(await settleNarrationPosition(audio, position)) || disposed) return false;
      narrationPrimed = true;
      return true;
    }).catch(() => false).finally(() => {
      if (pendingPrime === prime) pendingPrime = null;
    });
    pendingPrime = prime;
    return prime;
  };
  const holdNarration = () => {
    narrationHeld = true;
    closeVoice();
  };
  const releaseNarration = () => {
    narrationHeld = false;
    // The media element is paused here. Opening its gain before play() is
    // safe, and prevents the first words being lost if Safari delays the
    // playing event after the real audio samples have begun.
    if (!audio.seeking) openVoice();
  };
  const sessionOwner = {};
  const unlock = () => {
    if (disposed) return Promise.resolve();
    // This must happen even when the context already reports "running":
    // that state alone does not prove the iPhone is routing audible media.
    if (fixedVoiceProfile) acquirePlaybackSession(sessionOwner);
    return ctx.state === "running" ? Promise.resolve() : ctx.resume();
  };
  const pause = async (immediate = false) => {
    desiredPlaying = false;
    playbackEpoch++;
    pendingStart = null;
    music.pause(immediate);
    // Keep the same hardware/decoder session across every editor pause.
    // Repeated suspend/resume cycles can renegotiate iOS audio sample rates
    // and cause audible chirps or pitch shifts. The media and gates are silent;
    // only leaving the playback session closes the context.
    closeVoice();
  };
  // Hardware interruption must never resume music ahead of narration.
  let lastState = ctx.state;
  const onContextState = () => {
    const wasRunning = lastState === "running"; lastState = ctx.state;
    if (wasRunning && ctx.state !== "running" && desiredPlaying && !disposed) loseFocus();
  };
  ctx.addEventListener?.("statechange", onContextState);
  const play = () => {
    if (disposed) return Promise.resolve();
    if (desiredPlaying && pendingStart) return pendingStart;
    if (desiredPlaying && ctx.state === "running") return music.play();
    desiredPlaying = true;
    playbackStarted = true;
    stopMusicSample();
    music.reserve();
    const id = ++playbackEpoch;
    const resume = unlock();
    const run = async () => {
      try {
        await resume;
        lastState = ctx.state;
        if (disposed || id !== playbackEpoch || !desiredPlaying) {
          return;
        }
        await music.play();
      } catch (error) {
        if (id !== playbackEpoch || disposed) return;
        await pause();
        throw error;
      } finally {
        if (id === playbackEpoch) pendingStart = null;
      }
    };
    pendingStart = run();
    return pendingStart;
  };

  return {
    context: ctx,
    unlock,
    primeNarration,
    holdNarration,
    releaseNarration,
    // Warm the verified PCM without claiming audio focus or starting playback.
    prepare: () => music.prepare(),
    musicPosition: () => music.position(),
    play,
    pause,
    seekNarration: (narrationSeconds: number) => {
      if (disposed) return;
      const time = Math.max(0, Math.min(duration, Number.isFinite(narrationSeconds) ? narrationSeconds : 0));
      music.seek(time < 0.05 ? 0 : lead + time);
    },
    setNarrationDuration: (newDuration: number, newLead = lead) => {
      if (disposed || !Number.isFinite(newDuration) || newDuration <= 0) return;
      if (duration === newDuration && lead === newLead) return;
      duration = newDuration;
      lead = newLead;
      music.configure(currentBalance, duration, lead, options);
    },
    setLevels: (voice: number, backing: number) => {
      const v = Math.max(0, Math.min(100, Number.isFinite(voice) ? voice : 60)) / 100;
      const m = Math.max(0, Math.min(100, Number.isFinite(backing) ? backing : 60)) / 100;
      const at = ctx.currentTime;
      voiceGain.gain.setTargetAtTime(v * 1.0, at, 0.025);
      musicLevel.gain.setTargetAtTime(m * 2.5, at, 0.025);
    },
    setVoiceTone: fixedVoiceProfile ? () => undefined : treatment.setTone,
    setMuted: (muted: boolean) => {
      const at = ctx.currentTime;
      master.gain.cancelScheduledValues(at);
      master.gain.setTargetAtTime(muted ? 0.0001 : 0.92, at, 0.025);
    },
    setTrackMutes: (voiceMuted: boolean, musicMuted: boolean) => {
      const at = ctx.currentTime;
      voiceMute.gain.setTargetAtTime(voiceMuted ? 0 : 1, at, 0.03);
      musicMute.gain.setTargetAtTime(musicMuted ? 0 : 1, at, 0.03);
    },
    restartMusic: (nextMood = currentMood, nextBalance = currentBalance, nextOptions: MixOptions = options) => {
      if (disposed) return;
      const sourceChanged = normalizeSoundtrack(nextMood) !== normalizeSoundtrack(currentMood);
      const changed = nextBalance !== currentBalance || nextOptions.fadeIn !== options.fadeIn ||
        nextOptions.fadeOut !== options.fadeOut || nextOptions.ducking !== options.ducking;
      if (!sourceChanged && !changed) return;
      currentMood = nextMood;
      currentBalance = nextBalance;
      options = { ...nextOptions };
      if (!sourceChanged) {
        music.configure(currentBalance, duration, lead, options);
        return;
      }
      // Only an explicit choice actually replaces the original file. Keep
      // its position on the narration timeline instead of starting over.
      const at = music.position();
      if (desiredPlaying) loseFocus();
      music.stop();
      music = createMusicBed(ctx, musicLevel, currentMood, currentBalance, duration, lead, options, voiceOnly, loseFocus, tailSeconds);
      music.seek(at);
    },
    stop: async () => {
      if (disposed) return;
      disposed = true;
      if (pendingPrime) audio.pause();
      pendingPrime = null;
      desiredPlaying = false;
      playbackEpoch++;
      pendingStart = null;
      ctx.removeEventListener?.("statechange", onContextState);
      unlockVoiceRate();
      audio.removeEventListener("play", onVoicePlay);
      audio.removeEventListener("playing", openVoice);
      audio.removeEventListener("pause", closeVoice);
      audio.removeEventListener("waiting", closeVoice);
      audio.removeEventListener("seeking", closeVoice);
      audio.removeEventListener("seeked", onVoiceSeeked);
      music.stop();
      try { reducer?.disconnect(); } catch { /* ignore */ }
      try { source.disconnect(); } catch { /* ignore */ }
      try { await ctx.close(); } catch { /* ignore */ }
      finally { releasePlaybackSession(sessionOwner); }
    },
  };
}

/** Music auditions are independent of the full-film PCM mixer. Play the exact
 * bundled original through a native media element on the actual tap: iOS can
 * otherwise run a Web Audio clock silently, and downloading/decoding a whole
 * 3–5 minute track before a 12-second audition is unnecessarily fragile. */
type MusicSampleState = "loading" | "playing" | "idle";
type MusicSample = {
  audio: HTMLAudioElement;
  timer: number | null;
  unlockRate: () => void;
  cancelStartup?: (() => void) | undefined;
  onState?: ((state: MusicSampleState, error?: string) => void) | undefined;
  detach: () => void;
};
let activeSample: MusicSample | null = null;

export async function playMusicSample(mood: string, seconds = 9, onState?: (state: MusicSampleState, error?: string) => void) {
  stopMusicSample();
  const path = soundtrackPath(mood);
  if (!path) throw new Error("This music sample is unavailable.");
  const audio = new Audio(path);
  audio.preload = "metadata";
  audio.muted = false;
  audio.volume = .65;
  audio.loop = false;
  const sample: MusicSample = { audio, timer: null, onState, unlockRate: lockOriginalAudioRate(audio), detach: () => {} };
  activeSample = sample;
  const finish = (error?: string) => {
    if (activeSample === sample) stopMusicSample(error);
  };
  const ended = () => finish();
  const failed = () => finish("Couldn't load that music sample. Tap play to try again.");
  const hidden = () => { if (document.hidden) finish(); };
  audio.addEventListener("ended", ended);
  audio.addEventListener("pause", ended);
  audio.addEventListener("error", failed);
  document.addEventListener("visibilitychange", hidden);
  sample.detach = () => {
    audio.removeEventListener("ended", ended);
    audio.removeEventListener("pause", ended);
    audio.removeEventListener("error", failed);
    document.removeEventListener("visibilitychange", hidden);
  };
  claimSoundtrackFocus(sample, ended);
  acquirePlaybackSession(sample);
  sample.onState?.("loading");
  // Invoke play synchronously, before any await, while Safari has permission.
  // The timeout and cancellation settle even a stalled native play() promise.
  try {
    const startupDeadline = new Promise<void>((resolve, reject) => {
      sample.cancelStartup = resolve;
      sample.timer = window.setTimeout(() => reject(new Error("Music is taking too long to load. Tap play to retry.")), 15000);
    });
    await Promise.race([audio.play(), startupDeadline]);
    if (activeSample !== sample) return;
    if (sample.timer !== null) window.clearTimeout(sample.timer);
    sample.cancelStartup = undefined;
    sample.onState?.("playing");
    sample.timer = window.setTimeout(ended, Math.max(1, seconds) * 1000);
  } catch (error) {
    finish(error instanceof Error && error.message.includes("too long") ? error.message : "Couldn't play that music sample. Tap play to try again.");
  }
}

export function stopMusicSample(error?: string) {
  const sample = activeSample;
  if (!sample) return;
  activeSample = null;
  if (sample.timer !== null) window.clearTimeout(sample.timer);
  sample.cancelStartup?.();
  sample.detach();
  sample.unlockRate();
  releaseSoundtrackFocus(sample);
  try {
    sample.audio.pause();
    sample.audio.removeAttribute("src");
    sample.audio.load();
  } finally {
    releasePlaybackSession(sample);
    if (error) sample.onState?.("idle", error);
    else sample.onState?.("idle");
  }
}
