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

/** iOS treats automatic Web Audio as ambient sound: the device can render
 * PCM and advance its clock silently until a real media element starts.
 * A Keep is intentional media playback, not a notification or ambient sound.
 * Acquire the playback category on the original tap, not silent preloading.
 * A lease prevents an old player closing from restoring the category under a
 * new player. Browsers without AudioSession keep their existing behavior. */
type PlaybackSession = { type: string };
let playbackSession: { session: PlaybackSession; previousType: string; owners: Set<object> } | undefined;
export function acquirePlaybackSession(owner: object, refresh = false) {
  try {
    const session = (navigator as unknown as { audioSession?: PlaybackSession }).audioSession;
    if (!session) return;
    const lease = playbackSession?.session === session
      ? playbackSession
      : { session, previousType: session.type, owners: new Set<object>() };
    // On a fresh explicit playback request, refresh a stale category left
    // by WebKit's audio service after an interruption. Do not briefly switch
    // categories under other Keep audio owners.
    if (refresh && session.type === "playback" && !lease.owners.size)
      session.type = "auto";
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
