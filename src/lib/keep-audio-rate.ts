/** iOS/desktop media transport always uses the original recording rate.
 * Captions, voice effects and scrubbing may adjust time or gain, not pitch. */
export function lockOriginalAudioRate(audio: HTMLMediaElement): () => void {
  const media = audio as HTMLMediaElement & { webkitPreservesPitch?: boolean };
  const enforce = () => {
    if (media.defaultPlaybackRate !== 1) media.defaultPlaybackRate = 1;
    if (media.playbackRate !== 1) media.playbackRate = 1;
    if ("preservesPitch" in media && media.preservesPitch !== true) media.preservesPitch = true;
    if ("webkitPreservesPitch" in media && media.webkitPreservesPitch !== true) media.webkitPreservesPitch = true;
  };
  enforce();
  audio.addEventListener("ratechange", enforce);
  audio.addEventListener("loadedmetadata", enforce);
  return () => {
    audio.removeEventListener("ratechange", enforce);
    audio.removeEventListener("loadedmetadata", enforce);
  };
}

/** A preview sample, a film or optional reading music may have the audible
 * soundtrack at any one time. Transfer focus before playing, not after an
 * asynchronous play() promise resolves. */
let active: {owner: object; pause: () => void} | undefined;
export function claimSoundtrackFocus(owner: object, pause: () => void) {
  if (active?.owner === owner) return;
  const previous = active;
  active = {owner, pause};
  previous?.pause();
}
export function releaseSoundtrackFocus(owner: object) {
  if (active?.owner === owner) active = undefined;
}
