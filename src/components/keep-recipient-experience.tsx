import { Fragment, useEffect, useMemo, useRef, useState, type RefObject, type ReactNode } from "react";
import { usePlaybackWatchdog } from "@/lib/keep-playback-watchdog";
import { ArrowLeft, ArrowRight, BookOpen, Headphones, Images, LayoutGrid, LoaderCircle, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { flushSync } from "react-dom";
import { KeepPlayer, type PlayerMedia } from "@/components/keep-player";
import { KeepFirstPlayReveal } from "@/components/keep-first-play-reveal";
import { KeepReturnCover } from "@/components/keep-return-cover";
import { KeepThankYou } from "@/components/keep-thank-you";
import type { KeepCoverDetails } from "@/components/keep-cover-details";
import { KeepReadLetter } from "@/components/keep-read-letter";
import { KeepRenderedFilmControls } from "@/components/keep-rendered-film-controls";
import { KeepMemoryGallery } from "@/components/keep-memory-gallery";
import { makeTimedLetter, letterAtTime, letterWordRevealAtTime, hearSignature, hearSignatureWritingSeconds, hearSignatureStartSeconds, HEAR_SIGNATURE_HOLD_SECONDS, type LetterWord } from "@/lib/keep-immersive-reading";
import type { AudioMix, CaptionCue } from "@/lib/keep-project";
import { lockOriginalAudioRate } from "@/lib/keep-audio-rate";
import { createKeepVoiceMix, settleNarrationPosition, KEEP_MUSIC_LEAD_SECONDS, type MusicBalance } from "@/lib/keep-audio";
import "./keep-farewell.css";
import "./keep-living-letter.css";
import { cinematicOpeningFrame, renderedOpeningLead, openingCoverCamera } from "@/lib/keep-cinematic-opening";
import { keepOpeningLeadSeconds } from "@/lib/keep-opening-timing";
import { enterKeepFullscreen, leaveKeepFullscreen, startKeepVideoFullscreen, leaveKeepVideoFullscreen } from "@/lib/keep-fullscreen";

export type KeepExperienceMode = "watch" | "listen" | "read";
type NarrationLeadClock = { remainingMs: number; deadlineMs: number | null };
const initialNarrationLead: NarrationLeadClock = { remainingMs: KEEP_MUSIC_LEAD_SECONDS * 1000, deadlineMs: null };
const SPEAKER_LABEL_LEAD_SECONDS = .5;

type Props = {
  name: string;
  from: string;
  year: string;
  subtitle?: string | undefined;
  /** Authored physical-card identity, shown only on the recipient landing covers. */
  coverDetails?: KeepCoverDetails | undefined;
  openingMessage?: string | undefined;
  closingLine?: string | undefined;
  media?: PlayerMedia[] | undefined;
  /** Finished Keep library cover, independent of the film opening. */
  coverPhotoUrl?: string | undefined;
  /** Index of the selected authored photo; IDs distinguish repeated URLs. */
  coverPhotoIndex?: number | undefined;
  readMedia?: PlayerMedia[] | undefined;
  audioUrl?: string | undefined;
  renderedVideoUrl?: string | undefined;
  /** Online playback is preferred for real published Keeps; old MP4s stay available. */
  preferOnline?: boolean;
  audioDuration?: number | undefined;
  messageParagraphs?: string[] | undefined;
  speakerNames?: string[] | undefined;
  /** Stable contributor IDs for paragraph grouping; names may be identical. */
  paragraphSpeakers?: string[] | undefined;
  speakerHandoffs?: number[] | undefined;
  style?: string | undefined;
  captions?: string | undefined;
  lines?: string[] | undefined;
  captionCues?: CaptionCue[] | undefined;
  musicMood?: string | undefined;
  voiceMusicBalance?: string | undefined;
  voiceVolume?: number | undefined;
  musicVolume?: number | undefined;
  captionPosition?: "top" | "middle" | "bottom" | undefined;
  captionLines?: number | undefined;
  captionSize?: number | undefined;
  audioMix?: AudioMix | undefined;
  persistVisit?: boolean;
  /** Stable identity of this published Keep, never a recipient name. */
  visitId?: string;
  creatorPreview?: boolean;
  /** The editor previews only the primary film, including on replay. */
  filmOnlyPreview?: boolean;
  /** Same-tab owner review; the recipient ending is not part of approval. */
  productionReviewPreview?: boolean;
  initialExperience?: KeepExperienceMode | undefined;
  onCreatorExit?: () => void;
  onCreatorContinue?: () => void;
  /** Only the real published viewing route supplies this milestone callback. */
  onFirstExperience?: () => void;
  onRefreshMedia?: (() => void) | undefined;
  contributorName?: string;
  contributorDetails?: ReactNode;
  recipientProtection?: ReactNode;
  recipientVault?: ReactNode;
};

const emptyCues: CaptionCue[] = [];
const demoMessage = [
  "Hanna, I wanted to make this because there are so many things that I think about you and appreciate about you that I probably don't say enough.",
  "You're my best friend. You're my sounding board. You're my encourager. You're the person who believes in me when I don't believe in myself.",
  "One of the things I notice most is the way you make people feel. You have this ability to make people feel seen and known and heard and loved. You make people feel at home.",
  "And then I got to watch you become a mom. In the smallest, most ordinary moments, I see the life we've made together and I can't believe I get to share it with you.",
  "Twenty years from now, I hope you know this: through every version of us, I'd choose this life with you again. Always.",
];

export function KeepRecipientExperience({
  name,
  from,
  year,
  subtitle,
  coverDetails,
  openingMessage,
  closingLine,
  media,
  coverPhotoUrl,
  coverPhotoIndex,
  audioUrl,
  renderedVideoUrl: savedFilmUrl,
  preferOnline = false,
  audioDuration = 150,
  messageParagraphs,
  speakerNames,
  paragraphSpeakers,
  speakerHandoffs,
  style = "Natural",
  captions = "Reel",
  lines,
  captionCues = emptyCues,
  musicMood = "Warm + Nostalgic",
  voiceMusicBalance = "Balanced",
  voiceVolume = 60,
  musicVolume = 60,
  captionPosition = "bottom",
  captionLines = 2,
  captionSize = 100,
  audioMix,
  persistVisit = true,
  visitId,
  creatorPreview = false,
  filmOnlyPreview = false,
  productionReviewPreview = false,
  initialExperience,
  onCreatorExit,
  onCreatorContinue,
  onFirstExperience,
  onRefreshMedia,
  contributorName,
  contributorDetails,
  recipientProtection,
  recipientVault,
}: Props) {
  const publicCover = !creatorPreview && !!visitId;
  const identity: KeepCoverDetails = coverDetails ?? { from, date: year, occasion: subtitle };
  const coverName = identity.recipient?.trim() || name;
  const onlineAvailable = !!audioUrl && !!media?.length;
  const [useSavedFilm,setUseSavedFilm] = useState(false);
  const renderedVideoUrl = !preferOnline || !onlineAvailable || useSavedFilm ? savedFilmUrl : undefined;
  const [playbackIssue,setPlaybackIssue] = useState("");
  const visitKey = publicCover && persistVisit ? `keep.recipient.visit.v2.${visitId}` : null;
  // Published viewers are keyed by the viewing link and mounted after resolving
  // the project on the client. Do not briefly show the first-open cover on a return.
  const [visited, setVisited] = useState(() => {
    if (!visitKey) return false;
    try { return localStorage.getItem(visitKey) === "1"; } catch { return false; }
  });
  // The saved-Keep recipient preview intentionally shares the recipient UI,
  // but must never write the real recipient's first-watch milestone.
  // A visit starts at playback start; this separate milestone waits for the film to end.
  const thankYouKey = visitKey ? `keep.recipient.thank-you.v1.${visitId}` : null;
  const completedWatch = useRef<boolean | null>(null);
  if (completedWatch.current === null) {
    try { completedWatch.current = !!thankYouKey && localStorage.getItem(thankYouKey) === "1"; }
    catch { completedWatch.current = false; }
  }
  const [firstWatchCompletion, setFirstWatchCompletion] = useState(false);
  const [stage, setStage] = useState<"reveal" | "choose" | "experience" | "ending">(
    creatorPreview && initialExperience ? "experience" : visited || contributorDetails ? "choose" : "reveal"
  );
  const reported = useRef(false);
  const reportExperience = () => {
    if (!creatorPreview && !reported.current && onFirstExperience) {
      reported.current = true;
      onFirstExperience();
    }
  };
  const markVisit = () => {
    if (creatorPreview) return;
    setVisited(true);
    if (visitKey) {
      try { localStorage.setItem(visitKey, "1"); } catch { /* private browsing */ }
    }
  };
  const autoplayAttempt = useRef(0);
  const unlockWatchAudio = useRef<(() => void) | null>(null);
  const [watchGeneration, setWatchGeneration] = useState(0);
  // Retain the letter-like introduction over the player until the opening
  // media is actually decoded; never expose the player's empty dark backdrop.
  const [introHandoff, setIntroHandoff] = useState(false);
  const [openingFrameReady, setOpeningFrameReady] = useState(false);
  const renderedFilm = useRef<HTMLVideoElement>(null);
  const renderedStartGuard = useRef<{ attempt: number; video: HTMLVideoElement; rewinding: boolean; confirm: () => boolean } | null>(null);
  // The warmed video preserves Safari's user-gesture permission, not the
  // previous playhead. A start is not accepted until the decoder is at zero.
  // Guard the first playing event too: mobile browsers can restore a stale
  // position AFTER currentTime was assigned, including after a metadata load.
  const startRenderedAtBeginning = (
    video: HTMLVideoElement, attempt: number, play: () => Promise<void>,
    onStarted: () => void, onFailed: () => void,
  ) => {
    let tries = 0;
    const active = () => attempt === autoplayAttempt.current && renderedFilm.current === video;
    const fail = () => {
      if (!active()) return;
      renderedStartGuard.current = null;
      video.pause();
      try { if (Math.abs(video.currentTime) > .001) video.currentTime = 0; } catch { /* Failed media is never played. */ }
      onFailed();
    };
    const begin = () => {
      if (!active()) return;
      const guard = { attempt, video, rewinding: true, confirm: () => false };
      renderedStartGuard.current = guard;
      const current = () => active() && renderedStartGuard.current === guard;
      const launch = () => {
        if (!current()) return;
        guard.rewinding = false;
        // Tolerate a fraction of a second naturally elapsed before the
        // playing event, but never a restored mid-film position.
        guard.confirm = () => {
          if (!current()) return false;
          if (video.seeking || !Number.isFinite(video.currentTime) || Math.abs(video.currentTime) > .5) {
            video.pause();
            if (tries++ === 0) begin(); else fail();
            return false;
          }
          renderedStartGuard.current = null;
          onStarted();
          return true;
        };
        try {
          void Promise.resolve(play()).then(() => { if (current()) guard.confirm(); })
            .catch(() => { if (current()) fail(); });
        } catch { if (current()) fail(); }
      };
      try {
        if (!video.paused || video.seeking || Math.abs(video.currentTime) > .015) video.pause();
        if (Math.abs(video.currentTime) > .001) video.currentTime = 0;
        if (!video.seeking && Number.isFinite(video.currentTime) && Math.abs(video.currentTime) <= .015) {
          launch(); // Keep the original tap's permission on the normal path.
        } else {
          void settleNarrationPosition(video, 0).then(ready => {
            if (!current()) return;
            if (ready) launch(); else fail();
          });
        }
      } catch { fail(); }
    };
    begin();
  };
  const canSampleRenderedOpening = (seconds: number) => {
    const pending = renderedStartGuard.current;
    return !pending || (!pending.rewinding && Number.isFinite(seconds) && seconds <= 1);
  };
  const [renderedStarting, setRenderedStarting] = useState(false);
  const [openingSeconds, setOpeningSeconds] = useState(0);
  const [renderedDuration, setRenderedDuration] = useState(Number.NaN);
  const [openingReplayed, setOpeningReplayed] = useState(false);
  const [openingSeeking, setOpeningSeeking] = useState(false);
  // Use the selected library cover only, not an unrelated demo or reordered photo.
  const cinematicCover = !creatorPreview && !!coverPhotoUrl && !!(renderedVideoUrl || audioUrl);
  const openingLead = renderedVideoUrl
    ? renderedOpeningLead(openingMessage, audioDuration, renderedDuration)
    : keepOpeningLeadSeconds(openingMessage, true);
  const openingFrame = cinematicOpeningFrame(openingSeconds, openingLead, openingMessage);
  const renderedCinematic = cinematicCover && !!renderedVideoUrl;
  const syncRenderedOpening = (seconds: number, seeking = false) => {
    if (!renderedCinematic || stage !== "experience") return;
    if (seeking || seconds < openingSeconds - .05) setOpeningReplayed(true);
    if (seeking) {
      // A browser may display the previous decoded frame while seeking.
      // Do not dissolve onto that stale frame when the seek crosses the intro.
      setOpeningSeeking(pending => pending || !openingFrame.finished || seconds < openingLead);
    }
    // Let even a paused seek restore the overlay before the next paint.
    // Outside the opening we hold its clock at the completed frame.
    setOpeningSeconds(Math.min(openingLead, Math.max(0, seconds)));
  };

  const [experience, setExperience] = useState<KeepExperienceMode>(initialExperience ?? "watch");
  const [listening, setListening] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [listenProgress, setListenProgress] = useState(0);
  const [listenComplete, setListenComplete] = useState(false);
  const [listenOutroComplete, setListenOutroComplete] = useState(false);
  const listenSignature = hearSignature(from);
  const listenWritingSeconds = hearSignatureWritingSeconds(listenSignature);
  const [listenIssue, setListenIssue] = useState("");
  const listenStalled = usePlaybackWatchdog(preferOnline && stage === "experience" && experience === "listen" && listening && !listenComplete && !!audioUrl, listenProgress);
  const [listenDuration, setListenDuration] = useState(audioDuration);
  const audio = useRef<HTMLAudioElement>(null);
  const timer = useRef<number | null>(null);
  const listenMix = useRef<ReturnType<typeof createKeepVoiceMix>>(null);
  const listenIntroTimer = useRef<number | null>(null);
  const listenHasStarted = useRef(false);
  const listenIntroRemaining = useRef(KEEP_MUSIC_LEAD_SECONDS * 1000);
  const [listenLeadClock, setListenLeadClock] = useState<NarrationLeadClock>(initialNarrationLead);
  const listenIntroStartedAt = useRef(0);
  const listenAttempt = useRef(0);
  const cancelPendingListen = () => {
    listenAttempt.current++;
    if(listenIntroTimer.current!==null){
      window.clearTimeout(listenIntroTimer.current);
      listenIntroTimer.current=null;
      listenIntroRemaining.current=Math.max(0,listenIntroRemaining.current-(performance.now()-listenIntroStartedAt.current));
      setListenLeadClock({remainingMs:listenIntroRemaining.current,deadlineMs:null});
    }
  };
  // Use only words that belong to this Keep. Older published Keeps can carry
  // captions without the original script; never substitute the unrelated demo.
  const paragraphs = useMemo(() => messageParagraphs?.some(text => text.trim())
    ? messageParagraphs.filter(text => text.trim())
    : captionCues.some(cue => cue.text?.trim())
      ? captionCues.map(cue => cue.text.trim()).filter(Boolean)
      : lines?.some(text => text.trim())
        ? lines.filter(text => text.trim())
        : audioUrl ? [] : demoMessage, [messageParagraphs, captionCues, lines, audioUrl]);
  const listeningSpeakers = useMemo(() => {
    const assignments = paragraphSpeakers?.length ? paragraphSpeakers : speakerNames;
    return assignments && messageParagraphs?.length
      ? messageParagraphs.flatMap((p,i) => p.trim() ? [assignments[i] ?? ""] : [])
      : undefined;
  }, [paragraphSpeakers, speakerNames, messageParagraphs]);
  const listeningNames = useMemo(() => {
    if (speakerNames?.length && messageParagraphs?.length) {
      return messageParagraphs.flatMap((p,i) => p.trim() ? [speakerNames[i] ?? ""] : []);
    }
    // A solo Keep uses its existing sender name. Never guess individual
    // contributors when collaborative speaker metadata is missing.
    return paragraphSpeakers !== undefined || speakerNames !== undefined ? [] : [from.trim()];
  }, [speakerNames, paragraphSpeakers, messageParagraphs, from]);
  const listenSeconds = Math.max(1, listenDuration || audioDuration);
  const listenLetter = useMemo(() => stage === "experience" && experience === "listen"
    ? makeTimedLetter(captionCues, paragraphs, listenSeconds, listeningSpeakers, speakerHandoffs, listeningNames)
    : [], [stage, experience, captionCues, paragraphs, listenSeconds, listeningSpeakers, speakerHandoffs, listeningNames]);
  const listenSignatureStart = useMemo(() => hearSignatureStartSeconds(listenLetter, listenSeconds, messageParagraphs),
    [listenLetter, listenSeconds, messageParagraphs]);
  const listenReturnDelay = Math.max(0, listenWritingSeconds + HEAR_SIGNATURE_HOLD_SECONDS - (listenSeconds - listenSignatureStart));
  // The UI follows the pen, not the audio file's trailing silence. Keep at
  // least a small valid fade window in the original soundtrack envelope.
  const listenTailSeconds = Math.max(1, listenReturnDelay);

  // Warm the real opening photo/video while the recipient reads their personal
  // introduction. Slow mobile downloads never require a black intermediary.
  const renderedVisible = stage === "reveal" || (publicCover && stage === "choose") || (stage === "experience" && experience === "watch");
  useEffect(() => {
    const video = renderedFilm.current;
    if (!video || !renderedVisible) return;
    const unlock = lockOriginalAudioRate(video);
    return () => { unlock(); video.pause(); };
  }, [renderedVideoUrl, renderedVisible]);
  // A rendered Keep already contains the music lead. Follow its real playhead
  // so slow connections, pauses, and buffering never race the dedication.
  useEffect(() => {
    if (!renderedCinematic || stage !== "experience" || experience !== "watch" || openingFrame.finished) return;
    let raf = 0;
    const frame = () => {
      const video = renderedFilm.current;
      if (video && canSampleRenderedOpening(video.currentTime)) setOpeningSeconds(Math.min(openingLead, video.currentTime));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [renderedCinematic, renderedVideoUrl, stage, experience, openingFrame.finished, openingLead]);
  useEffect(() => {
    if (cinematicCover && introHandoff && openingFrame.finished) setIntroHandoff(false);
  }, [cinematicCover, introHandoff, openingFrame.finished]);
  const openingMoment = media?.[0];
  useEffect(() => {
    if (stage !== "reveal" || renderedVideoUrl || !openingMoment?.url) return;
    if (openingMoment.kind === "image") {
      const image = new Image();
      image.decoding = "async";
      image.src = openingMoment.url;
      if (typeof image.decode === "function") void image.decode().catch(() => undefined);
      return;
    }
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;
    video.src = openingMoment.url;
    video.load();
    return () => {
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [stage, renderedVideoUrl, openingMoment?.url, openingMoment?.kind]);

  // An NFC launch is not necessarily a browser playback gesture. Try audible
  // playback only for a real, first-time recipient of a finished film; if the
  // browser disallows it, the personal cover stays ready for one intentional tap.
  useEffect(() => {
    const video = renderedFilm.current;
    if (!visitKey || visited || stage !== "reveal" || !video) return;
    const attempt = ++autoplayAttempt.current;
    let cancelled = false;
    video.muted = false;
    startRenderedAtBeginning(video, attempt, () => video.play(), () => {
      if (cancelled || attempt !== autoplayAttempt.current) return;
      markVisit();
      setOpeningSeconds(0);
      setOpeningReplayed(false);
      setOpeningSeeking(false);
      setIntroHandoff(cinematicCover);
      setExperience("watch");
      setStage("experience");
      reportExperience();
    }, () => { /* Keep the one-tap cover if playback is restricted. */ });
    return () => {
      cancelled = true;
      if (renderedStartGuard.current?.attempt === attempt) {
        renderedStartGuard.current = null;
        video.pause();
      }
    };
  }, [visitKey, visited, stage, renderedVideoUrl]);

  useEffect(() => () => {
    ++autoplayAttempt.current;
    renderedStartGuard.current = null;
    if (timer.current) window.clearInterval(timer.current);
  }, []);
  useEffect(()=>{
    if(stage!=="experience"||experience!=="listen")return;
    const onHide=()=>{
      if(!document.hidden)return;
      if (timer.current !== null) window.clearInterval(timer.current);
      timer.current = null;
      cancelPendingListen();
      audio.current?.pause();
      void listenMix.current?.pause();
      setListening(false);
    };
    document.addEventListener("visibilitychange",onHide);
    return ()=>document.removeEventListener("visibilitychange",onHide);
  },[stage,experience]);
  useEffect(() => {
    if (stage !== "experience" || experience !== "listen" || !listenComplete) return;
    // The return action follows one second after the finished pen, even if
    // the original recording ended partway through the signature. Music has
    // its own fade deadline and never needs to restart at this handoff.
    const reveal = window.setTimeout(() => setListenOutroComplete(true), listenReturnDelay * 1000);
    const tail = window.setTimeout(() => { void listenMix.current?.pause(); }, listenTailSeconds * 1000);
    return () => { window.clearTimeout(reveal); window.clearTimeout(tail); };
  }, [stage, experience, listenComplete, listenReturnDelay, listenTailSeconds]);

  useEffect(() => {
    if (stage !== "experience" || experience !== "listen" || !audioUrl || !audio.current) return;
    const balance = (["Soft", "Balanced", "Full"].includes(voiceMusicBalance) ? voiceMusicBalance : "Balanced") as MusicBalance;
    const controller = createKeepVoiceMix(audio.current, musicMood, balance, audioDuration, KEEP_MUSIC_LEAD_SECONDS, audioMix, false, () => { cancelPendingListen(); setListening(false); setListenIssue("Audio was interrupted. Press play to resume your Keep."); }, true, listenTailSeconds);
    listenMix.current = controller;
    controller?.setLevels(voiceVolume, musicVolume);
    listenHasStarted.current = false;
    return () => {
      cancelPendingListen();
      void controller?.stop();
      listenMix.current = null;
      listenHasStarted.current = false;
      listenIntroRemaining.current = KEEP_MUSIC_LEAD_SECONDS * 1000;
      setListenLeadClock(initialNarrationLead);
    };
  }, [stage, experience, audioUrl]);
  useEffect(() => {
    listenMix.current?.setNarrationDuration(listenSeconds, KEEP_MUSIC_LEAD_SECONDS, listenTailSeconds);
  }, [stage, experience, listenSeconds, listenTailSeconds]);
  useEffect(()=>{
    listenMix.current?.setLevels(voiceVolume,musicVolume);
  },[stage,experience,voiceVolume,musicVolume]);
  useEffect(()=>{
    listenMix.current?.setTrackMutes(!!audioMix?.voiceMuted,!!audioMix?.musicMuted);
    listenMix.current?.setVoiceTone(audioMix?.voiceTone??"natural");
  },[stage,experience,audioMix?.voiceMuted,audioMix?.musicMuted,audioMix?.voiceTone]);
  useEffect(()=>{
    if(stage==="experience"&&experience==="listen")
      listenMix.current?.restartMusic(musicMood,
        (["Soft","Balanced","Full"].includes(voiceMusicBalance)?voiceMusicBalance:"Balanced") as MusicBalance,audioMix);
  },[stage,experience,musicMood,voiceMusicBalance,audioMix?.fadeIn,audioMix?.fadeOut,audioMix?.ducking]);

  const enter = () => {
    setFirstWatchCompletion(false);
    setPlaybackIssue("");
    // Keep the finished video mounted behind the personal cover. Starting it
    // directly in this tap (not an effect or after a network request) preserves
    // the browser's permission to play with sound and enter fullscreen.
    const rendered = renderedFilm.current;
    const attempt = ++autoplayAttempt.current;
    markVisit();
    const showExperience = () => {
      setOpeningFrameReady(false);
      setOpeningSeconds(0);
      setOpeningReplayed(false);
      setOpeningSeeking(false);
      setIntroHandoff(cinematicCover || !rendered);
      setExperience("watch");
      setListening(false);
      setListenProgress(0);
      setListenComplete(false);
      setRenderedStarting(!!rendered);
      setStage("experience");
    };
    if (rendered) {
      // Reveal the edge-to-edge player before requesting the native fullscreen
      // video, without losing the original tap's transient user activation.
      flushSync(showExperience);
      if (publicCover) {
        // Physical card, repeat visit, Watch Again, and saved-film fallback
        // all use this same verified start. A pending NFC autoplay is invalidated.
        startRenderedAtBeginning(rendered, attempt, () => {
          if (cinematicCover) {
            rendered.muted = false;
            const result = rendered.play();
            enterKeepFullscreen();
            return result;
          }
          return startKeepVideoFullscreen(rendered);
        }, () => { setRenderedStarting(false); reportExperience(); }, () => {
          setRenderedStarting(false);
          setIntroHandoff(false);
          setOpeningSeconds(0);
          setStage("choose");
          setPlaybackIssue("Your Keep couldn’t start from the beginning. Please try again.");
          leaveKeepVideoFullscreen(rendered);
        });
      } else if (cinematicCover) {
        // Native iPhone video fullscreen would hide the photo/title overlay.
        // Start sound directly in the tap, then use DOM fullscreen if supported.
        rendered.muted = false;
        if (rendered.currentTime > 0) rendered.currentTime = 0;
        void rendered.play().catch(() => {
          if (attempt !== autoplayAttempt.current) return;
          setRenderedStarting(false);
          setIntroHandoff(false);
          setStage(publicCover || contributorDetails ? "choose" : "reveal");
          leaveKeepFullscreen();
        });
        enterKeepFullscreen();
      } else {
        void startKeepVideoFullscreen(rendered).catch(() => setRenderedStarting(false));
      }
    } else {
      // The published cover already has a silent, prepared player. If it is
      // not mounted yet, flush the mount while Safari still trusts this tap.
      const unlock = unlockWatchAudio.current;
      unlock?.();
      flushSync(showExperience);
      if (!unlock) unlockWatchAudio.current?.();
      if (!productionReviewPreview) enterKeepFullscreen();
    }
  };

  const replayCompletedFilm = () => {
    // The ending unmounts the player. Warm a fresh instance synchronously,
    // then reuse the same gesture-aware start path without showing the menu.
    flushSync(() => setStage("choose"));
    enter();
  };

  const watchSavedFilm = () => {
    // Mount the existing MP4 synchronously so play retains this tap's permission.
    if (!publicCover) {setUseSavedFilm(true);setPlaybackIssue("");setStage("reveal");return;}
    flushSync(()=>setUseSavedFilm(true));
    enter();
  };

  const choose = (next: KeepExperienceMode) => {
    if (next === "watch") {
      setGalleryOpen(false);
      // The returning recipient's cover is already the invitation. Play from
      // the beginning in the same gesture, rather than asking for a second tap.
      if (publicCover || (contributorDetails && onlineAvailable)) { if(preferOnline && onlineAvailable) flushSync(()=>setUseSavedFilm(false)); enter(); return; }
      if(preferOnline && onlineAvailable)setUseSavedFilm(false);
      // Preserve the editor/contributor preview's existing cover flow.
      setIntroHandoff(false);
      setOpeningFrameReady(false);
      setStage("reveal");
      return;
    }
    setGalleryOpen(false);
    setListenIssue("");
    markVisit();
    setExperience(next);
    setListening(false);
    setListenProgress(0);
    setListenComplete(false);
    setListenOutroComplete(false);
    setStage("experience");
    // Only Read reveals the authored words immediately; Listen & Read starts on Play.
    if (next === "read" && paragraphs.length) reportExperience();
  };

  const openOtherWays = () => {
    ++autoplayAttempt.current;
    renderedStartGuard.current = null;
    renderedFilm.current?.pause();
    markVisit();
    setRenderedStarting(false);
    setStage("choose");
  };

  const openGallery = () => {
    markVisit();
    setGalleryOpen(true);
    if (publicCover) reportExperience();
  };

  const backToChoose = () => {
    ++autoplayAttempt.current;
    renderedStartGuard.current = null;
    // A returning cover warms a fresh player rather than retaining an old clock.
    setWatchGeneration(value => value + 1);
    if (renderedFilm.current) {
      leaveKeepVideoFullscreen(renderedFilm.current);
      renderedFilm.current.pause();
      if (publicCover) {
        try { renderedFilm.current.currentTime = 0; } catch { /* Re-check at the next start. */ }
      }
    } else leaveKeepFullscreen();
    setRenderedStarting(false);
    setIntroHandoff(false);
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    cancelPendingListen();
    if (audio.current) audio.current.pause();
    void listenMix.current?.pause();
    setListening(false);
    if (creatorPreview && onCreatorExit) {
      onCreatorExit();
      return;
    }
    setUseSavedFilm(false);
    setStage("choose");
  };

  const onlinePlaybackFailed = () => {
    backToChoose();
    setPlaybackIssue("Your Keep couldn’t load fully. Check your connection and try again, or choose another way to experience it.");
  };

  useEffect(() => {
    if (!listenStalled) return;
    cancelPendingListen();
    audio.current?.pause();
    void listenMix.current?.pause();
    setListening(false);
    setListenIssue("Your narration is taking longer to load. Check your connection and press play to resume, or return to the other experiences.");
  }, [listenStalled]);

  const finishFilm = () => {
    if (stage !== "experience" || experience !== "watch") return;
    ++autoplayAttempt.current;
    renderedStartGuard.current = null;
    if (publicCover && !completedWatch.current) {
      completedWatch.current = true;
      setFirstWatchCompletion(true);
      if (thankYouKey) {
        try { localStorage.setItem(thankYouKey, "1"); } catch { /* private browsing */ }
      }
    }
    if (renderedFilm.current) leaveKeepVideoFullscreen(renderedFilm.current);
    setRenderedStarting(false);
    setIntroHandoff(false);
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    cancelPendingListen();
    void listenMix.current?.pause();
    setListening(false);
    // Editor-only previews return to the same workspace after the film's
    // closing sequence. Real recipients and recipient-style previews still
    // get their normal completion experience.
    const returnToEditor = onCreatorExit ?? onCreatorContinue;
    if (creatorPreview && filmOnlyPreview && returnToEditor) {
      if (!renderedFilm.current) leaveKeepFullscreen();
      returnToEditor();
      return;
    }
    setStage("ending");
  };

  const toggleListen = () => {
    setListenIssue("");
    if (timer.current) { window.clearInterval(timer.current); timer.current = null; }
    if (audioUrl && audio.current) {
      const element=audio.current;
      if(listening){
        cancelPendingListen();
        element.pause();
        void listenMix.current?.pause();
        setListening(false);
        return;
      }
      const wasFinished=Number.isFinite(element.duration)&&element.currentTime>=element.duration-.1;
      if(wasFinished){
        void listenMix.current?.pause().catch(()=>undefined);
        element.currentTime=0;
        setListenProgress(0);
        setListenComplete(false);
        setListenOutroComplete(false);
        listenHasStarted.current=false;
        listenIntroRemaining.current=KEEP_MUSIC_LEAD_SECONDS*1000;
        setListenLeadClock(initialNarrationLead);
        listenMix.current?.seekNarration(0);
      }
      const attempt=++listenAttempt.current;
      setListening(true);
      const controller=listenMix.current;
      // Browsers without Web Audio still get the spoken message rather than a
      // dead Play button. On supported devices the full soundtrack plays first.
      if(!controller){
        listenHasStarted.current=true;
        setListenLeadClock({remainingMs:0,deadlineMs:null});
        void element.play().catch(()=>{if(attempt===listenAttempt.current){setListening(false);setListenIssue("Press play to try again, or return to the other experiences.");}});
        return;
      }
      void controller.play().then(()=>{
        if(attempt!==listenAttempt.current)return;
        const beginVoice=()=>{
          if(attempt!==listenAttempt.current)return;
          listenIntroTimer.current=null;
          listenIntroRemaining.current=0;
          setListenLeadClock({remainingMs:0,deadlineMs:null});
          listenHasStarted.current=true;
          void element.play().catch(()=>{
            if(attempt!==listenAttempt.current)return;
            void controller.pause();
            setListening(false);
            setListenIssue("Press play to try again, or return to the other experiences.");
          });
        };
        if(!listenHasStarted.current&&element.currentTime<0.05){
          listenIntroStartedAt.current=performance.now();
          setListenLeadClock({remainingMs:listenIntroRemaining.current,deadlineMs:listenIntroStartedAt.current+listenIntroRemaining.current});
          listenIntroTimer.current=window.setTimeout(beginVoice,listenIntroRemaining.current);
        }else beginVoice();
      }).catch(()=>{
        if(attempt===listenAttempt.current){setListening(false);setListenIssue("Press play to try again, or return to the other experiences.");}
      });
      return;
    }
    if (listening) {
      if (timer.current) window.clearInterval(timer.current);
      timer.current = null;
      setListening(false);
      return;
    }
    setListening(true);
    setListenLeadClock({remainingMs:0,deadlineMs:null});
    if (paragraphs.length) reportExperience();
    const startTime = performance.now();
    const startProgress = listenProgress;
    timer.current = window.setInterval(() => {
      const next = Math.min(100, startProgress + (performance.now() - startTime) / Math.max(1, audioDuration) / 10);
      setListenProgress(next);
      if (next >= 100) {
        if (timer.current !== null) window.clearInterval(timer.current);
        timer.current = null;
        setListening(false);
        setListenComplete(true);
      }
    }, 16);
  };

  if (stage === "reveal" || (publicCover && stage === "choose") || (stage === "experience" && experience === "watch")) {
    const watching = stage === "experience";
    const warmBrowserPlayer = publicCover && !!audioUrl && !renderedVideoUrl && !galleryOpen && !watching;
    // The rendered intro is a function of the playhead, not a one-time flag.
    // Keep its decoded photo mounted so a backward seek cannot reveal the
    // older, baked-in opening card while another photo decodes.
    const cinematicActive = watching && cinematicCover && (renderedCinematic ? !openingFrame.finished || openingSeeking : introHandoff);
    const retainedOpening = watching && renderedCinematic;
    const cinematicState = cinematicActive || retainedOpening ? { seconds: openingSeconds, lead: openingLead, message: openingMessage, replay: openingReplayed } : undefined;
    const selectedIndex = coverPhotoIndex ?? media?.findIndex(item => item.kind === "image" && item.url === coverPhotoUrl) ?? -1;
    // Browser films hold the same authored starting camera on both surfaces.
    // Only legacy, already-rendered films need the baked-in opening movement.
    const coverCamera = openingCoverCamera(media ?? [], selectedIndex, renderedCinematic && cinematicState ? openingSeconds : 0, openingLead, audioDuration);
    // Cover and rendered film share the same responsive portrait rectangle.
    // Phones crop the outer viewport edges consistently throughout playback;
    // wider screens preserve the full authored portrait.
    const matchRenderedFrame = renderedCinematic;
    return <><main className="app-shell relative" style={matchRenderedFrame && stage !== "choose" ? { maxWidth: "max(540px, 56.25dvh)" } : undefined}>
      {renderedVideoUrl && <div key="rendered-film"
        className={`fixed inset-0 z-[60] flex items-center justify-center overflow-hidden bg-black text-[#F7EEE6] ${watching ? "" : "invisible pointer-events-none"}`}
        aria-hidden={!watching} inert={!watching}>
        {/* Cinematic films must keep seeking and fullscreen within the page:
            a native video-only player cannot show the authored cover overlay. */}
        <video ref={renderedFilm} key={renderedVideoUrl} src={renderedVideoUrl} controls={watching && !renderedCinematic} controlsList="nofullscreen" playsInline={cinematicCover} preload={stage === "choose" ? "metadata" : "auto"}
          disablePictureInPicture={renderedCinematic} disableRemotePlayback={renderedCinematic}
          onLoadedMetadata={event => {
            const video = event.currentTarget;
            setRenderedDuration(video.duration);
            const guard = renderedStartGuard.current;
            if (guard?.video === video && !guard.rewinding && video.currentTime > .5) { guard.confirm(); return; }
            if (renderedCinematic && watching && canSampleRenderedOpening(video.currentTime)) setOpeningSeconds(video.currentTime);
          }}
          onTimeUpdate={event => { if (canSampleRenderedOpening(event.currentTarget.currentTime)) syncRenderedOpening(event.currentTarget.currentTime); }}
          onSeeking={event => {
            const video = event.currentTarget;
            const guard = renderedStartGuard.current;
            if (guard?.video === video && !guard.rewinding && video.currentTime > .5) { guard.confirm(); return; }
            if (canSampleRenderedOpening(video.currentTime)) syncRenderedOpening(video.currentTime, true);
          }}
          onSeeked={event => { if (canSampleRenderedOpening(event.currentTarget.currentTime)) syncRenderedOpening(event.currentTarget.currentTime); setOpeningSeeking(false); }}
          onPlaying={event => {
            const guard = renderedStartGuard.current;
            if (guard?.video === event.currentTarget) {
              if (!guard.confirm()) return;
            }
            setRenderedStarting(false);
            if (watching) reportExperience();
          }}
          onError={() => { ++autoplayAttempt.current; renderedStartGuard.current = null; setRenderedStarting(false); if (preferOnline && useSavedFilm) { onlinePlaybackFailed(); } else if (cinematicActive) { setIntroHandoff(false); setStage(publicCover || contributorDetails ? "choose" : "reveal"); leaveKeepFullscreen(); } }} onEnded={finishFilm}
          className={`bg-black object-contain ${renderedCinematic ? "keep-rendered-portrait-frame" : "h-full w-full"} ${publicCover && renderedStarting && !renderedCinematic ? "opacity-0 pointer-events-none" : ""}`} aria-label="Finished Keep film with seeking controls" />
        {watching && !renderedCinematic && <button type="button" onClick={backToChoose} aria-label="Back to experiences"
          className="absolute left-4 top-[max(16px,env(safe-area-inset-top))] flex size-11 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-md focus-visible:outline-2 focus-visible:outline-white">
          <ArrowLeft className="size-5" />
        </button>}
        {watching && renderedStarting && !cinematicActive && <div role="status" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/80">
          <LoaderCircle className="size-7 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <span className="text-xs">Opening your Keep…</span>
        </div>}
      </div>}
      {(watching || warmBrowserPlayer) && !renderedVideoUrl && <div key={`recipient-film-${watchGeneration}`} inert={!watching} aria-hidden={!watching} className={watching ? undefined : "absolute inset-0 invisible pointer-events-none"}><KeepPlayer
        startRequested={watching} unlockAudioRef={unlockWatchAudio}
        name={name.toUpperCase()} from={from} year={year} subtitle={subtitle} openingMessage={openingMessage} closingLine={closingLine}
        recipient onExit={backToChoose} onFinish={finishFilm}
        style={style} captions={captions} media={media} audioUrl={audioUrl}
        audioDuration={audioDuration} lines={lines} captionCues={captionCues}
        musicMood={musicMood} voiceMusicBalance={voiceMusicBalance}
        voiceVolume={voiceVolume} musicVolume={musicVolume}
        captionPosition={captionPosition} captionLines={captionLines} captionSize={captionSize}
        audioMix={audioMix}
        externalCinematicOpening={cinematicCover}
        onOpeningProgress={cinematicActive ? setOpeningSeconds : undefined}
        onOpeningBlocked={cinematicActive ? () => setIntroHandoff(false) : undefined}
        onPlaybackError={watching && preferOnline ? onlinePlaybackFailed : undefined}
        onOpeningFrameReady={() => { setOpeningFrameReady(true); }}
        onPlaybackStarted={reportExperience} /></div>}
      {publicCover && stage === "choose" && <KeepReturnCover name={coverName} details={identity}
        onWatch={() => choose("watch")} onListen={() => choose("listen")} onRead={() => choose("read")}
        onGallery={media?.length ? openGallery : undefined}
        allowThankYou={publicCover}
        recipientVault={recipientVault}
        onSavedFilm={preferOnline && onlineAvailable && savedFilmUrl ? watchSavedFilm : undefined}
        playbackIssue={playbackIssue}
        onRefreshMedia={playbackIssue ? onRefreshMedia : undefined}
        galleryPhotoUrl={coverPhotoUrl ?? media?.find(moment => moment.kind === "image")?.url} />}
      {(stage === "reveal" || (watching && introHandoff) || retainedOpening) && <div key="recipient-intro"
        aria-hidden={watching && !cinematicActive} inert={watching && !cinematicActive}
        onTransitionEnd={event => {
          if (!cinematicCover && watching && openingFrameReady && event.target === event.currentTarget) setIntroHandoff(false);
        }}
        style={cinematicState ? { opacity: openingSeeking && retainedOpening ? 1 : openingFrame.coverOpacity, pointerEvents: "none", visibility: retainedOpening && !cinematicActive ? "hidden" : "visible" } : undefined}
        className={`absolute inset-0 z-[70] ${cinematicState ? "" : "transition-opacity duration-[850ms] ease-in-out motion-reduce:duration-0"} ${watching && openingFrameReady && !cinematicActive ? "pointer-events-none opacity-0" : "opacity-100"}`}>
        <KeepFirstPlayReveal
          name={publicCover ? coverName : name} details={publicCover ? identity : undefined} coverPhotoUrl={creatorPreview ? undefined : coverPhotoUrl} onOpen={enter} opening={watching}
          cinematic={cinematicState}
          visualStyle={style}
          camera={coverCamera}
          matchRenderedFrame={matchRenderedFrame}
          onCreatorExit={creatorPreview && !productionReviewPreview ? onCreatorExit : undefined}
          onOtherWays={publicCover ? openOtherWays : undefined}
        />
      </div>}
      {retainedOpening && <KeepRenderedFilmControls videoRef={renderedFilm} opening={cinematicActive} onSeek={seconds => syncRenderedOpening(seconds, true)} onExit={backToChoose} />}
    </main>{galleryOpen && !!media?.length && <KeepMemoryGallery media={media} musicMood={musicMood} onClose={() => setGalleryOpen(false)} />}</>;
  }

  if (stage === "experience" && experience === "listen") {
    return <KeepListenAndRead
      name={name} signature={listenSignature} writingSeconds={listenWritingSeconds} signatureStart={listenSignatureStart} outroComplete={listenOutroComplete}
      letter={listenLetter} audioUrl={audioUrl} seconds={listenSeconds}
      audioRef={audio} listening={listening} progress={listenProgress} complete={listenComplete} leadClock={listenLeadClock}
      onToggle={toggleListen}
      onProgress={setListenProgress} onDuration={setListenDuration}
      onSeek={(seconds, pct) => {
        // Scrubbing is an explicit pause and seek of both original tracks.
        cancelPendingListen();
        audio.current?.pause();
        void listenMix.current?.pause();
        setListening(false);
        if (timer.current !== null) window.clearInterval(timer.current);
        timer.current = null;
        setListenComplete(false);
        setListenOutroComplete(false);
        if (audio.current) audio.current.currentTime = seconds;
        listenHasStarted.current = seconds >= 0.05;
        listenIntroRemaining.current = seconds < 0.05 ? KEEP_MUSIC_LEAD_SECONDS * 1000 : 0;
        setListenLeadClock({remainingMs:listenIntroRemaining.current,deadlineMs:null});
        listenMix.current?.seekNarration(seconds);
        setListenProgress(pct);
      }}
      onListening={setListening} onBack={backToChoose} issue={listenIssue}
      onAudioError={() => { if (preferOnline) onlinePlaybackFailed(); else { setListening(false); setListenIssue("Your narration couldn’t load. Return to the other experiences and try again."); } }}
      onComplete={() => { setListening(false); setListenProgress(100); setListenComplete(true); }}
      onBuffering={()=>{if(listening)void listenMix.current?.pause();}}
      onBufferEnded={()=>{reportExperience();if(listening)void listenMix.current?.play().catch(()=>{audio.current?.pause();setListening(false);setListenIssue("Press play to try again, or return to the other experiences.");});}}
    />;
  }

  if (stage === "experience" && experience === "read") {
    const hasScript = messageParagraphs?.some(text => text.trim());
    // Keep speaker labels aligned with the non-blank script passages.
    // Caption-only legacy Keeps do not have reliable contributor assignments.
    const captionOnly = !hasScript && captionCues.some(cue => cue.text?.trim());
    const readSpeakers = hasScript && speakerNames ? listeningNames : captionOnly ? undefined : speakerNames;
    return <KeepReadLetter name={name} from={from} year={year} paragraphs={paragraphs}
      speakerNames={readSpeakers} speakerIds={hasScript ? listeningSpeakers : undefined}
      musicMood={musicMood} creatorPreview={creatorPreview}
      onBack={backToChoose} onFinish={backToChoose} />;
  }

  if (stage === "ending" && productionReviewPreview) {
    return <section className="flex min-h-[65dvh] flex-col items-center justify-center gap-5 px-7 py-20 text-center" aria-label="Film preview complete">
      <h2 className="font-display text-4xl">You’ve finished your preview.</h2>
      <p className="max-w-[30ch] text-sm leading-6">Your Keep hasn’t been sent to production. Return to review when you’re ready.</p>
      <Button variant="keep" size="touch" onClick={onCreatorContinue ?? onCreatorExit}>Back to production review</Button>
    </section>;
  }
  if (stage === "ending") {
    return <main className="app-shell bg-[#171311]">
      <section className="keep-completion-reveal relative flex min-h-dvh flex-col overflow-hidden bg-[#F7F5F2] text-[#25201D]">
        <header className="mx-auto flex w-full max-w-[640px] items-center justify-center px-7 pt-[max(40px,env(safe-area-inset-top))]">
          <span className="keep-wordmark !text-[32px]">Keep</span>
        </header>
        <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col items-center justify-center px-7 py-14 text-center">
          <h1 className="max-w-[530px] font-display text-[clamp(43px,10.5vw,67px)] leading-[1.12] tracking-[-.055em]">
            Some things are<br /><span className="italic font-normal">worth keeping.</span>
          </h1>
          <p className="mt-10 font-display text-[17px] italic text-[#8D7763]">{from ? `With love, ${from}` : "With love"}{year ? ` · ${year}` : ""}</p>
        </div>
        <footer className="mx-auto w-full max-w-[540px] space-y-3 px-7 pb-[max(46px,env(safe-area-inset-bottom))]">
          {publicCover ? <>
            <KeepThankYou firstWatch={firstWatchCompletion} variant="completion" />
            {recipientVault}
            <button type="button" className="keep-completion-replay keep-completion-replay--secondary" onClick={backToChoose}>
              <span className="keep-completion-replay__mark" aria-hidden="true"><LayoutGrid size={18} strokeWidth={1.5} /></span>
              <span className="keep-completion-replay__label">Experience it in a new way</span>
              <ArrowRight className="keep-completion-replay__arrow" size={18} strokeWidth={1.5} aria-hidden="true" />
            </button>
            <button type="button" className="keep-completion-replay keep-completion-replay--tertiary" onClick={replayCompletedFilm}>
              <span className="keep-completion-replay__mark" aria-hidden="true"><RotateCcw size={18} strokeWidth={1.5} /></span>
              <span className="keep-completion-replay__label">Watch it again</span>
              <ArrowRight className="keep-completion-replay__arrow" size={18} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </> : contributorDetails ? <>
            <button type="button" className="keep-completion-replay" onClick={backToChoose}><span className="keep-completion-replay__mark"><LayoutGrid size={18}/></span><span className="keep-completion-replay__label">More ways to experience it</span><ArrowRight size={18}/></button>
            <button type="button" className="keep-completion-replay keep-completion-replay--tertiary" onClick={()=>choose("watch")}><span className="keep-completion-replay__mark"><RotateCcw size={18}/></span><span className="keep-completion-replay__label">Watch it again</span><ArrowRight size={18}/></button>
          </> : <button type="button" className="keep-completion-replay" onClick={() => {setUseSavedFilm(false);setStage(filmOnlyPreview ? "experience" : "choose");}}>
            <span className="keep-completion-replay__mark" aria-hidden="true"><RotateCcw size={18} strokeWidth={1.5} /></span>
            <span className="keep-completion-replay__label">Experience it again</span>
            <ArrowRight className="keep-completion-replay__arrow" size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>}
          {creatorPreview && <Button variant="quiet" size="touch" className="w-full justify-between border border-[#DED4CA]" onClick={onCreatorExit ?? onCreatorContinue}>Back to editor <ArrowRight className="size-4" /></Button>}
          {!creatorPreview&&!contributorDetails&&recipientProtection}
        </footer>
      </section>
    </main>;
  }

  if (stage === "choose" && contributorDetails) {
    return <><main className="mx-auto min-h-dvh max-w-xl bg-[#F7F5F2] px-5 pb-12 pt-[max(24px,env(safe-area-inset-top))] text-[#30271F] sm:px-6">
      <header className="flex items-center justify-between border-b border-[#D8D0C7] pb-4"><span className="keep-wordmark">Keep</span><span className="text-xs text-[#786553]">Private contributor experience</span></header>
      <section className="relative isolate mt-5 flex min-h-[270px] flex-col justify-end overflow-hidden rounded-[24px] bg-[#24211e] p-6 text-[#faf7f1] sm:min-h-[330px]">
        {coverPhotoUrl&&<img src={coverPhotoUrl} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover"/>}
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-b from-black/20 via-black/35 to-black/90"/>
        <p className="text-[10px] font-medium uppercase tracking-[.23em] text-[#F4EDE2]">Our finished Keep</p>
        <h1 className="mt-2 break-words font-display text-[clamp(36px,9vw,52px)] leading-[1.05]">A Keep for {name}.</h1>
        <p className="mt-3 text-sm leading-6 text-[#F4EDE2]">Thank you{contributorName?`, ${contributorName}`:""}, for helping make this gift so meaningful.</p>
        <button type="button" className="mt-5 flex min-h-14 w-full items-center justify-between gap-3 rounded-xl bg-[#faf7f1] px-5 text-left text-sm font-medium text-[#171513]" onClick={()=>choose("watch")}><span className="flex items-center gap-3"><Play size={17} fill="currentColor"/> Watch our Keep</span><ArrowRight size={17}/></button>
      </section>
      {playbackIssue&&<p role="alert" className="mt-4 text-sm text-muted-foreground">{playbackIssue}</p>}
      {playbackIssue&&onRefreshMedia&&<button className="mt-3 min-h-11 text-sm underline" onClick={onRefreshMedia}>Reload your Keep</button>}
      <h2 className="mb-3 mt-7 font-display text-[27px]">More ways to experience it.</h2>
      <div className="space-y-2">
        <Button variant="quiet" className="keep-editorial-surface h-auto w-full justify-between p-4 text-left" onClick={()=>choose("listen")}><span className="flex items-center gap-3"><Headphones size={20}/><span><strong className="block font-normal">Hear our Keep</strong><small className="mt-1 block font-normal text-muted-foreground">Listen to our voices and follow the words</small></span></span><ArrowRight size={18}/></Button>
        <Button variant="quiet" className="keep-editorial-surface h-auto w-full justify-between p-4 text-left" onClick={()=>choose("read")}><span className="flex items-center gap-3"><BookOpen size={20}/><span><strong className="block font-normal">Read our Keep</strong><small className="mt-1 block font-normal text-muted-foreground">Read the full message</small></span></span><ArrowRight size={18}/></Button>
        {!!media?.length&&<Button variant="quiet" className="keep-editorial-surface h-auto w-full justify-between p-4 text-left" onClick={openGallery}><span className="flex items-center gap-3"><Images size={20}/><span><strong className="block font-normal">See our memories</strong><small className="mt-1 block font-normal text-muted-foreground">Revisit the photos &amp; videos</small></span></span><ArrowRight size={18}/></Button>}
      </div>
      {contributorDetails}
      <p className="mt-7 text-center font-display text-lg italic text-muted-foreground">Some things are worth keeping.</p>
    </main>{galleryOpen&&!!media?.length&&<KeepMemoryGallery media={media} musicMood={musicMood} onClose={()=>setGalleryOpen(false)}/>}</>;
  }

  if (stage === "choose") {
    return <><main className="app-shell"><div className="flex keep-min-screen flex-col px-7 pb-[max(38px,env(safe-area-inset-bottom))] pt-[max(38px,env(safe-area-inset-top))]">
      <span className="keep-wordmark">Keep</span><div className="flex flex-1 flex-col justify-center py-12">
        <p className="eyebrow">{visited && !creatorPreview ? "WELCOME BACK" : "A KEEP FOR"}</p><h1 className="keep-editorial-title mt-5">{name}</h1><p className="mt-4 text-sm text-muted-foreground">from {from} · {year}</p>
        <p className="mt-10 max-w-sm font-display text-[32px] leading-[1.12] tracking-tight">{visited && !creatorPreview ? "How would you like to experience it?" : "How would you like to experience it?"}</p>
        {playbackIssue && <p role="alert" className="mt-5 text-sm text-muted-foreground">{playbackIssue}</p>}
        {playbackIssue && onRefreshMedia && <button type="button" className="mt-3 min-h-11 text-sm underline" onClick={onRefreshMedia}>Reload your Keep</button>}
        <div className="mt-8 space-y-3">
          <Button variant="quiet" className="keep-editorial-surface h-auto w-full justify-between p-5 text-left" onClick={() => choose("watch")}><span className="flex items-center gap-4"><Images className="size-5" /><span><strong className="block font-normal">Watch, Listen &amp; Read</strong><small className="mt-1 block font-normal text-muted-foreground">Voice, photos, videos, music &amp; captions</small></span></span><ArrowRight /></Button>
          <Button variant="quiet" className="keep-editorial-surface h-auto w-full justify-between p-5 text-left" onClick={() => choose("listen")}><span className="flex items-center gap-4"><Headphones className="size-5" /><span><strong className="block font-normal">Listen &amp; Read</strong><small className="mt-1 block font-normal text-muted-foreground">Listen to their voice while reading every word</small></span></span><ArrowRight /></Button>
          <Button variant="quiet" className="keep-editorial-surface h-auto w-full justify-between p-5 text-left" onClick={() => choose("read")}><span className="flex items-center gap-4"><BookOpen className="size-5" /><span><strong className="block font-normal">Read</strong><small className="mt-1 block font-normal text-muted-foreground">Just the written message, no media</small></span></span><ArrowRight /></Button>
        </div>
        {preferOnline && onlineAvailable && savedFilmUrl && <button type="button" className="mt-3 min-h-11 text-center text-xs text-muted-foreground underline" onClick={watchSavedFilm}>Watch previously saved film</button>}
        {!!media?.length && <button type="button" className="mx-auto mt-6 block text-center text-[13px] text-[#7B6754] underline decoration-[#A58F78] underline-offset-4 hover:text-[#33291F]" onClick={openGallery}>Want to see the photos &amp; videos?</button>}
        {!creatorPreview&&recipientProtection}
      </div>
    </div></main>{galleryOpen && !!media?.length && <KeepMemoryGallery media={media} musicMood={musicMood} onClose={() => setGalleryOpen(false)} />}</>;
  }

  return null;
}

type ListenReadProps = {
  name: string; signature: string; writingSeconds: number; signatureStart: number; outroComplete: boolean;
  letter: LetterWord[][];
  audioUrl?: string | undefined; seconds: number;
  audioRef: RefObject<HTMLAudioElement | null>;
  listening: boolean; progress: number; complete: boolean; leadClock: NarrationLeadClock;
  onToggle: () => void; onProgress: (value: number) => void; onDuration: (value: number) => void;
  onListening: (value: boolean) => void; onBack: () => void; onComplete: () => void;
  onSeek: (seconds: number, percent: number) => void;
  onBuffering: () => void; onBufferEnded: () => void; issue: string; onAudioError: () => void;
};

function KeepListenAndRead({ name, signature, writingSeconds, signatureStart, outroComplete, letter, audioUrl, seconds, audioRef,
  listening, progress, complete, leadClock, onToggle, onProgress, onDuration, onListening, onBack, onBuffering, onBufferEnded, onSeek, onComplete, issue, onAudioError }: ListenReadProps) {
  // Reuse settled word elements. The visible word changes only its reveal,
  // not its layout, so earlier lines remain still as the next word appears.
  const settledWords = useMemo(() => letter.map(passage => passage.map((word, index) =>
    <Fragment key={index}>{index > 0 ? " " : ""}<span className="keep-living-letter__word">
      <span className="keep-living-letter__ink">{word.text}</span>
    </span></Fragment>
  )), [letter]);
  const [started, setStarted] = useState(false);
  // Preload the bundled handwriting so it cannot swap fonts mid-signature.
  useEffect(() => { void document.fonts?.load('400 42px "Keep Signature"').catch(() => undefined); }, []);
  const scroll = useRef<HTMLDivElement>(null);
  const pen = useRef<HTMLSpanElement>(null);
  const signatureAnchor = useRef<HTMLDivElement>(null);
  const scrollGoal = useRef<number | null>(null);
  const scrollFrame = useRef<number | null>(null);
  const pauseControl = useRef<HTMLButtonElement>(null);
  const resumeControl = useRef<HTMLButtonElement>(null);
  const wasPlaying = useRef(false);
  const elapsed = Math.min(seconds, progress * seconds / 100);
  const signatureVisible = complete || (elapsed + .000001 >= signatureStart && elapsed > 0);
  const [outroElapsed, setOutroElapsed] = useState(0);
  const writingRemaining = Math.max(0, writingSeconds - (seconds - signatureStart));
  // The handwriting uses the narration clock during its trailing silence.
  // Continue on a local clock after the actual voice finishes; a seek or
  // paused narration cannot advance the ink. Stop sampling once fully drawn.
  useEffect(() => {
    if (!complete) { setOutroElapsed(0); return; }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const next = Math.min(writingRemaining, Math.max(0, (now - start) / 1000));
      setOutroElapsed(next);
      if (next < writingRemaining) frame = window.requestAnimationFrame(tick);
    };
    if (writingRemaining > 0) frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [complete, writingRemaining]);
  const signatureElapsed = outroComplete ? writingSeconds :
    Math.max(0, elapsed - signatureStart) + (complete ? outroElapsed : 0);
  // A long silent tail may outlast both the handwriting and the one-second
  // hold. Reveal the action on the voice clock rather than waiting for ended.
  const returnVisible = outroComplete || (signatureVisible &&
    elapsed + .000001 >= signatureStart + writingSeconds + HEAR_SIGNATURE_HOLD_SECONDS);
  const introduction = !started && !listening && !complete && progress === 0;
  const immersive = listening && !complete;
  const [, redrawLead] = useState(0);
  const firstWord = letter[0]?.[0];
  // Before narration starts, the music lead is a negative extension of the
  // voice clock. A single wake-up just before the first word is enough;
  // normal caption updates continue to follow the real media playhead.
  const leadRemainingMs = leadClock.deadlineMs === null ? leadClock.remainingMs
    : Math.max(0, leadClock.deadlineMs - performance.now());
  const letterTime = !complete && audioUrl && elapsed === 0 && leadRemainingMs > 0
    ? -leadRemainingMs / 1000 : elapsed;
  const visible = letterAtTime(letter, letterTime, complete);
  const wordCount = visible.reduce((sum, passage) => sum + passage.length, 0);
  const nextWord = letter[visible.length]?.[0];
  const previousWord = letter[visible.length - 1]?.at(-1);
  const desiredLabelTime = (nextWord?.start ?? seconds) - SPEAKER_LABEL_LEAD_SECONDS;
  // Use available silence between voices; never introduce the next speaker
  // while the previous person's words are still being revealed.
  const labelTime = visible.length === 0 ? desiredLabelTime : Math.min(nextWord?.start ?? seconds,
    Math.max(previousWord?.end ?? 0, desiredLabelTime));
  const upcomingSpeaker = !complete && !!nextWord?.speakerName && letterTime >= labelTime - .001;

  useEffect(() => {
    if (!immersive || leadClock.deadlineMs === null || !firstWord?.speakerName ||
        firstWord.start >= SPEAKER_LABEL_LEAD_SECONDS) return;
    const delay = leadClock.deadlineMs - performance.now() +
      (firstWord.start - SPEAKER_LABEL_LEAD_SECONDS) * 1000;
    if (delay <= 0) return;
    const wake = window.setTimeout(() => redrawLead(tick => tick + 1), Math.ceil(delay));
    return () => window.clearTimeout(wake);
  }, [immersive, leadClock.deadlineMs, firstWord]);
  const stamp = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, "0")}`;

  useEffect(() => {
    if (listening || progress > 0) setStarted(true);
  }, [listening, progress]);

  // Sample on paint frames and derive the reveal from the actual voice clock.
  // Nothing runs ahead during the music lead, buffering, a pause, or a seek.
  useEffect(() => {
    if (!immersive || !audioUrl) return;
    let frame = 0;
    let lastTime = -1;
    const sample = () => {
      const el = audioRef.current;
      if (el && !el.paused && !el.ended && el.currentTime !== lastTime) {
        lastTime = el.currentTime;
        const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : seconds;
        onProgress(Math.min(100, el.currentTime / duration * 100));
      }
      frame = window.requestAnimationFrame(sample);
    };
    frame = window.requestAnimationFrame(sample);
    return () => window.cancelAnimationFrame(frame);
  }, [immersive, audioUrl, audioRef, seconds, onProgress]);

  // Follow the writing point using one continuous, retargetable glide.
  // A new line changes the destination, rather than restarting native smooth
  // scroll on every word. Pauses preserve position; a paused seek snaps to it.
  useEffect(() => () => {
    if (scrollFrame.current !== null) window.cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = null;
  }, []);
  useEffect(() => {
    const viewport = scroll.current;
    const cursor = signatureVisible ? signatureAnchor.current : pen.current;
    const stop = () => {
      if (scrollFrame.current !== null) window.cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = null;
    };
    if (!viewport || introduction || !cursor) {
      stop();
      if (viewport && !cursor) viewport.scrollTop = 0;
      scrollGoal.current = null;
      return;
    }
    const top = viewport.getBoundingClientRect().top;
    const rawGoal = viewport.scrollTop + cursor.getBoundingClientRect().bottom - top - viewport.clientHeight * (signatureVisible && (immersive || complete) ? .80 : .62);
    const goal = Math.max(0, Math.min(rawGoal, viewport.scrollHeight - viewport.clientHeight));
    const changed = scrollGoal.current === null || Math.abs(goal - scrollGoal.current) >= 12;
    if (changed) scrollGoal.current = goal;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || (!immersive && !complete)) {
      stop();
      if (changed || reduced) viewport.scrollTop = goal;
      return;
    }
    if (scrollFrame.current !== null || Math.abs((scrollGoal.current ?? goal) - viewport.scrollTop) < 1) return;
    let lastFrame = performance.now();
    const glide = (now: number) => {
      if (scroll.current !== viewport || scrollGoal.current === null) {
        scrollFrame.current = null;
        return;
      }
      const target = scrollGoal.current;
      const distance = target - viewport.scrollTop;
      if (Math.abs(distance) <= 1) {
        viewport.scrollTop = target;
        scrollFrame.current = null;
        return;
      }
      const dt = Math.max(1, Math.min(64, now - lastFrame));
      lastFrame = now;
      const step = Math.min(Math.abs(distance), Math.max(1, Math.abs(distance) * (1 - Math.exp(-dt / 115))));
      viewport.scrollTop += Math.sign(distance) * step;
      scrollFrame.current = window.requestAnimationFrame(glide);
    };
    scrollFrame.current = window.requestAnimationFrame(glide);
  }, [wordCount, upcomingSpeaker, introduction, immersive, complete, signatureVisible]);

  useEffect(() => {
    if (immersive && !returnVisible) pauseControl.current?.focus({ preventScroll: true });
    else if (wasPlaying.current && !complete && !returnVisible) resumeControl.current?.focus({ preventScroll: true });
    wasPlaying.current = immersive && !returnVisible;
  }, [immersive, complete, returnVisible]);

  return <main className="app-shell">
    <section className={`keep-living-letter ${introduction ? "keep-living-letter--intro" : ""} ${immersive ? "keep-living-letter--playing" : ""}`}
      aria-label={`Listen and read the Keep for ${name}`}>
      <header className="keep-living-letter__header">
        {!immersive && !complete && !returnVisible
          ? <button type="button" onClick={onBack} aria-label="Back to experiences" className="keep-living-letter__back"><ArrowLeft className="size-5" /></button>
          : <span className="size-11" aria-hidden="true" />}
        <span className="keep-wordmark !text-[29px]">Keep</span>
        <span className="size-11" aria-hidden="true" />
      </header>
      {audioUrl && <audio key={audioUrl} ref={audioRef} src={audioUrl} crossOrigin="anonymous" preload="auto"
        onLoadedMetadata={e => {const d=e.currentTarget.duration;if(Number.isFinite(d)&&d>0)onDuration(d);}}
        onPlay={() => onListening(true)}
        onWaiting={onBuffering}
        onStalled={event=>{if(event.currentTarget.readyState<3)onBuffering();}}
        onPlaying={onBufferEnded}
        onPause={() => onListening(false)}
        onEnded={onComplete}
        onError={() => { onBuffering(); onListening(false); onAudioError(); }}
        onTimeUpdate={e => {const el=e.currentTarget;const d=Number.isFinite(el.duration)&&el.duration>0?el.duration:seconds;onProgress(Math.min(100,el.currentTime/d*100));}}
      />}
      {issue && !immersive && <p role="alert" className="mx-auto max-w-sm px-7 pt-4 text-center text-sm leading-6 text-[#F7F5F2]">{issue}</p>}
      {!introduction && <div ref={scroll} className="keep-living-letter__scroll">
        <article className="keep-living-letter__paper" aria-label="Written message">
          {!visible.length && !upcomingSpeaker && immersive && letter.length > 0 && <span ref={pen} className="keep-living-letter__pen" aria-hidden="true" />}
          {letter.slice(0, visible.length + Number(upcomingSpeaker)).map((group, i) => {
            const passage = visible[i] ?? [];
            const speakerName = group[0]?.speakerName;
            const current = !upcomingSpeaker && i === visible.length - 1;
            const labelOnly = passage.length === 0;
            const last = passage[passage.length - 1];
            const lastIndex = passage.length - 1;
            const reveal = complete || !last ? 1 : letterWordRevealAtTime(last, elapsed);
            const words = settledWords[i]?.slice(0, current ? lastIndex : passage.length) ?? [];
            if (current && last) words.push(
              <Fragment key={lastIndex}>{lastIndex > 0 ? " " : ""}
                <span className="keep-living-letter__word">
                  <span className="keep-living-letter__ink"
                    style={reveal < 1 ? { clipPath: `inset(0 ${(1 - reveal) * 100}% 0 0)` } : undefined}>{last.text}</span>
                  <span ref={pen} className={immersive ? "keep-living-letter__pen" : "keep-living-letter__anchor"}
                    style={{ left: `${reveal * 100}%` }} aria-hidden="true" />
                </span>
              </Fragment>
            );
            return <Fragment key={i}>
              {speakerName && <div className="keep-living-letter__speaker">{speakerName}{labelOnly && <span ref={pen} className="keep-living-letter__anchor" aria-hidden="true" />}</div>}
              {!labelOnly && <p className="keep-living-letter__paragraph">{words}</p>}
            </Fragment>;
          })}
          {signatureVisible && <div ref={signatureAnchor} className="keep-living-letter__closing">
            <div className="keep-living-letter__signature">
              <KeepHandwrittenSignature signature={signature} seconds={writingSeconds} elapsed={signatureElapsed} />
            </div>
            {/* Reserve the button's space while writing so the sign-off never jumps. */}
            <footer className="keep-living-letter__return-slot">
              {returnVisible && <button type="button" onClick={onBack} className="keep-living-letter__return-button">
                <ArrowLeft className="size-4" /> Back to experiences
              </button>}
            </footer>
          </div>}
        </article>
      </div>}

      {returnVisible ? null : immersive ? <button ref={pauseControl} type="button" className="keep-living-letter__tap"
        onClick={onToggle} aria-label="Pause narration" onKeyDown={e => { if (e.key === "Escape") onToggle(); }} />
        : complete ? null
        : <footer className="keep-living-letter__controls">
          <button ref={resumeControl} type="button" onClick={onToggle} aria-label={introduction ? "Play narration" : "Resume narration"}
            className="keep-living-letter__play">
            <Play className="ml-1 size-6" fill="currentColor" />
          </button>
          {!introduction && <div className="keep-living-letter__progress">
            <span>{stamp(elapsed)}</span>
            <input type="range" min="0" max="100" step=".2" value={progress} aria-label="Narration position" onChange={e=>{const pct=Number(e.target.value);onSeek(pct/100*seconds,pct);}} />
            <span>{stamp(seconds)}</span>
          </div>}
        </footer>}
    </section>
  </main>;
}

/** Reveal connected handwriting a word at a time with continuous ink motion,
 * reserving the full layout before drawing. No typewriter cursor or reflow. */
function KeepHandwrittenSignature({ signature, seconds, elapsed }: { signature: string; seconds: number; elapsed: number }) {
  const lines = ["With love,", signature].filter(Boolean);
  const total = lines.reduce((sum, line) => sum + Array.from(line).length + 1, 0) - 1;
  let offset = 0;
  return <>{lines.map((line, i) => <div key={i} className="keep-living-letter__signature-line">
    {line.split(/\s+/u).map((word, j) => {
      const count = Array.from(word).length;
      const delay = offset / total * seconds;
      const duration = count / total * seconds;
      offset += count + 1;
      const fraction = Math.max(0, Math.min(1, (elapsed - delay) / Math.max(.001, duration)));
      // Allura's lowercase d extends .31em to the right of its advance.
      // Give the pen extra room while drawing and remove the mask entirely
      // on settled words, including overhanging strokes and descenders.
      return <Fragment key={j}>{j > 0 ? " " : ""}<span
        className="keep-living-letter__signature-ink"
        style={{ visibility: fraction === 0 ? "hidden" : undefined,
          clipPath: fraction >= 1 - .00001 ? "none" : `inset(-.8em calc(${(1 - fraction) * 100}% - ${fraction * .6}em) -.65em -.6em)` }}>{word}</span></Fragment>;
    })}
  </div>)}</>;
}
