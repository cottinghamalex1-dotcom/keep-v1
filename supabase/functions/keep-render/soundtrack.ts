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

/** Immutable original file fingerprints (also enforced in CI and browser fetches). */
export const SOUNDTRACK_SHA256: Readonly<Record<string, string>> = Object.freeze({
  "acoustic.mp3":"d31235ea334b522b3d35abbb8d26aba41cb0834aa9ba758cd515da480973ddd7",
  "cinematic.mp3":"bf8a7558b52989c5a8f8a8eb97c6ccea8dc044e69282e682d4b46c1a17eef54a",
  "hopeful.mp3":"365ace5ed5e4bf4b34e4ab3d142aa32ae40256f77c02cee840e63eb49e88c75f",
  "intentional.mp3":"e65e0fcbdafa40867fb1bb1734b0f8396af43f893e85377e800f3577ef5613bb",
  "joyful.mp3":"7f47694c8166f6e6c609a2537cda5b48bc07596ec29857f0c6e053d99efa2e4d",
  "piano.mp3":"42d1b338a088f8efec4ff3f179291063c9aa8629bc01642ad108052b08f9250d",
  "playful.mp3":"844d4894d2e4d8f6388e163ecd7ab3cac3caf4bbb213119cd58f7164877ddd4a",
  "reflective.mp3":"4a56068dbd5fbdac651b1fd55474aa876071e617eadc23362b81cbd540ecc9e0",
  "romantic.mp3":"224cb89d1b114e4f9fc70a699526a8ae14a79ba04916d7ec6eecc3d620866031",
  "warm-nostalgic.mp3":"d2faf548b9599e70ee77aca264062ac24be3088597f7c676a00ce0762bdf51f0",
});
export function soundtrackIntegrity(mood: string): string | undefined {
  const path = soundtrackPath(mood);
  const hex = path && SOUNDTRACK_SHA256[path.split("/").at(-1)!];
  if (!hex) return undefined;
  return "sha256-" + btoa(String.fromCharCode(...hex.match(/../g)!.map(byte => parseInt(byte, 16))));
}
