import { KEEP_MUSIC_LEAD_SECONDS, KEEP_MUSIC_TAIL_SECONDS, musicEnvelope, musicBalanceLevel, musicUnderLevel, musicGainPoints, KEEP_VOICE_ATTACK_SECONDS } from "../../supabase/functions/keep-render/composition";
export { KEEP_MUSIC_LEAD_SECONDS, KEEP_MUSIC_TAIL_SECONDS, musicEnvelope };
import type { AudioMix, VoiceTone } from "./keep-project";
import { normalizeSoundtrack, soundtrackPath, soundtrackDuration, soundtrackDurationMatches, soundtrackSourceTime } from "../../supabase/functions/keep-render/soundtrack";
export { MUSIC_FILES } from "../../supabase/functions/keep-render/soundtrack";
import { claimSoundtrackFocus, releaseSoundtrackFocus, lockOriginalAudioRate } from "./keep-audio-rate";
import { createVoiceTreatment } from "./keep-voice-profiles";

export type MusicBalance = "Soft" | "Balanced" | "Full";
type MixOptions = Partial<AudioMix>;

type MusicBed = {
  stop: () => void;
  play: () => Promise<void>;
  pause: () => void;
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

/** One streaming decoder for the original track, for every Keep length.
 * All edit operations are gain automation or an explicit timeline seek.
 * No alternate synthesis, pitch shifting, competing decoders or song splices. */
function createMusicBed(ctx: AudioContext, destination: AudioNode, mood: string, balance: MusicBalance, voiceDuration: number, introSeconds: number, options: MixOptions, voiceOnly = false, onFocusLost?: () => void): MusicBed {
  const path = soundtrackPath(mood);
  if (voiceOnly || !path) {
    // A voice-only audition never opens an unnecessary music decoder.
    return {stop(){}, pause(){}, seek(){}, position:()=>0, configure(){}, play:async()=>{
      if (!voiceOnly) throw new Error("The original soundtrack is unavailable. Select a music track to continue.");
    }};
  }
  const player = new Audio(path);
  player.preload = "auto";
  const unlockRate = lockOriginalAudioRate(player);
  const source = ctx.createMediaElementSource(player);
  const gain = ctx.createGain();
  gain.gain.value = 0;
  source.connect(gain);
  // A separate transport gate silences decoder discontinuities independently
  // of the editable musical envelope. The original music never passes through
  // the narration EQ, room, saturator or noise reducer.
  const gate = ctx.createGain();
  gate.gain.value = 0;
  gain.connect(gate);
  gate.connect(destination);
  const closeGate = () => {
    const now = ctx.currentTime;
    gate.gain.cancelScheduledValues(now);
    gate.gain.setValueAtTime(0, now);
  };
  const openGate = () => {
    const now = ctx.currentTime;
    gate.gain.cancelScheduledValues(now);
    gate.gain.setValueAtTime(0, now);
    gate.gain.linearRampToValueAtTime(1, now + 0.045);
  };

  let total = introSeconds + voiceDuration + KEEP_MUSIC_TAIL_SECONDS;
  let points: Array<[number, number]> = [];
  let offset = 0;
  let anchor = 0;
  let playing = false;
  let wanted = false;
  let stopped = false;
  let epoch = 0;
  let pending: Promise<void> | null = null;
  let pendingSeek: number | null = null;
  const trackLength = () => Number.isFinite(player.duration) && player.duration > 0 ? player.duration : soundtrackDuration(mood)!;
  // The decoded media position, not a wall-clock estimate, is the authority.
  // During buffering the context clock can run while the original MP3 does not.
  // For long Keeps, unwrap the native loop to its nearest film-time occurrence.
  const position = () => {
    if (!playing || pendingSeek !== null || player.readyState === 0) return offset;
    const sourceTime = player.currentTime;
    const expected = offset + Math.max(0, ctx.currentTime - anchor);
    const length = trackLength();
    const unwrapped = player.loop && length > 0
      ? sourceTime + Math.max(0, Math.round((expected - sourceTime) / length)) * length
      : sourceTime;
    return Math.max(0, Math.min(total, unwrapped));
  };
  const verifyFile = () => {
    if (Number.isFinite(player.duration) && player.duration > 0 && !soundtrackDurationMatches(mood, player.duration)) {
      throw new Error("The music file could not be verified. Please reload and try again.");
    }
  };
  const schedule = (at: number, soften: boolean) => {
    const now = ctx.currentTime;
    const param = gain.gain;
    // Changes to ducking, fade or balance touch volume only, never the decoder.
    if (soften && typeof param.cancelAndHoldAtTime === "function") param.cancelAndHoldAtTime(now);
    else {
      const held = soften ? param.value : 0;
      param.cancelScheduledValues(now);
      param.setValueAtTime(held, now);
    }
    const attack = soften ? 0.04 : 0;
    if (attack) param.linearRampToValueAtTime(interpolateGain(points, at + attack), now + attack);
    else param.setValueAtTime(interpolateGain(points, at), now);
    for (const [time, value] of points) if (time > at + attack) param.linearRampToValueAtTime(value, now + time - at);
  };
  const configure = (nextBalance: MusicBalance, nextDuration: number, nextIntro: number, nextOptions: MixOptions) => {
    const at = position();
    total = Math.max(0, nextIntro) + Math.max(1, nextDuration) + KEEP_MUSIC_TAIL_SECONDS;
    const level = musicBalanceLevel(nextBalance);
    points = musicGainPoints(nextIntro, nextDuration, level, musicUnderLevel(level, nextOptions.ducking !== false), level, nextOptions.fadeIn, nextOptions.fadeOut);
    // Loop only at the actual end, and only if the film needs it.
    const loop = total > trackLength();
    if (player.loop !== loop) player.loop = loop;
    if (playing) schedule(at, true);
  };
  configure(balance, voiceDuration, introSeconds, options);

  const alignPendingSeek = () => {
    if (pendingSeek === null) return;
    try {
      const target = soundtrackSourceTime(pendingSeek, trackLength());
      if (Math.abs(player.currentTime - target) > 0.001) player.currentTime = target;
      if (player.readyState > 0) pendingSeek = null;
    } catch { /* loadedmetadata will retry against the same original file */ }
  };
  const onMetadata = () => {
    player.loop = total > trackLength();
    alignPendingSeek();
  };
  player.addEventListener("loadedmetadata", onMetadata);
  // A stall/seek can expose partial decoder samples. Open the gate only once
  // the same source is actually producing audio again, never by changing rate.
  const onReady = () => {
    if (!wanted || !playing || player.seeking || player.paused) return;
    const at = position();
    offset = at;
    anchor = ctx.currentTime;
    schedule(at, false);
    openGate();
  };
  player.addEventListener("waiting", closeGate);
  player.addEventListener("seeking", closeGate);
  player.addEventListener("playing", onReady);
  player.addEventListener("seeked", onReady);

  const pause = () => {
    if (stopped || (!wanted && !playing && !pending)) return;
    offset = position();
    wanted = false;
    ++epoch;
    pending = null;
    playing = false;
    closeGate();
    gain.gain.cancelScheduledValues(ctx.currentTime);
    player.pause();
    releaseSoundtrackFocus(player);
  };
  const seek = (filmSeconds: number) => {
    offset = Math.max(0, Math.min(total, Number.isFinite(filmSeconds) ? filmSeconds : 0));
    anchor = ctx.currentTime;
    closeGate();
    pendingSeek = offset;
    alignPendingSeek();
    // A seek is deliberate. Restart the same volume timeline at the new
    // position without restarting, replacing or changing rate of the track.
    if (playing) {
      schedule(offset, false);
      if (!player.seeking && !player.paused) openGate();
    }
  };
  const play = () => {
    if (stopped) return Promise.resolve();
    if (wanted && pending) return pending;
    if (wanted && playing) return Promise.resolve();
    wanted = true;
    const id = ++epoch;
    claimSoundtrackFocus(player, () => { pause(); onFocusLost?.(); });
    const run = async () => {
      try {
        verifyFile();
        alignPendingSeek();
        await player.play();
        // A superseded async play must never revive a stopped or paused track.
        if (stopped || id !== epoch || !wanted) {
          if (stopped || !wanted) player.pause();
          return;
        }
        verifyFile();
        anchor = ctx.currentTime;
        playing = true;
        schedule(offset, false);
        openGate();
      } catch (error) {
        if (stopped || id !== epoch) return;
        pause();
        // Surface retry, not a synthetic score or a different soundtrack.
        throw error;
      } finally {
        if (id === epoch) pending = null;
      }
    };
    pending = run();
    return pending;
  };
  return {
    play, pause, seek, position, configure,
    stop() {
      if (stopped) return;
      pause();
      stopped = true;
      player.removeEventListener("loadedmetadata", onMetadata);
      player.removeEventListener("waiting", closeGate);
      player.removeEventListener("seeking", closeGate);
      player.removeEventListener("playing", onReady);
      player.removeEventListener("seeked", onReady);
      closeGate();
      unlockRate();
      player.removeAttribute("src");
      player.load();
      try { source.disconnect(); gain.disconnect(); gate.disconnect(); } catch { /* already released */ }
    },
  };
}

export function createKeepVoiceMix(audio: HTMLAudioElement, mood: string, balance: MusicBalance, voiceDuration: number, introSeconds = 3.2, initialOptions: MixOptions = {}, voiceOnly = false) {
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return null;

  const ctx: AudioContext = new AudioCtx();
  const source = ctx.createMediaElementSource(audio);
  const unlockVoiceRate = lockOriginalAudioRate(audio);
  const treatment = createVoiceTreatment(ctx, initialOptions.voiceTone ?? "natural", initialOptions.voiceTreatmentVersion ?? 2, true);
  const highpass = treatment.input;

  const voiceGain = ctx.createGain();
  voiceGain.gain.value = 0.6;
  // Keep the decoder's first sample (and any discontinuity after a stall)
  // behind a silent gain until narration is actually ready to play.
  const voiceOnset = ctx.createGain();
  voiceOnset.gain.value = audio.paused ? 0 : 1;
  const openVoice = () => {
    const at = ctx.currentTime;
    voiceOnset.gain.cancelScheduledValues(at);
    voiceOnset.gain.setValueAtTime(0, at);
    voiceOnset.gain.linearRampToValueAtTime(1, at + KEEP_VOICE_ATTACK_SECONDS);
  };
  const closeVoice = () => {
    const at = ctx.currentTime;
    voiceOnset.gain.cancelScheduledValues(at);
    voiceOnset.gain.setValueAtTime(0, at);
  };
  audio.addEventListener("playing", openVoice);
  audio.addEventListener("pause", closeVoice);
  audio.addEventListener("waiting", closeVoice);
  audio.addEventListener("seeking", closeVoice);
  const onVoiceSeeked = () => { if (!audio.paused && audio.readyState >= 3) openVoice(); };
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
  // A low-level adaptive expander attenuates background noise between phrases.
  // AudioWorklet is optional; the EQ/compression/limiter stay active on older iOS.
  let disposed = false;
  let playbackStarted = false;
  let reducer: AudioWorkletNode | null = null;
  if (ctx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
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
  const loseFocus = () => { audio.pause(); void pause().catch(() => undefined); };
  let music = createMusicBed(ctx, musicLevel, mood, balance, duration, lead, options, voiceOnly, loseFocus);
  let desiredPlaying = false;
  let playbackEpoch = 0;
  let pendingStart: Promise<void> | null = null;
  const pause = async () => {
    desiredPlaying = false;
    playbackEpoch++;
    pendingStart = null;
    music.pause();
    // Keep the same hardware/decoder session across every editor pause.
    // Repeated suspend/resume cycles can renegotiate iOS audio sample rates
    // and cause audible chirps or pitch shifts. The media and gates are silent;
    // only leaving the playback session closes the context.
    closeVoice();
  };
  const play = () => {
    if (disposed) return Promise.resolve();
    if (desiredPlaying && pendingStart) return pendingStart;
    if (desiredPlaying && ctx.state === "running") return music.play();
    desiredPlaying = true;
    playbackStarted = true;
    stopMusicSample();
    const id = ++playbackEpoch;
    const resume = ctx.state === "running" ? Promise.resolve() : ctx.resume();
    const run = async () => {
      try {
        await resume;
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
    setVoiceTone: treatment.setTone,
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
      music.stop();
      music = createMusicBed(ctx, musicLevel, currentMood, currentBalance, duration, lead, options, voiceOnly, loseFocus);
      music.seek(at);
      if (desiredPlaying && ctx.state === "running") void music.play().catch(() => undefined);
    },
    stop: async () => {
      if (disposed) return;
      disposed = true;
      desiredPlaying = false;
      playbackEpoch++;
      pendingStart = null;
      unlockVoiceRate();
      audio.removeEventListener("playing", openVoice);
      audio.removeEventListener("pause", closeVoice);
      audio.removeEventListener("waiting", closeVoice);
      audio.removeEventListener("seeking", closeVoice);
      audio.removeEventListener("seeked", onVoiceSeeked);
      music.stop();
      try { reducer?.disconnect(); } catch { /* ignore */ }
      try { source.disconnect(); } catch { /* ignore */ }
      try { await ctx.close(); } catch { /* ignore */ }
    },
  };
}

let activeSample: { audio: HTMLAudioElement; timer: number | null; unlockRate: () => void } | null = null;

export async function playMusicSample(mood: string, seconds = 9) {
  stopMusicSample();
  const path = soundtrackPath(mood);
  if (!path) throw new Error("The original soundtrack is unavailable.");
  const audio = new Audio(path);
  audio.preload = "auto";
  audio.volume = 0.65;
  const sample = { audio, timer: null as number | null, unlockRate: lockOriginalAudioRate(audio) };
  // Claim ownership before awaiting play(). A rapid edit, new sample or
  // navigation can now cancel a still-loading player without orphan music.
  activeSample = sample;
  claimSoundtrackFocus(audio, () => { if (activeSample === sample) stopMusicSample(); });
  try {
    await audio.play();
    if (activeSample !== sample) { audio.pause(); return; }
    sample.timer = window.setTimeout(() => { if (activeSample === sample) stopMusicSample(); }, seconds * 1000);
  } catch (error) {
    if (activeSample !== sample) return;
    stopMusicSample();
    throw error;
  }
}

export function stopMusicSample() {
  const sample = activeSample;
  if (!sample) return;
  activeSample = null;
  releaseSoundtrackFocus(sample.audio);
  if (sample.timer !== null) window.clearTimeout(sample.timer);
  sample.unlockRate();
  sample.audio.pause();
  sample.audio.removeAttribute("src");
  sample.audio.load();
}
