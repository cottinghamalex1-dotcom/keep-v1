/** The immutable music catalogue is shared by the editor, recipient and MP4
 * compositor. Never substitute, transpose, stretch or crossfade different
 * musical phrases. A deliberate new track selection is the only source change.
 * Durations were measured from the bundled original MP3s. */
export const MUSIC_FILES: Readonly<Record<string, string>> = Object.freeze({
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
});
export const normalizeSoundtrack = (mood: string) => mood === "Worth Keeping" ? "Intentional" : mood;
export const soundtrackPath = (mood: string): string | undefined => {
  const name = normalizeSoundtrack(mood);
  return Object.prototype.hasOwnProperty.call(MUSIC_FILES, name) ? MUSIC_FILES[name] : undefined;
};
export const soundtrackDuration = (mood: string): number | undefined =>
  soundtrackPath(mood) ? normalizeSoundtrack(mood) === "Intentional" ? 300.042417 : 180.035917 : undefined;
export const soundtrackDurationMatches = (mood: string, measured: number) => {
  const duration = soundtrackDuration(mood);
  return duration !== undefined && Number.isFinite(measured) && Math.abs(duration - measured) <= 0.5;
};

/** Only repeat after the original recording ends. No arbitrary re-entry,
 * overlapping keys or mid-song cuts. The natural ending and intro are kept. */
export function soundtrackSourceTime(filmSeconds: number, trackSeconds: number): number {
  const time = Number.isFinite(filmSeconds) ? Math.max(0, filmSeconds) : 0;
  return Number.isFinite(trackSeconds) && trackSeconds > 0 ? time % trackSeconds : time;
}
export function soundtrackSegments(trackSeconds: number, filmSeconds: number): Array<{start:number;length:number;trim:0}> {
  if (!Number.isFinite(trackSeconds) || trackSeconds < 5 || !Number.isFinite(filmSeconds) || filmSeconds <= 0) return [];
  const clips: Array<{start:number;length:number;trim:0}> = [];
  for (let index = 0; index * trackSeconds < filmSeconds - 0.001; index++) {
    const start = index * trackSeconds;
    clips.push({start, length: Math.min(trackSeconds, filmSeconds - start), trim: 0});
  }
  return clips;
}
