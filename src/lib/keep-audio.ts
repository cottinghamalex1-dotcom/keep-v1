import { KEEP_MUSIC_LEAD_SECONDS, KEEP_MUSIC_TAIL_SECONDS, musicEnvelope, musicBalanceLevel, musicUnderLevel, musicGainPoints, KEEP_VOICE_ATTACK_SECONDS } from "../../supabase/functions/keep-render/composition";
export { KEEP_MUSIC_LEAD_SECONDS, KEEP_MUSIC_TAIL_SECONDS, musicEnvelope };
import type { AudioMix, VoiceTone } from "./keep-project";
import { musicCrossfadeCurves, musicLoopPlan, shouldPrepareMusicLoop } from "./keep-music-loop";
import { createVoiceTreatment } from "./keep-voice-profiles";

export type MusicBalance = "Soft" | "Balanced" | "Full";
type MixOptions = Partial<AudioMix>;

type MusicConfig = {
  chords: number[][];
  waveform: OscillatorType;
  chordSeconds: number;
  brightness: number;
};

const configs: Record<string, MusicConfig> = {
  "Intentional": { chords: [[48,55,60,64],[45,52,57,60],[41,48,53,57],[43,50,55,59]], waveform: "sine", chordSeconds: 4.8, brightness: 1250 },
  "Warm + Nostalgic": { chords: [[48,55,60,64],[45,52,57,60],[41,48,53,57],[43,50,55,59]], waveform: "sine", chordSeconds: 4.8, brightness: 1250 },
  "Joyful": { chords: [[48,55,60,64],[53,60,65,69],[45,52,57,60],[55,62,67,71]], waveform: "triangle", chordSeconds: 3.4, brightness: 1800 },
  "Cinematic": { chords: [[45,52,57,60],[41,48,53,57],[48,55,60,64],[43,50,55,59]], waveform: "sine", chordSeconds: 5.8, brightness: 950 },
  "Romantic": { chords: [[48,55,60,64],[52,59,64,67],[45,52,57,60],[53,60,65,69]], waveform: "sine", chordSeconds: 5.2, brightness: 1150 },
  "Hopeful": { chords: [[48,55,60,64],[55,62,67,71],[45,52,57,60],[53,60,65,69]], waveform: "triangle", chordSeconds: 4.2, brightness: 1550 },
  "Playful": { chords: [[60,64,67,72],[62,65,69,74],[57,60,64,69],[55,59,62,67]], waveform: "triangle", chordSeconds: 2.8, brightness: 2100 },
  "Reflective": { chords: [[45,52,57,60],[48,55,60,64],[41,48,53,57],[43,50,55,59]], waveform: "sine", chordSeconds: 6.2, brightness: 850 },
  "Acoustic": { chords: [[48,55,60,64],[43,50,55,59],[45,52,57,60],[41,48,53,57]], waveform: "triangle", chordSeconds: 4.4, brightness: 1450 },
  "Piano": { chords: [[48,55,60,64],[45,52,57,60],[53,60,65,69],[43,50,55,59]], waveform: "sine", chordSeconds: 4.0, brightness: 1350 },
};

const balanceLevels: Record<string, { intro: number; under: number; outro: number }> = {
  Soft: { intro: 0.105, under: 0.026, outro: 0.075 },
  Balanced: { intro: 0.145, under: 0.045, outro: 0.11 },
  Full: { intro: 0.19, under: 0.072, outro: 0.15 },
};

/** The same audio envelope is used in Watch and Listen, including the supplied MP3. */
/** Music opens alone, ducks under the voice, then lifts and fades after the last word. */
function applyMusicEnvelope(gain: AudioParam, start: number, intro: number, duration: number, introLevel: number, underLevel: number, outroLevel: number, options: MixOptions) {
  const points = musicGainPoints(intro, duration, introLevel, underLevel, outroLevel, options.fadeIn, options.fadeOut);
  gain.cancelScheduledValues(start);
  gain.setValueAtTime(0, start);
  for (const [time, value] of points.slice(1)) {
    gain.linearRampToValueAtTime(value, start + time);
  }
}

const midiHz = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

type ScheduledMusic = {
  gain: GainNode;
  nodes: OscillatorNode[];
  stop: () => void;
};

function scheduleMusic(
  ctx: AudioContext,
  destination: AudioNode,
  mood: string,
  balance: MusicBalance,
  voiceDuration: number,
  introSeconds = 3.2,
  options: MixOptions = {},
): ScheduledMusic {
  const cfg = configs[mood] ?? configs["Warm + Nostalgic"]!;
  const levels = balanceLevels[balance] ?? balanceLevels["Balanced"]!;
  const musicGain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = cfg.brightness;
  filter.Q.value = 0.35;
  musicGain.connect(filter);
  filter.connect(destination);

  const start = ctx.currentTime + 0.02;
  const total = Math.max(20, introSeconds + voiceDuration + KEEP_MUSIC_TAIL_SECONDS + 0.2);
  const under = options.ducking === false ? levels.intro * 0.75 : levels.under;
  applyMusicEnvelope(musicGain.gain, start, introSeconds, voiceDuration, levels.intro, under, levels.outro, options);

  const nodes: OscillatorNode[] = [];
  const beat = 0.625; // 96 BPM; 24 bars of 4 beats = 60 seconds
  const bars = Math.ceil(total / (beat * 4)) + 1;
  const progression = [
    [48, 55, 60, 64], [45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59],
    [48, 55, 60, 64], [45, 52, 57, 60], [53, 60, 65, 69], [43, 50, 55, 59],
  ];
  const melody = [76, 74, 72, 71, 72, 76, 79, 76, 74, 72, 69, 71, 72, 74, 76, 72,
                  76, 79, 81, 79, 76, 74, 72, 71, 69, 72, 74, 76, 72, 71, 69, 67];
  const note = (pitch: number, at: number, length: number, volume: number, timbre: "piano" | "strings") => {
    if (at > start + total) return;
    const osc = ctx.createOscillator();
    const voiceGain = ctx.createGain();
    osc.type = timbre === "piano" ? "triangle" : "sine";
    osc.frequency.setValueAtTime(midiHz(pitch), at);
    if (timbre === "piano") {
      osc.frequency.exponentialRampToValueAtTime(midiHz(pitch) * 0.9995, at + 0.08);
      voiceGain.gain.setValueAtTime(0.0001, at);
      voiceGain.gain.exponentialRampToValueAtTime(volume, at + 0.018);
      voiceGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * 0.26), at + Math.min(length * 0.6, 0.85));
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    } else {
      voiceGain.gain.setValueAtTime(0.0001, at);
      voiceGain.gain.linearRampToValueAtTime(volume, at + Math.min(0.75, length * 0.35));
      voiceGain.gain.setValueAtTime(volume, at + Math.max(0.8, length * 0.7));
      voiceGain.gain.linearRampToValueAtTime(0.0001, at + length);
    }
    osc.connect(voiceGain);
    voiceGain.connect(musicGain);
    osc.start(at);
    osc.stop(at + length + 0.02);
    nodes.push(osc);
  };
  for (let bar = 0; bar < bars; bar++) {
    const chord = progression[bar % progression.length]!;
    const barStart = start + bar * beat * 4;
    // Gentle bass notes and chord pads, deliberately restrained under speech.
    note(chord[0]!, barStart, beat * 3.85, 0.07, "strings");
    for (let k = 1; k < 4; k++) note(chord[k]!, barStart + 0.08, beat * 3.7, 0.065, "strings");
    // Broken piano chords create movement and clear harmonic changes.
    const pattern = [0, 2, 1, 3, 1, 2, 3, 1];
    for (let i = 0; i < 8; i++) {
      const pitch = chord[pattern[i]!]! + (i >= 4 ? 12 : 0);
      note(pitch, barStart + i * beat * 0.5, beat * 1.2, 0.19, "piano");
    }
    // A sparse original melody; leave intentional gaps for the voice.
    if (bar % 4 !== 3) {
      const base = (bar * 2) % melody.length;
      note(melody[base]!, barStart + beat * 0.15, beat * 1.65, 0.12, "piano");
      note(melody[(base + 1) % melody.length]!, barStart + beat * 2.1, beat * 1.5, 0.095, "piano");
    }
  }

  return {
    gain: musicGain,
    nodes,
    stop: () => {
      for (const node of nodes) {
        try { node.stop(); } catch { /* already stopped */ }
      }
      try { musicGain.disconnect(); } catch { /* ignore */ }
      try { filter.disconnect(); } catch { /* ignore */ }
    },
  };
}

/** Music files deployed in public/audio. Filename mapping is kept centralized so
 * replacing a soundtrack never changes the name stored in existing Keeps.
 * "Worth Keeping" is an alias for older published Keeps only.
 */
export const MUSIC_FILES: Record<string, string> = {
  "Intentional": "/audio/intentional.mp3",
  "Warm + Nostalgic": "/audio/warm-nostalgic.mp3",
  "Joyful": "/audio/joyful.mp3",
  "Cinematic": "/audio/cinematic.mp3",
  "Romantic": "/audio/romantic.mp3",
  "Hopeful": "/audio/hopeful.mp3",
  "Playful": "/audio/playful.mp3",
  "Reflective": "/audio/reflective.mp3",
  "Acoustic": "/audio/acoustic.mp3",
  "Piano": "/audio/piano.mp3",
};

const normalizeMood = (mood: string) => mood === "Worth Keeping" ? "Intentional" : mood;
type MusicBed = { stop: () => void; play?: () => Promise<void>; pause?: () => void };

function createMusicBed(ctx: AudioContext, destination: AudioNode, mood: string, balance: MusicBalance, voiceDuration: number, introSeconds: number, options: MixOptions): MusicBed {
  const choice = normalizeMood(mood);
  const musicPath = MUSIC_FILES[choice];
  if (!musicPath) return scheduleMusic(ctx, destination, choice, balance, voiceDuration, introSeconds, options);

  // The backing track has two alternating streaming decoders. Each transition
  // overlaps the SAME MP3 before its baked-in ending/fade. Their individual
  // gains are independent of the voice-over ducking/end envelope below.
  const players = [new Audio(musicPath), new Audio(musicPath)] as const;
  const channels = players.map((player, index) => {
    player.preload = index === 0 ? "auto" : "metadata";
    player.loop = true; // Native fallback if background tabs throttle the handoff.
    const source = ctx.createMediaElementSource(player);
    const gain = ctx.createGain();
    gain.gain.value = index === 0 ? 1 : 0;
    source.connect(gain);
    return { player, source, gain };
  });
  const musicGain = ctx.createGain();
  for (const channel of channels) channel.gain.connect(musicGain);
  musicGain.connect(destination);
  musicGain.gain.value = 0;

  const level = musicBalanceLevel(balance);
  const under = musicUnderLevel(level,options.ducking !== false);
  const expectedKeepSeconds = introSeconds + voiceDuration + KEEP_MUSIC_TAIL_SECONDS;
  const curves = musicCrossfadeCurves();
  let active = 0;
  let started = false;
  let paused = true;
  let stopped = false;
  let transitioning = false;
  let needsSecondary: boolean | null = null;
  let transitionEndsAt = 0;
  let frame = 0;
  let fallback: ScheduledMusic | null = null;
  let playbackFailures = 0;

  const stopFrame = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };
  const cleanupTracks = () => {
    stopFrame();
    for (const channel of channels) {
      channel.player.pause();
      channel.player.removeAttribute("src");
      channel.player.load();
      try { channel.source.disconnect(); channel.gain.disconnect(); } catch { /* already disconnected */ }
    }
    try { musicGain.disconnect(); } catch { /* already disconnected */ }
  };

  const startCrossfade = async () => {
    if (transitioning || stopped || paused || fallback) return;
    const outgoingIndex = active;
    const incomingIndex = 1 - active;
    const outgoing = channels[outgoingIndex]!;
    const incoming = channels[incomingIndex]!;
    const plan = musicLoopPlan(outgoing.player.duration, expectedKeepSeconds);
    if (!plan || outgoing.player.currentTime < plan.crossfadeStart) return;
    transitioning = true;

    try {
      // Begin the incoming copy at an established point in the arrangement,
      // skipping both the repeating intro and the original song's fade-out.
      incoming.player.currentTime = plan.loopFrom;
      // Both decoders are kept playing silently after the first user gesture.
      // Only attempt play() if the secondary stream was blocked by the browser.
      if (incoming.player.paused) await incoming.player.play();
      if (stopped || paused || active !== outgoingIndex) {
        incoming.player.pause();
        transitioning = false;
        return;
      }
      const now = ctx.currentTime + 0.015;
      outgoing.gain.gain.cancelScheduledValues(now);
      incoming.gain.gain.cancelScheduledValues(now);
      outgoing.gain.gain.setValueAtTime(1, now);
      incoming.gain.gain.setValueAtTime(0, now);
      outgoing.gain.gain.setValueCurveAtTime(curves.outgoing, now, plan.crossfadeSeconds);
      incoming.gain.gain.setValueCurveAtTime(curves.incoming, now, plan.crossfadeSeconds);
      transitionEndsAt = now + plan.crossfadeSeconds;
    } catch {
      // If iOS refuses a secondary play, the original element's native loop
      // continues rather than stopping the recipient's music entirely.
      incoming.player.pause();
      transitioning = false;
    }
  };

  const advance = () => {
    if (stopped || paused || fallback) return;
    if (transitioning && transitionEndsAt > 0 && ctx.currentTime >= transitionEndsAt) {
      const outgoing = channels[active]!;
      const now = ctx.currentTime;
      outgoing.gain.gain.cancelScheduledValues(now);
      outgoing.gain.gain.setValueAtTime(0, now);
      // Keep the silent decoder running to preserve iOS gesture permission.
      const incomingIndex = 1 - active;
      channels[incomingIndex]!.gain.gain.cancelScheduledValues(now);
      channels[incomingIndex]!.gain.gain.setValueAtTime(1, now);
      active = incomingIndex;
      transitioning = false;
      transitionEndsAt = 0;
    }
    if (!transitioning) void startCrossfade();
  };
  const tick = () => {
    frame = 0;
    advance();
    if (!stopped && !paused && !fallback) frame = requestAnimationFrame(tick);
  };
  const ensureTicker = () => {
    if (!frame && !stopped && !paused && !fallback) frame = requestAnimationFrame(tick);
  };
  // Some phones throttle animation frames during a long listening session.
  // timeupdate offers a second opportunity to schedule and finish the overlap.
  const handleTimeUpdate = () => advance();
  for (const channel of channels) channel.player.addEventListener("timeupdate", handleTimeUpdate);

  return {
    play: async () => {
      // Narration's "playing" callback also resumes the mix. Do not call
      // play() on an already-running MP3 (or touch the silent decoder) at
      // that exact handoff; Safari can briefly glitch its audio output.
      if (stopped || fallback || (started && !paused)) return;
      paused = false;
      try {
        // Start both streams during the same audio-unlock interaction. The
        // secondary goes through a zero-gain WebAudio channel until needed.
        const foreground = channels[active]!.player;
        const secondary = channels[1 - active]!.player;
        const warmSecondary = needsSecondary ?? shouldPrepareMusicLoop(expectedKeepSeconds, foreground.duration);
        // Playing two full-length MP3s throughout a short Keep wastes a decoder
        // and can cause audio/video underruns on memory-constrained phones.
        const activePlayback = foreground.play();
        if (warmSecondary) void secondary.play().catch(() => undefined);
        await activePlayback;
        if (stopped) return;
        if (Number.isFinite(foreground.duration) && foreground.duration > 0) {
          needsSecondary = shouldPrepareMusicLoop(expectedKeepSeconds, foreground.duration);
          if (!needsSecondary) secondary.pause();
          else if (secondary.paused) void secondary.play().catch(() => undefined);
        }
        if (!started) {
          started = true;
          applyMusicEnvelope(musicGain.gain, ctx.currentTime, introSeconds, voiceDuration, level, under, level, options);
        }
        ensureTicker();
      } catch {
        if (stopped) return;
        paused = true;
        stopFrame();
        playbackFailures++;
        // Never substitute a newly synthesized, differently harmonized score
        // for the exact music selected by the creator. Retry the genuine MP3
        // from a deliberate tap; if decoding is permanently unavailable, let
        // the spoken memories play by themselves rather than shifting key.
        if (playbackFailures < 2) throw new Error("The music needs a tap to resume.");
        cleanupTracks();
        stopped = true;
      }
    },
    pause: () => {
      paused = true;
      stopFrame();
      for (const channel of channels) channel.player.pause();
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      paused = true;
      stopFrame();
      for (const channel of channels) channel.player.removeEventListener("timeupdate", handleTimeUpdate);
      cleanupTracks();
      fallback?.stop();
    },
  };
}

export function createKeepVoiceMix(audio: HTMLAudioElement, mood: string, balance: MusicBalance, voiceDuration: number, introSeconds = 3.2, initialOptions: MixOptions = {}) {
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return null;

  const ctx: AudioContext = new AudioCtx();
  const source = ctx.createMediaElementSource(audio);
  const treatment = createVoiceTreatment(ctx, initialOptions.voiceTone ?? "natural");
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
  let music = createMusicBed(ctx, musicLevel, mood, balance, voiceDuration, introSeconds, options);
  let currentMood = mood;
  let currentBalance = balance;

  return {
    context: ctx,
    play: async () => { playbackStarted = true; if (ctx.state !== "running") await ctx.resume(); await music.play?.(); },
    pause: async () => { music.pause?.(); if (ctx.state === "running") await ctx.suspend(); },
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
      // The viewer calls this on mount after constructing the mix. Rebuilding
      // an identical MP3 bed is unnecessary and can interrupt the opening
      // music (especially when Safari is still decoding it).
      if (normalizeMood(nextMood) === normalizeMood(currentMood) &&
          nextBalance === currentBalance &&
          nextOptions.fadeIn === options.fadeIn &&
          nextOptions.fadeOut === options.fadeOut &&
          nextOptions.ducking === options.ducking) return;
      currentMood = nextMood;
      currentBalance = nextBalance;
      options = { ...nextOptions };
      music.stop();
      music = createMusicBed(ctx, musicLevel, currentMood, currentBalance, voiceDuration, introSeconds, options);
      if (ctx.state === "running") void music.play?.().catch(() => undefined);
    },
    stop: async () => {
      disposed = true;
      audio.removeEventListener("playing", openVoice);
      audio.removeEventListener("pause", closeVoice);
      audio.removeEventListener("waiting", closeVoice);
      music.stop();
      try { reducer?.disconnect(); } catch { /* ignore */ }
      try { source.disconnect(); } catch { /* ignore */ }
      try { await ctx.close(); } catch { /* ignore */ }
    },
  };
}

let activeSample: { context: AudioContext; music: ScheduledMusic; timer: number } | null = null;
let activeFileSample: { audio: HTMLAudioElement; timer: number } | null = null;

export async function playMusicSample(mood: string, seconds = 9) {
  stopMusicSample();
  const choice = normalizeMood(mood);
  const path = MUSIC_FILES[choice];
  if (path) {
    const audio = new Audio(path);
    audio.preload = "auto";
    audio.loop = true;
    audio.volume = 0.65;
    try {
      await audio.play();
      const timer = window.setTimeout(() => stopMusicSample(), seconds * 1000);
      audio.addEventListener("ended", () => stopMusicSample(), { once: true });
      activeFileSample = { audio, timer };
      return;
    } catch {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      // If an MP3 hasn't been uploaded yet, preserve preview playback.
    }
  }
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) throw new Error("Audio preview isn't supported in this browser.");
  const context: AudioContext = new AudioCtx();
  const output = context.createGain();
  output.gain.value = 1;
  output.connect(context.destination);
  const music = scheduleMusic(context, output, choice, "Full", Math.max(4, seconds - 4), 1.2);
  await context.resume();
  const timer = window.setTimeout(() => stopMusicSample(), seconds * 1000);
  activeSample = { context, music, timer };
}

export function stopMusicSample() {
  if (activeFileSample) {
    window.clearTimeout(activeFileSample.timer);
    activeFileSample.audio.pause();
    activeFileSample.audio.removeAttribute("src");
    activeFileSample.audio.load();
    activeFileSample = null;
  }
  if (!activeSample) return;
  window.clearTimeout(activeSample.timer);
  activeSample.music.stop();
  void activeSample.context.close().catch(() => undefined);
  activeSample = null;
}
