import { KeepVoiceRedoDialog } from "@/components/keep-voice-redo-dialog";
import { createRedo, downloadRedo, redoStatus, verifyRedoParts } from "@/lib/keep-voice-redo";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { KEEP_TIERS, KEEP_CATALOG_VERSION, selectedKeepOrder, keepMoney, isKeepTier, type KeepTier } from "@/lib/keep-pricing";
import { activeTier, keepTierIssue } from "@/lib/keep-tier-limits";
import { tierCommerce, validCheckoutId, type PaidCheckout, type TierPurchase } from "@/lib/keep-tier-commerce";
import { formatKeepTime } from "@/lib/keep-length";
import { useKeepAutosave } from "@/hooks/use-keep-autosave";
import { KeepNotificationSettingsPanel } from "@/components/keep-notification-settings";
import { KeepCreativeHelp } from "@/components/keep-creative-help";
import { alternateHelpQuestion, beautifulKeepSettings, creativeHelpStage } from "@/lib/keep-creative-help";
import { VISUAL_STYLE_CHOICES } from "../../supabase/functions/keep-render/composition";
import { KeepOwnerCollaboration } from "@/components/keep-owner-collaboration";
import { KeepRecipientChoice } from "@/components/keep-recipient-choice";
import { KeepRemoteScriptApproval, finishedCollaborationParagraphs } from "@/components/keep-remote-script-approval";
import { KeepTranscriptOrder } from "@/components/keep-transcript-order";
import { deleteTranscriptParagraph, transcriptOrderLocked, transcriptParts } from "@/lib/keep-transcript-order";
import { KeepCreativeCollaboration } from "@/components/keep-creative-collaboration";
import { KeepCollaborativeVoices } from "@/components/keep-collaborative-voices";
import { KeepOccasionChoices, KeepHeartAndFeelings, chosenKeepOccasion } from "@/components/keep-occasion-and-feelings";
import { KeepFilmCaption } from "@/components/keep-film-caption";
import { KeepAppMenu } from "@/components/keep-app-menu";
import { KeepOpeningScreen } from "@/components/keep-opening-screen";
import { KeepLoadingScreen } from "@/components/keep-loading-screen";
import { getKeepEntryIntent, keepResumePath, keepSignInPath } from "@/lib/keep-entry-intent";
import { verifiedPurchaseStart, clearPurchaseStart } from "@/lib/keep-purchase-start";
import { recordPaidCreationStart } from "@/lib/keep-creation-start-metric";
import type { KeepRestoreProgress } from "@/lib/keep-cloud";
import { ViewingLink } from "@/components/keep-publish-panel";
import { publishKeep, markPendingPublication, pendingPublicationFingerprint, publicationFingerprint, clearPendingPublication } from "@/lib/keep-publish";
import { KeepCaptionRecovery } from "@/components/keep-caption-recovery";
import { captionRecoveryStatus, isCaptionRecoveryScreen } from "@/lib/keep-caption-recovery";
import { leaveKeepFullscreen } from "@/lib/keep-fullscreen";
import { KeepCaptionEditor } from "@/components/keep-caption-editor";
import { KeepMusicEditor } from "@/components/keep-music-editor";
import { KeepVoiceEditor } from "@/components/keep-voice-editor";
import { KeepRemoteInviteManager } from "@/components/keep-remote-invite-manager";
import { remoteOwnerDownload, listRemoteInvites, listRemoteMedia, type RemoteMediaItem } from "@/lib/keep-remote";
import { KeepPhotosEditor } from "@/components/keep-photos-editor";
import { KeepPhotoTransitionPreview, type PhotoTransition } from "@/components/keep-photo-transition-preview";
import { KeepContributorMoments, importedContributorMomentIds } from "@/components/keep-contributor-moments";
import { KeepFramingReview } from "@/components/keep-framing-review";
import { updateMomentFraming, updateMomentTrim } from "@/lib/keep-framing";
import { clampCaptionRange, removeEditableMoment, removeFramedMoment, shouldPreserveExistingVoice } from "@/lib/keep-editor-safety";
import { KeepMomentsUploader } from "@/components/keep-moments-uploader";
import { KeepPhoneTip } from "@/components/keep-phone-tip";
import { KeepStudioResize, DEFAULT_PREVIEW_SIZE, constrainPreviewSize } from "@/components/keep-studio-resize";
import { KeepTeleprompter } from "@/components/keep-teleprompter";
import { KeepVoiceTransition } from "@/components/keep-voice-transition";
import type { VoiceSaveProgress } from "@/lib/keep-voice-progress";
import { editWindowActive, editWindowTime, ownerEditStatus } from "@/lib/keep-recipient-edit";
import { keepCheckoutPath } from "@/lib/keep-checkout";
import { KeepEditorQualityDialog } from "@/components/keep-editor-quality-dialog";
import { checkEditorQuality, repairEditorQuality, type QualityIssue } from "@/lib/keep-editor-quality";
import { repairRequest, runKeepRepair, type RepairCategory, type RepairOutcome } from "@/lib/keep-ai-repair";
import { KeepFinishingDialog } from "@/components/keep-finishing-dialog";
import { KeepStyleEditor } from "@/components/keep-style-editor";
import { KeepSelfieBackup } from "@/components/keep-selfie-backup";
import { hasSavedVoice, nextAfterMessage, nextAfterMedia, nextAfterVoice, resumeKeepRecordingFlow, usesRemoteRecording } from "@/lib/keep-recording-flow";
import { composeSelfieStory, withoutSelfieScenes } from "@/lib/keep-selfie-story";
import { KeepFinishingChoices } from "@/components/keep-finishing-choices";
import { photoTimingBounds, resizePhotoTiming } from "@/lib/keep-photo-timing";
import { KeepAskAIModal, KeepWordChanges } from "@/components/keep-ask-ai-modal";
import { KeepInterviewIntro } from "@/components/keep-interview-intro";
import { KeepInterviewSummary } from "@/components/keep-interview-summary";
import { KeepRecordedAnswerPlayer } from "@/components/keep-recorded-answer-player";
import { useInterviewViewport } from "@/hooks/use-interview-viewport";
import { assignStoryMoments, prepareKeepStory, recommendedStyle, personalStoryMoments, missingReviewedMoments, contributorStoryLayout, preserveUnusedContributorMoments, stagePreparedMedia, insertStagedMedia } from "@/lib/keep-story-layout";
import { filmTotal, sceneDuration, sceneElapsed, sceneIndexAt, sceneSeekTime } from "@/lib/keep-film-timing";
import { captionAtTime, captionTimingIsBroken, groupTimedWords, needsFinalCaptionAlignment, normalizeSavedCaptionLength, recoverCaptionTiming } from "@/lib/keep-caption-timing";
import { activeKeepSession, loadEditableKeep, loadResumeDraft, KeepDraftConflictError, saveCloudDraft, removeCloudDraft, retryMissingCloudMedia, loadSavedVoiceForCaptionSync } from "@/lib/keep-cloud";
import { CinematicMedia } from "@/components/cinematic-media";
import { KEEP_QA_ORIGIN } from "@/lib/keep-qa-origin";
import { createFileRoute, Link } from "@tanstack/react-router";
import { flushSync } from "react-dom";
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type CSSProperties } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, CircleHelp, Download, Ellipsis, GripVertical, Images, LockKeyhole, MessageCircle, Mic, Music2, Loader2, Pause, Play, Plus, Radio, RotateCcw, Settings2, Sparkles, Square, Trash2, Undo2, Redo2, VolumeX, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { KeepPlayer, memoryImages, memoryLabels } from "@/components/keep-player";
import { KeepRecipientExperience } from "@/components/keep-recipient-experience";
import { KeepOpeningPersonalization } from "@/components/keep-opening-personalization";
import { engravingLayout } from "@/lib/keep-card-engraving";
import { KeepFinalTouchGuide } from "@/components/keep-final-touch-guide";
import { KeepFinalTouchNavigation } from "@/components/keep-final-touch-navigation";
import { KeepErrorBoundary } from "@/components/keep-error-boundary";
import { KeepLengthGuide } from "@/components/keep-length-guide";
import { KeepWritingStep } from "@/components/keep-writing-step";
import { relationshipGroups, chosenKeepRecipientRelationship } from "@/lib/keep-recipient-categories";
import { checkKeepVideo, KEEP_VIDEO_MAX_SOURCE_BYTES, KEEP_VIDEO_MAX_SECONDS, KEEP_VIDEO_LIMIT_MESSAGE, remainingKeepVideos, needsKeepVideoTrim, isKeepVideoFile, readKeepVideoDuration } from "@/lib/keep-video-upload";
import { keepOptimizedPhotoId, keepPhotoSavings, optimizeKeepPhoto, shouldOptimizeKeepPhoto } from "@/lib/keep-photo-optimization";
import { countKeepWords, estimateKeepSeconds, KEEP_TARGET_LENGTH, KEEP_PHOTO_PACE, keepMomentGuide } from "@/lib/keep-length";
import { useRecorder, type RecordingResult } from "@/hooks/use-recorder";
import { joinKeepVoiceParts, speakerHandoffsFromParts } from "@/lib/keep-collaborative-audio";
import { enhanceIndividualVoice, individualVoiceDuration, normalizeIndividualVoice, previewIndividualVoice, replaceVoiceParts, voiceSpansFromParts, type IndividualVoiceSettings } from "@/lib/keep-individual-voice";
import { deleteBlobs, getBlob, putBlob, listStoredVoiceRecordings, storePendingMoments, loadPendingMoments, finishPendingMoments, type PendingMomentBatch } from "@/lib/keep-media-store";
import { createKeepVoiceMix, settleNarrationPosition, KEEP_MUSIC_LEAD_SECONDS, KEEP_MUSIC_TAIL_SECONDS, playMusicSample, stopMusicSample, type MusicBalance } from "@/lib/keep-audio";
import { fetchDraft, fetchNextQuestion, fetchRevision, fetchSummaryRefinement, keepAiAvailable, transcribeAudio, transcribeTimedAudio, type CaptionSyncCheckpoint } from "@/lib/keep-ai";
import { fmt, hydrateDraftMedia, loadDraft, clearDraft, newId, newProject, resumeKeepCreationStage, projectBlobIds, projectObjectUrls, sampleMemories, saveDraft, preferLocalKeepDraft, hasDivergedLocalDraft, stageLabels, defaultAudioMix, type AudioMix, type CaptionCue, type InterviewAnswer, type KeepProject, type KeepVoicePart, type MediaItem, type VoiceTone } from "@/lib/keep-project";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Keep — Say what matters. Keep it forever." },
    { name: "description", content: "Create a personal memory-film from your words, your voice, and the moments worth keeping." },
    { property: "og:title", content: "Keep — Say what matters. Keep it forever." },
    { property: "og:description", content: "Create a personal memory-film from your words, your voice, and the moments worth keeping." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: KeepRoute,
});

type Screen = "tier" | "home" | "you" | "detail" | "recipient" | "occasion" | "voices" | "intent" | "collaboration" | "path" | "interview" | "summary" | "messageGenerating" | "write" | "message" | "recordPrep" | "record" | "groupRecord" | "remoteInvite" | "recorded" | "memories" | "framing" | "storyStyle" | "generating" | "editor" | "preview" | "recipientReveal" | "recipientPreview" | "giveReady" | "card" | "success";
type Mode = "Memories" | "Music" | "Captions" | "Style" | "Voice";
const creationScreens: Screen[] = ["tier", "recipient", "occasion", "voices", "intent", "collaboration", "path", "interview", "summary", "messageGenerating", "write", "message", "recordPrep", "record", "groupRecord", "remoteInvite", "recorded", "memories", "framing", "storyStyle", "generating", "editor", "preview", "recipientPreview", "card", "success"];
const resumeScreen = (s: string): Screen => resumeKeepCreationStage(s) as Screen;

const questions = [
  "Tell me about Hanna. Who is she to you beyond just being your wife?",
  "You said she makes people feel at home. Can you remember a specific moment when you really noticed that?",
  "What are the little ordinary things about her that you never want to forget?",
  "How has your life changed watching her become a mom?",
  "When you picture the two of you twenty years from now, what do you hope she knows?",
];
const answers = [
  "She's my best friend. She's my sounding board, my encourager, and the person who believes in me when I don't believe in myself.",
  "At our first dinner with friends, she noticed someone was quiet and made room for them. By the end of the night, they felt like family.",
  "The way she hums while she makes coffee. How she reaches for my hand without thinking. How she remembers what everyone needs.",
  "Then I got to watch her become a mom, and somehow my love for her found a whole new shape.",
  "I hope she knows that through all the changes, I would choose this life with her again. Every time.",
];
const initialMessage = [
  "Hanna, I wanted to make this because there are so many things that I think about you and appreciate about you that I probably don't say enough.",
  "You're my best friend. You're my sounding board. You're my encourager. You're the person who believes in me when I don't believe in myself.",
  "One of the things I notice most is the way you make people feel. You have this ability to make people feel seen and known and heard and loved. You make people feel at home.",
  "And then I got to watch you become a mom. In the smallest, most ordinary moments, I see the life we've made together and I can't believe I get to share it with you.",
  "Twenty years from now, I hope you know this: through every version of us, I'd choose this life with you again. Always.",
];
const tracks = [
  { name: "Warm + Nostalgic", note: "Gentle, familiar warmth", group: "For You" },
  { name: "Intentional", note: "Our signature soundtrack · beautifully personal", group: "For You" },
  { name: "Joyful", note: "Lighthearted and full of life", group: "For You" },
  { name: "Cinematic", note: "A story that stays with you", group: "For You" },
  { name: "Romantic", note: "Tender, close, timeless", group: "More feelings" },
  { name: "Hopeful", note: "A little light ahead", group: "More feelings" },
  { name: "Playful", note: "For the memories that make you smile", group: "More feelings" },
  { name: "Reflective", note: "Quiet and thoughtful", group: "More feelings" },
  { name: "Acoustic", note: "Warm strings and open air", group: "More feelings" },
  { name: "Piano", note: "Just the keys and your words", group: "More feelings" },
];
const styles = VISUAL_STYLE_CHOICES;
const EDIT_KEYS = ["memories", "automaticContributorAlignment", "selfieBaseMedia", "selfieVideos", "selfiePresentation", "selfieBookendSeconds", "selfieIntroId", "selfieOutroId", "captionCues", "captionStyle", "visualStyle", "musicMood", "voiceMusicBalance", "voiceVolume", "musicVolume", "captionPosition", "captionLines", "captionSize", "captionWordsPerCue", "audioMix"] as const;
type EditSnapshot = Pick<KeepProject, (typeof EDIT_KEYS)[number]>;
const takeSnapshot = (p: KeepProject): EditSnapshot => Object.fromEntries(EDIT_KEYS.map((k) => [k, p[k]])) as EditSnapshot;
const sameSnapshot = (a: EditSnapshot, b: EditSnapshot) => EDIT_KEYS.every((k) => a[k] === b[k]);
const styleSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const withName = (t: string, name: string) => t.split("Hanna").join(name || "them");
/** Divide a long typed message into sentence groups for separate readers. */
const splitForVoices = (text: string, people: number): string[] => {
  const sentences = (text.trim().match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/gu) ?? []).map(x=>x.trim()).filter(Boolean);
  if (sentences.length < 2) {
    const words = text.trim().split(/\s+/u).filter(Boolean);
    if (words.length < 30) return [text.trim()];
    const perPart = Math.max(15,Math.ceil(words.length/Math.max(people,2)));
    return Array.from({length:Math.ceil(words.length/perPart)},(_,i)=>words.slice(i*perPart,(i+1)*perPart).join(" "));
  }
  const target = Math.max(18,Math.ceil(text.trim().split(/\s+/u).length/Math.max(people,2)));
  const result: string[] = [];
  let part = "";
  for (const sentence of sentences) {
    if (part && (part+" "+sentence).split(/\s+/u).length>target && result.length<98) { result.push(part); part=sentence; }
    else part = part ? part+" "+sentence : sentence;
  }
  if (part) result.push(part);
  return result;
};
const releaseUrls = (urls: (string | undefined)[]) => urls.forEach((u) => { if (u && u.startsWith("blob:")) URL.revokeObjectURL(u); });

function KeepRoute() {
  const [key, setKey] = useState(0);
  return <KeepErrorBoundary onReset={() => setKey((k) => k + 1)}><KeepApp key={key} /></KeepErrorBoundary>;
}

function MediaView({ item, className, alt, thumb = false }: { item: MediaItem; className: string; alt: string; thumb?: boolean }) {
  if (!item.url) return <div className={`${className} bg-card`} aria-label="Media unavailable" />;
  if (item.kind === "video") return thumb ? <video src={`${item.url}#t=0.1`} muted playsInline preload="metadata" className={className} aria-label={alt} /> : <video src={item.url} autoPlay muted loop playsInline className={className} aria-label={alt} />;
  return <img src={item.url} alt={alt} loading={thumb ? "lazy" : "eager"} className={className} />;
}

function KeepApp() {
  const [screen, setScreen] = useState<Screen>("home");
  const [history, setHistory] = useState<Screen[]>([]);
  const [project, setProject] = useState<KeepProject>(newProject);
  const [hydrated, setHydrated] = useState(false);
  const [restoringPersonalKeep, setRestoringPersonalKeep] = useState(false);
  const [openingPhase, setOpeningPhase] = useState<"session" | "draft" | "media" | "finishing">("session");
  const [openingProgress, setOpeningProgress] = useState<KeepRestoreProgress | null>(null);
  const [cloudSyncAllowed, setCloudSyncAllowed] = useState(true);
  const [paidTier,setPaidTier]=useState(false);
  const [recipientEditUntil,setRecipientEditUntil]=useState<string>();
  const [editExpired,setEditExpired]=useState(false);
  const [upgrade,setUpgrade]=useState<{target:KeepTier;reason:string;after?:"together"|"add"}|null>(null);
  const [upgradeBusy,setUpgradeBusy]=useState(false);
  const [upgradeError,setUpgradeError]=useState("");
  const tier=activeTier(project.keepOrder);
  const contributorCount=(p:KeepProject)=>p.voiceMode==="together"?Math.max(2,p.contributors?.length??2):1;
  const applyTier=(next:KeepTier,p=project)=>({...p,keepOrder:{...selectedKeepOrder(next),extraCards:p.keepOrder?.extraCards??0}});
  const syncPaidTier=async(p:KeepProject,session:NonNullable<Awaited<ReturnType<typeof activeKeepSession>>>)=>{
    if(!p.publicationId)return p;
    const result=await tierCommerce<{purchase:TierPurchase|null}>(session,{action:"entitlement",keepId:p.publicationId,cancelUpgrade:new URLSearchParams(location.search).get("tier_upgrade")==="cancelled"});
    const order=result.purchase;
    if(!order)return p;
    if(!["reserved","approved","in_production","shipped"].includes(order.status))throw new Error("Your Keep purchase needs attention. Contact Keep support.");
    if(["approved","in_production","shipped"].includes(order.status)){
      if(order.status!=="shipped"){window.location.replace(keepCheckoutPath(p.publicationId));throw new Error("This Keep is approved for production.");}
      const approval=await ownerEditStatus(p.publicationId);
      if(!editWindowActive(approval)){window.location.replace("/app");throw new Error("Request recipient approval before editing this shipped Keep.");}
      setRecipientEditUntil(approval.expiresAt);
    }
    if(order.pricing_version!==KEEP_CATALOG_VERSION)return p;
    setPaidTier(true);
    return {...applyTier(order.package_tier,p),keepOrder:{...selectedKeepOrder(order.package_tier),extraCards:order.extra_logo_cards+order.extra_engraved_cards}};
  };
  const offerUpgrade=(target:KeepTier,reason:string,after?:"together"|"add")=>{
    if(recipientEditUntil){toast.info("Post-delivery edits are digital only and must fit your existing package.");return;}
    setUpgradeError("");setUpgrade({target,reason,...(after?{after}:{})});
  };
  const withContributor=(p:KeepProject,action:"together"|"add"):KeepProject=>({...p,voiceMode:"together",contributors:action==="together"?(p.contributors?.length??0)>=2?p.contributors!:[{id:newId("speaker"),name:""},{id:newId("speaker"),name:""}]:[...(p.contributors??[]),{id:newId("speaker"),name:""}]});
  const requestContributor=(action:"together"|"add")=>{
    const count=action==="together"?Math.max(2,project.contributors?.length??0):(project.contributors?.length??0)+1;
    const issue=keepTierIssue(tier,count);
    if(issue){offerUpgrade(issue.target,"This package includes fewer contributors.",action);return;}
    setProject(p=>withContributor(p,action));
  };
  const confirmTierUpgrade=async(target?:KeepTier)=>{
    if(!upgrade||!tier||upgradeBusy)return;
    const request={...upgrade,target:target??upgrade.target};
    setUpgradeBusy(true);setUpgradeError("");
    try{
      if(paidTier){
        const session=await activeKeepSession();
        if(!session||!project.publicationId||!cloudSyncAllowed||project.restoreIncomplete)throw new Error("Restore and save your Keep before upgrading.");
        saveDraft(project);await saveCloudDraft(project,session);
        const result=await tierCommerce<{url?:string}>(session,{action:"tier-upgrade",keepId:project.publicationId,target:request.target});
        if(!result.url)throw new Error("The upgrade is not ready yet. Please reopen your Keep to check its status.");
        const url=new URL(result.url);if(url.origin!=="https://checkout.stripe.com")throw new Error("Secure checkout could not be opened.");
        window.location.assign(url.href);return;
      }
      // Prelaunch selection changes the quote, never represents a payment.
      setProject(p=>{const next=applyTier(request.target,p);return request.after?withContributor(next,request.after):next;});
      setUpgrade(null);
    }catch(e){setUpgradeError(e instanceof Error?e.message:"Couldn't open your upgrade. Your Keep is safe.");}
    finally{setUpgradeBusy(false);}
  };
  const blockTierViolation=(p:KeepProject):boolean=>{
    const issue=keepTierIssue(activeTier(p.keepOrder),contributorCount(p),p.finalVoiceRecording?.durationSec,p.openingMessage);
    if(!issue)return false;
    offerUpgrade(issue.target,issue.reason==="duration"?"Your entire finished film exceeds this package's length. Shorten your recording or upgrade.":"Your Keep has more contributors than this package includes.");
    return true;
  };

  const [restoreRetrying, setRestoreRetrying] = useState(false);
  const [viewingDemo, setViewingDemo] = useState(false);
  const activeParagraph=Math.min(project.activeParagraph??0,Math.max(0,project.messageParagraphs.length-1));
  const setActiveParagraph=(index:number)=>setProject(p=>p.activeParagraph===index?p:{...p,activeParagraph:index});
  const [askOpen, setAskOpen] = useState(false);
  const [deletingParagraph, setDeletingParagraph] = useState(false);
  const deleteParagraphInFlight = useRef(false);
  const messageScreenRef = useRef(screen);
  useLayoutEffect(() => { messageScreenRef.current = screen; }, [screen]);
  const [appliedAiOriginal, setAppliedAiOriginal] = useState<{ before: string[]; changedIndexes: number[] } | null>(null);
  const [editingAiParagraph, setEditingAiParagraph] = useState<number | null>(null);
  const [askPrompt, setAskPrompt] = useState("");
  const [askBusy, setAskBusy] = useState(false);
  const [askError, setAskError] = useState("");
  const [askLastInstruction, setAskLastInstruction] = useState("");
  const [askLastScope, setAskLastScope] = useState<"section" | "message">("section");
  const [askSuggestion, setAskSuggestion] = useState<null | { paragraphs: string[]; changedIndexes: number[]; note: string }>(null);
  const [aiBusy, setAiBusy] = useState<null | "start" | "transcribe" | "next" | "draft">(null);
  const aiStartInFlight = useRef(false);
  const interviewViewport = useInterviewViewport(screen === "interview");
  const [interviewInputFocused, setInterviewInputFocused] = useState(false);
  const interviewAnswerRef = useRef<HTMLTextAreaElement>(null);
  const interviewBodyRef = useRef<HTMLDivElement>(null);
  const interviewKeyboardOpen = !!interviewViewport?.keyboardOpen;
  const interviewCompact = interviewKeyboardOpen || (interviewInputFocused && (interviewViewport?.width ?? 1000) < 768);
  const [aiError, setAiError] = useState<null | { kind: "start" | "transcribe" | "next" | "draft"; retry: () => void }>(null);
  const [generation, setGeneration] = useState(0);
  const [mode, setMode] = useState<Mode>("Memories");
  const [resumeError, setResumeError] = useState("");
  const [remoteRedoOpen,setRemoteRedoOpen] = useState(false);
  const redoInFlight=useRef(false);
  const redoErrorRef=useRef("");
  const [redoImporting,setRedoImporting]=useState(false);
  const [editorPanel, setEditorPanel] = useState<Mode | null>(null);
  const [editorExpanded, setEditorExpanded] = useState(false);
  const [photoTransitionPreview, setPhotoTransitionPreview] = useState<{ id: number; fromId: string; toId: string; fromUrl: string; toUrl: string; transition: PhotoTransition } | null>(null);
  const transitionPreviewSequence = useRef(0);
  const [studioPreviewSize, setStudioPreviewSize] = useState(DEFAULT_PREVIEW_SIZE);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("keep-studio-preview-size");
      if (saved !== null && Number.isFinite(Number(saved))) setStudioPreviewSize(constrainPreviewSize(Number(saved)));
    } catch { /* Private-browsing preferences are optional. */ }
  }, []);
  const updateStudioPreviewSize = (value: number) => {
    const size = constrainPreviewSize(value);
    setStudioPreviewSize(size);
    try { window.localStorage.setItem("keep-studio-preview-size", String(size)); } catch { /* Optional */ }
  };
  const [compareOriginalStyle, setCompareOriginalStyle] = useState(false);
  const returnToEditorAfterRecording=!!project.returnToEditorAfterRecording;
  const setReturnToEditorAfterRecording=(value:boolean)=>setProject(p=>({...p,returnToEditorAfterRecording:value}));
  const groupPartIndex=Math.min(project.groupPartIndex??0,Math.max(0,project.messageParagraphs.length-1));
  const setGroupPartIndex=(index:number)=>setProject(p=>({...p,groupPartIndex:index}));
  const [recordRestartNonce,setRecordRestartNonce]=useState(0);
  const [selfieBackupOpen, setSelfieBackupOpen] = useState(false);
  const personalMedia = personalStoryMoments(project);
  const personalPreviewMoments = [...personalMedia, ...(project.selfieVideos ?? [])].filter(item => item.source === "upload");
  const checkSharedPhotos = hydrated && !viewingDemo && screen === "storyStyle" && usesRemoteRecording(project)
    && !project.remoteMediaReviewConfirmed && !personalPreviewMoments.some(item => !!item.url) && !!project.publicationId;
  const [sharedPreview, setSharedPreview] = useState<{ keepId: string; items?: RemoteMediaItem[]; error?: boolean } | null>(null);
  const [sharedPreviewRetry, setSharedPreviewRetry] = useState(0);
  useEffect(() => {
    if (!checkSharedPhotos || !project.publicationId) { setSharedPreview(null); return; }
    const keepId = project.publicationId;
    let cancelled = false;
    setSharedPreview(null);
    void listRemoteMedia(keepId).then(({ media }) => {
      if (!cancelled) setSharedPreview({ keepId, items: media.filter(item => item.purpose !== "selfie") });
    }).catch(() => {
      if (!cancelled) setSharedPreview({ keepId, error: true });
    });
    return () => { cancelled = true; };
  }, [checkSharedPhotos, project.publicationId, sharedPreviewRetry]);
  const sharedPreviewResult = checkSharedPhotos && sharedPreview?.keepId === project.publicationId ? sharedPreview : null;
  const sharedPreviewPending = checkSharedPhotos && !sharedPreviewResult;
  const sharedPreviewItems = sharedPreviewResult?.items ?? [];
  const sharedPreviewNotice = sharedPreviewResult?.error
    ? "We couldn't check your shared moments. Retry before building your Keep."
    : sharedPreviewItems.length
      ? `${sharedPreviewItems.length} shared photos or videos are waiting to be added. Review them before building your Keep.`
      : undefined;
  // Signed URLs are only shown in the temporary sample, never written into a draft.
  const finishingPreviewMoments: MediaItem[] = [...personalPreviewMoments,
    ...sharedPreviewItems.map(item => ({ id: item.id, kind: item.kind, source: "upload" as const, url: item.signedUrl }))];
  const selfieSelected = project.recordingVisualMode === "selfie" && personalMedia.length === 0;
  const [groupBusy, setGroupBusy] = useState(false);
  const [frame, setFrame] = useState(0);
  const [editorPlaying, setEditorPlaying] = useState(false);
  const [editorTime, setEditorTime] = useState(0);
  // Painting the scrubber must not depend on the large creator route committing
  // React renders. The current position is always the narration clock, not an
  // independent animation that could run ahead during buffering.
  const editorPositionRef = useRef(0);
  const editorPublishedTimeRef = useRef(0);
  const editorSliderRef = useRef<HTMLInputElement>(null);
  const editorElapsedRef = useRef<HTMLSpanElement>(null);
  // While dragging, the finger owns the displayed position. Native playback
  // events must not overwrite it, and decoding waits until the gesture ends.
  const editorScrubRef = useRef<{ pointerId: number; time: number } | null>(null);
  const paintEditorScrubPosition = (time: number) => {
    const slider = editorSliderRef.current;
    if (slider) {
      const value = String(Math.min(Math.round(time * 100) / 100, Number(slider.max)));
      if (slider.value !== value) slider.value = value;
      slider.style.setProperty("--keep-scrub-progress", `${Number(value) / Number(slider.max) * 100}%`);
    }
    const elapsed = editorElapsedRef.current;
    const label = fmt(time);
    if (elapsed && elapsed.textContent !== label) elapsed.textContent = label;
  };
  const paintEditorPosition = (time: number) => {
    if (editorScrubRef.current) return;
    editorPositionRef.current = time;
    paintEditorScrubPosition(time);
  };
  const setEditorPosition = (time: number) => {
    paintEditorPosition(time);
    editorPublishedTimeRef.current = time;
    setEditorTime(time);
  };
  // Repaint immediately when the controls mount again or React changes the
  // duration. Uncontrolled range values are otherwise owned by the clock.
  useLayoutEffect(() => {
    if (!editorSliderRef.current) editorScrubRef.current = null;
    const scrub = editorScrubRef.current;
    if (scrub) paintEditorScrubPosition(scrub.time);
    else paintEditorPosition(editorPositionRef.current);
  });
  const [editorSeekRevision, setEditorSeekRevision] = useState(0);
  const editorAudioRef = useRef<HTMLAudioElement>(null);
  const [editorAudioMetadata, setEditorAudioMetadata] = useState<{ url: string; duration: number } | null>(null);
  // Inspecting an individual caption/photo is not the start of a film preview.
  const editorInspectionRef = useRef(false);
  const editorPrimeRef = useRef<Promise<boolean> | null>(null);
  const editorPrimingRef = useRef(false);
  // Mid-film playback uses the actual button gesture, never a delayed silent prime.
  const editorDirectPlayRef = useRef<{ audio: HTMLAudioElement; promise: Promise<void> } | null>(null);
  const editorRequestedTimeRef = useRef(0);
  const editorMixRef = useRef<ReturnType<typeof createKeepVoiceMix>>(null);
  const editorIntroRemainingRef = useRef(KEEP_MUSIC_LEAD_SECONDS*1000);
  const editorIntroStartedAtRef = useRef(0);
  const editorIntroTimerRef = useRef<ReturnType<typeof setTimeout>|null>(null);
  const editorOutroTimerRef = useRef<ReturnType<typeof setTimeout>|null>(null);
  const clearEditorOutro = () => {
    if (editorOutroTimerRef.current !== null) {
      window.clearTimeout(editorOutroTimerRef.current);
      editorOutroTimerRef.current = null;
    }
  };
  const editorPlayAttemptRef = useRef(0);
  const editorNarrationStartedRef = useRef(false);
  const cancelEditorIntro = () => {
    editorPlayAttemptRef.current++;
    editorDirectPlayRef.current = null;
    editorPrimeRef.current = null;
    editorPrimingRef.current = false;
    editorMixRef.current?.cancelNarrationPrime?.();
    if(editorIntroTimerRef.current!==null){
      window.clearInterval(editorIntroTimerRef.current);
      editorIntroTimerRef.current=null;
      const musicTime = editorMixRef.current?.musicPosition?.();
      editorIntroRemainingRef.current = typeof musicTime === "number" && Number.isFinite(musicTime)
        ? Math.max(0, (KEEP_MUSIC_LEAD_SECONDS - musicTime) * 1000)
        : Math.max(0, editorIntroRemainingRef.current - (performance.now() - editorIntroStartedAtRef.current));
    }
  };
  const [publishing, setPublishing] = useState(false);
  const [publishStatus, setPublishStatus] = useState("");
  const [publishError, setPublishError] = useState("");
  const publishingLock = useRef(false);
  const autoPublishAttempt = useRef<string | null>(null);
  const [setting, setSetting] = useState("");
  const [voiceFinalizing, setVoiceFinalizing] = useState(false);
  const [voiceSaveProgress, setVoiceSaveProgress] = useState<VoiceSaveProgress>({ stage: "finalizing" });
  const [voiceWorkDuration, setVoiceWorkDuration] = useState(0);
  const voiceFinishInFlight = useRef(false);
  const groupFinishInFlight = useRef(false);
  // A failed IndexedDB write must not throw away the captured voice.
  const [pendingVoice, setPendingVoice] = useState<RecordingResult | null>(null);
  const [orphanVoices, setOrphanVoices] = useState<{id:string;size:number;mimeType:string;recordedAt:number}[]>([]);
  const [recoveryPreview, setRecoveryPreview] = useState<{id:string;url:string;blob:Blob;durationSec:number}|null>(null);
  const [captionSyncing, setCaptionSyncing] = useState(false);
  const [repairRunning, setRepairRunning] = useState(false);
  const [repairingRestore, setRepairingRestore] = useState(false);
  const repairInFlight = useRef(false);
  const [editorQualityOpen, setEditorQualityOpen] = useState(false);
  const editorQualityContinuing = useRef(false);
  const [captionSyncError, setCaptionSyncError] = useState(false);
  const repairCaptionFailed = useRef(false);
  repairCaptionFailed.current = captionSyncError;
  const [captionSyncErrorMessage, setCaptionSyncErrorMessage] = useState("");
  const [captionSyncProgress, setCaptionSyncProgress] = useState<{completed: number; total: number} | null>(null);
  const captionRetryInFlight = useRef(false);
  const captionSyncToken = useRef(0);
  const captionCheckpoint = useRef<{ recording: string; sections: CaptionSyncCheckpoint } | null>(null);
  const [captionTroubleshooting, setCaptionTroubleshooting] = useState(false);
  const [musicSampling, setMusicSampling] = useState("");
  const [musicSampleLoading, setMusicSampleLoading] = useState("");
  const [busy, setBusy] = useState(false);
  const mediaImportLock = useRef(false);
  const [contributorMomentsOpen, setContributorMomentsOpen] = useState(false);
  const mediaMounted = useRef(false);
  const mediaProject = useRef(project);
  useLayoutEffect(() => { mediaProject.current = project; }, [project]);
  useEffect(() => { mediaMounted.current = true; return () => { mediaMounted.current = false; }; }, []);
  const unsavedSelection = useRef<{batch: PendingMomentBatch; files: File[]} | null>(null);
  const [mediaPendingError, setMediaPendingError] = useState("");
  const replaceTargetId = useRef<string | null>(null);
  const [helpMediaFailures, setHelpMediaFailures] = useState(0);
  const [mediaImport, setMediaImport] = useState<{ total: number; completed: number; detail?: string; compressionPercent?: number; deviceBackedUp?: boolean } | null>(null);
  const [voiceSampling, setVoiceSampling] = useState<VoiceTone | null>(null);
  const voiceSampleRef = useRef<{ tone: VoiceTone; audio: HTMLAudioElement; mixer: NonNullable<ReturnType<typeof createKeepVoiceMix>>; timer: number | null } | null>(null);
  const otherRelationship=project.customRelationshipDraft??"";
  const setOtherRelationship=(value:string)=>setProject(p=>({...p,customRelationshipDraft:value}));
  const [dictating, setDictating] = useState(false);
  const [writeInputMode, setWriteInputMode] = useState<"speak" | "type" | "upload">("type");
  const [uploadedDraftName, setUploadedDraftName] = useState("");
  const dictationRef = useRef<any>(null);
  const dictationTargetRef = useRef<"write" | "intent">("write");
  const recorder = useRecorder();
  useEffect(()=>{
    if(!["recording","paused"].includes(recorder.status)&&!voiceFinalizing&&!pendingVoice&&!mediaImport)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",warn);
    return()=>window.removeEventListener("beforeunload",warn);
  },[recorder.status,voiceFinalizing,pendingVoice,mediaImport]);
  const addInput = useRef<HTMLInputElement>(null);
  const draftInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const remoteReviewFinished=!!project.remoteReviewFinished;
  const setRemoteReviewFinished=(value:boolean)=>setProject(p=>({...p,remoteReviewFinished:value}));
  const [remoteFinishHandoff,setRemoteFinishHandoff]=useState(false);
  const patch = (p: Partial<KeepProject>) => setProject((o) => ({ ...o, ...p }));
  const mix: AudioMix = { ...defaultAudioMix, ...project.audioMix };
  const patchMix = (m: Partial<AudioMix>) => setProject((o) => ({ ...o, audioMix: { ...defaultAudioMix, ...o.audioMix, ...m } }));
  // Editor undo/redo: snapshots of editable fields, committed after edits settle (350ms),
  // so a slider drag becomes one undo step. Media blobs are never deleted while editing,
  // so undoing a removal always restores a working photo/video.
  const undoPast = useRef<EditSnapshot[]>([]);
  const undoFuture = useRef<EditSnapshot[]>([]);
  const undoLast = useRef<EditSnapshot | null>(null);
  const [, setUndoVersion] = useState(0);
  const name = project.recipientName;
  const chosenRelationship = chosenKeepRecipientRelationship(project.relationship);
  const savedCustomRelationship = chosenRelationship === "Someone else" && project.relationship !== "Someone else" ? project.relationship : "";
  // Reveal the next action within the selected category row. On smaller screens,
  // scroll only as much as needed to make the newly revealed panel visible.
  useEffect(() => {
    if (screen !== "recipient" || !chosenRelationship) return;
    const frame = window.requestAnimationFrame(() => {
      const details = document.getElementById("recipient-details");
      if (details && typeof details.scrollIntoView === "function") {
        details.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [screen, chosenRelationship]);
  const q = project.questionIndex;

  // Hydrate local media first, then prefer the authenticated account's cloud draft.
  // Do not autosave until hydration is finished; that would overwrite the remote draft.
  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      const { editId, collaborationFinishRequested, finalTouchesRequested, editorRequested, resumeRequested, createRequested, redirectToDashboard } = getKeepEntryIntent(window.location.search);
      // A normal home visit should not restore a personal draft or show film-loading copy.
      if (redirectToDashboard) {
        window.location.replace("/app");
        return;
      }
      setRestoringPersonalKeep(resumeRequested);
      const requestedLocalId = new URLSearchParams(window.location.search).get("local");
      const local = loadDraft(editId || requestedLocalId || undefined);
      let next: KeepProject | null = null;
      let owner: string | undefined;
      try {
        setOpeningPhase("session");
        const session = await activeKeepSession();
        if (cancelled) return;
        owner = session?.user.id;
        if (createRequested) {
          // A new creation never needs to download or modify an existing Keep.
          if (!session) { window.location.replace(keepSignInPath(window.location.search)); return; }
          const checkoutId=new URLSearchParams(window.location.search).get("session_id");
          if(!checkoutId){
            const response=await fetch("https://lwkzhpwugtosbidxvdcr.supabase.co/rest/v1/rpc/keep_creation_access",{method:"POST",headers:{apikey:"sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi",Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:"{}"});
            if(!response.ok)throw new Error("Could not verify creation access. Please try again.");
            const access=await response.json();
            if(access.requirePayment&&!access.internalTest){window.location.replace("/app");return;}
          }
          let created:KeepProject={...newProject(),draftOwnerId:session.user.id,publicationId:crypto.randomUUID(),active:true,stage:"tier"};
          let freshPaidReservation=false;
          if(checkoutId){
            if(!validCheckoutId(checkoutId))throw new Error("This checkout receipt is invalid.");
            const paid=await tierCommerce<PaidCheckout>(session,{action:"status",sessionId:checkoutId});
            if(!paid.paid||!isKeepTier(paid.cart?.tier))throw new Error("Your payment is not confirmed yet. Reopen your receipt after it completes.");
            const start=verifiedPurchaseStart(checkoutId,session.user.email);
            const reserved=paid.keepId?{reserved:true,keepId:paid.keepId}:await tierCommerce<{reserved:boolean;keepId:string}>(session,{action:"reserve",sessionId:checkoutId,keepId:created.publicationId});
            if(!reserved.reserved)throw new Error("Couldn't reserve your Keep.");
            const existing=await loadEditableKeep(reserved.keepId,session);
            // Resume an existing order without replacing any creative work. Only an untouched
            // newly reserved Keep can receive this receipt's local pre-confirmation answers.
            const untouched=existing.stage==="recipient"&&!existing.recipientName&&!existing.relationship&&!existing.occasion;
            freshPaidReservation=!paid.keepId&&reserved.keepId===created.publicationId&&untouched;

            if ((paid.keepId||reserved.keepId!==created.publicationId)&&(!start||!untouched)) {
              clearPurchaseStart(checkoutId);
              window.location.replace(keepResumePath(reserved.keepId));return;
            }
            created={...existing,captionLines:created.captionLines!,captionWordsPerCue:created.captionWordsPerCue!,stage:"recipient",keepOrder:{...selectedKeepOrder(paid.cart.tier),extraCards:paid.cart.extraCards},...(start&&untouched?start:{})};
            setPaidTier(true);
          }
          const startSearch=window.location.search;
          saveDraft(created);
          if(checkoutId){await saveCloudDraft(created,session);clearPurchaseStart(checkoutId);}
          setProject(created);
          window.history.replaceState(null,"",keepResumePath(created.publicationId!));
          setHistory(created.stage==="voices"?["recipient","occasion"]:created.stage==="occasion"?["recipient"]:["home"]);setScreen(created.stage as Screen);setHydrated(true);
          if(checkoutId&&created.publicationId&&freshPaidReservation&&!cancelled){
            void recordPaidCreationStart({search:startSearch,receipt:checkoutId,keepId:created.publicationId,
              isFreshReservation:freshPaidReservation,draftSaved:true,cancelled},session.access_token,
              {origin:window.location.origin,enabled:import.meta.env.VITE_KEEP_QA_CREATION_METRICS==="true"});
          }
          return;
        }
        if (session) {
          setOpeningPhase("draft");
          const onRestore = (progress: KeepRestoreProgress) => {
            if (cancelled) return;
            setOpeningPhase("media");
            setOpeningProgress(progress);
          };
          const remote = await (editId ? loadEditableKeep(editId,session,onRestore) : loadResumeDraft(session,requestedLocalId,onRestore)).catch(error=>{
            const id=editId||requestedLocalId;
            if(local?.active&&local.draftOwnerId===session.user.id&&(!id||local.publicationId===id))return null;
            throw error;
          });
          if (remote) {
            // A slow or failed upload must never make an older cloud draft erase
            // a playable voice already stored on this phone.
            const matchingLocal = local?.active && local.publicationId === remote.publicationId
              && (!editId || local.publicationId === editId)
              ? { ...local, draftOwnerId: session.user.id, ...await hydrateDraftMedia(local) } : null;
            if (hasDivergedLocalDraft(local,remote) && !window.confirm("This Keep was updated on another device, and this device also has unsynced changes. Open the latest account version and replace this device’s unsynced draft? Cancel keeps this device’s backup untouched.")) {
              throw new Error("Your local draft was not replaced. Reopen this Keep to choose whether to continue with the latest account version.");
            }
            if (matchingLocal && preferLocalKeepDraft(matchingLocal, remote)) {
              next = matchingLocal;
              if (matchingLocal.finalVoiceRecording?.audioUrl && !remote.finalVoiceRecording?.audioUrl) {
                toast.info("Your recording was recovered from this phone. Keep will back it up again.");
              }
            } else {
              next = remote;
              // Never overwrite an incomplete cloud restoration.
              if (remote.restoreIncomplete) setCloudSyncAllowed(false);
            }
          }
          else if (local?.active && (local.draftOwnerId === session.user.id ||
            (!local.draftOwnerId && resumeRequested && window.confirm("An older draft is saved on this device. Is it your Keep, and would you like to restore it into this account?")))) {
            next = { ...local, draftOwnerId: session.user.id, ...await hydrateDraftMedia(local) };
            if (next.restoreIncomplete) setCloudSyncAllowed(false);
          } else next = newProject();
        } else if (resumeRequested) {
          window.location.replace(keepSignInPath(window.location.search));
          return;
        }
      } catch (error) {
        if (resumeRequested) { if (!cancelled) setResumeError(error instanceof Error ? error.message : "Your Keep could not be restored. Please try again."); return; }
        if (createRequested) { if(!cancelled)setResumeError(error instanceof Error ? error.message : "Your Keep could not be opened. Please try again."); return; }
        toast.error(error instanceof Error ? error.message : "Cloud draft unavailable.");
      }
      if (cancelled) return;
      setOpeningPhase("finishing");
      // A creator returning from their own contribution link should land on
      // shared moments, not repeat approved words or record a second time.
      // Recheck the exact current script and recording status after restoration.
      if (collaborationFinishRequested && next?.active && next.collaborativeCreative && next.messageSource !== "own" &&
          usesRemoteRecording(next) && !next.restoreIncomplete && next.messageParagraphs.length &&
          (!next.finalVoiceRecording || next.stage === "remoteInvite")) {
        next = { ...next, stage: "remoteInvite" };
        try {
          const { invites } = await listRemoteInvites(editId!);
          if (cancelled) return;
          const paragraphs = finishedCollaborationParagraphs(next, invites);
          if (paragraphs) {
            next = { ...next, messageParagraphs: paragraphs, remoteReviewFinished:true,remoteInviteStep:1 };
            setRemoteFinishHandoff(true);
          }
        } catch {
          // If progress changed or the network failed, the existing approval
          // screen can safely refresh and continue without losing contributions.
        }
      }
      if (next) {
        next = { ...next, draftOwnerId: owner, publicationId: next.publicationId || crypto.randomUUID() };
        if(new URLSearchParams(window.location.search).get("recipientEdit")==="1"&&owner){
          try{const approval=await ownerEditStatus(next.publicationId!);if(!editWindowActive(approval)){window.location.replace("/app");return;}setRecipientEditUntil(approval.expiresAt);}
          catch(e){setResumeError(e instanceof Error?e.message:"Unable to verify recipient approval.");return;}
        }
        if((activeTier(next.keepOrder)||new URLSearchParams(window.location.search).get("recipientEdit")==="1")&&owner){const session=await activeKeepSession();if(session){try{next=await syncPaidTier(next,session);}catch(e){setResumeError(e instanceof Error?e.message:"Could not verify your package.");return;}}}
        if (cancelled) return;
        if (!next.restoreIncomplete) next = normalizeSavedCaptionLength(next);
        setProject(next);
        if (next.active && next.publicationId && !editId) window.history.replaceState(null,"",keepResumePath(next.publicationId));
      }
      if (resumeRequested) {
        if (!next?.active) { setResumeError("There isn't a saved draft to continue yet."); return; }
        const stage = (next.collaborativeCreative && next.messageSource === "own" && !next.finalVoiceRecording && ["message","remoteInvite","groupRecord","record","recordPrep"].includes(next.stage) ? "message" : resumeKeepRecordingFlow(next, finalTouchesRequested, editorRequested)) as Screen;
        // Open the editor on an explicit Edit click, then let refreshes resume
        // the current checkpoint (including an interrupted final save).
        if (editorRequested && stage === "editor" && next.publicationToken && next.publicationId) {
          window.history.replaceState(null, "", keepResumePath(next.publicationId)+(new URLSearchParams(window.location.search).get("recipientEdit")==="1"?"&recipientEdit=1":""));
        }
        setHistory(stage === "card" && finalTouchesRequested ? ["editor"] : []);
        setScreen(creationScreens.includes(stage) ? stage : "recipient");
        setHydrated(true);
        return;
      }
      window.location.replace("/app");
    };
    void initialize();
    return () => { cancelled = true; };
  }, []);
  useEffect(()=>{
    if(!recipientEditUntil)return;
    const tick=()=>{if(Date.parse(recipientEditUntil)<=Date.now()){setEditExpired(true);setCloudSyncAllowed(false);}};
    tick();const timer=window.setInterval(tick,1000);
    window.addEventListener("focus",tick);
    return()=>{clearInterval(timer);window.removeEventListener("focus",tick);};
  },[recipientEditUntil]);
  const checkpointStage=!viewingDemo&&creationScreens.includes(screen)&&!publishing?resumeScreen(screen):project.stage;
  const autosave=useKeepAutosave(project,checkpointStage,hydrated&&!viewingDemo&&!repairRunning,cloudSyncAllowed,()=>{
    setCloudSyncAllowed(false);
    toast.error("This Keep was updated on another device. Your local edits are preserved.",{duration:15000});
  });
  useEffect(()=>{
    if(project.active&&project.stage!==checkpointStage)setProject(o=>({...o,stage:checkpointStage}));
  },[checkpointStage,project.stage,project.active]);
  useEffect(() => { if (screen !== "interview" && screen !== "record" && screen !== "groupRecord") recorder.cancel(); }, [screen]);
  useEffect(() => {
    if ((screen === "record" || screen === "groupRecord") && selfieSelected && recorder.supported === true) {
      void recorder.prepareSelfie();
    }
  }, [screen, selfieSelected, recorder.supported, recorder.prepareSelfie, groupPartIndex]);
  useEffect(() => { if (screen !== "memories" || personalMedia.length > 0) setSelfieBackupOpen(false); }, [screen, personalMedia.length]);
  useEffect(() => { if (screen !== "write" && screen !== "intent" && dictationRef.current) { dictationRef.current.stop(); dictationRef.current = null; setDictating(false); } }, [screen]);
  useEffect(() => {
    if (screen === "editor" && returnToEditorAfterRecording) setReturnToEditorAfterRecording(false);
  }, [screen, returnToEditorAfterRecording]);
  useEffect(() => {
    if (screen === "editor" || screen === "storyStyle") return;
    stopMusicSample();
    setMusicSampling("");
  }, [screen]);
  useEffect(() => () => {
    stopMusicSample();
  }, []);

  const retryMissingRestore = async () => {
    if (restoreRetrying || !project.restoreIncomplete) return;
    setRestoreRetrying(true);
    try {
      const session = await activeKeepSession();
      if (!session) throw new Error("Please sign in again to restore your remaining media.");
      if (project.draftOwnerId !== session.user.id) throw new Error("Sign in to the account that owns this Keep.");
      const restored = await retryMissingCloudMedia(project,session);
      setProject(restored.restoreIncomplete ? restored : normalizeSavedCaptionLength(restored));
      if (!restored.restoreIncomplete) {
        setCloudSyncAllowed(true);
        toast.success("All your original photos and audio are restored. Saving is enabled.");
      } else {
        toast.error(`${restored.restoreMissingCount ?? 0} files still need restoring. Your cloud Keep remains unchanged.`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Your saved Keep is safe. Try restoring the remaining files again.");
    } finally {
      setRestoreRetrying(false);
    }
  };

  const resetPageScroll = () => window.requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: "auto" }));
  const go = (next: Screen) => { setHistory((h) => [...h, screen]); setScreen(next); resetPageScroll(); };
  const back = () => {
    if (publishingLock.current) return;
    // Final touches is always downstream of the film editor, even when
    // a saved draft was resumed directly with an empty navigation history.
    if (screen === "card") {
      setScreen("editor");
      setHistory(h => h.at(-1) === "editor" ? h.slice(0, -1) : h);
      resetPageScroll();
      return;
    }
    const last = (screen === "framing" && (!history.length || history.at(-1) === "home")) ? project.framingReviewOrigin ?? "memories" : history[history.length - 1] ?? (screen === "intent" ? "voices" : undefined); if (!last || last === "home") { window.location.assign("/app"); return; } setScreen(last); setHistory((h) => h.slice(0, -1)); resetPageScroll(); };
  const home = () => { window.location.assign("/app"); };
  const discard = (p: KeepProject) => { releaseUrls(projectObjectUrls(p)); void deleteBlobs(projectBlobIds(p)); };
  const startProject = (p: KeepProject, at: Screen) => {
    setReturnToEditorAfterRecording(false);
    if (project.active && !saveDraft(project) && !window.confirm("Your current draft could not be backed up on this device. Start a new Keep anyway?")) return;
    const created = { ...p, draftOwnerId: project.draftOwnerId, publicationId: crypto.randomUUID(), active: true, stage: at };
    setProject(created);
    window.history.replaceState(null,"",keepResumePath(created.publicationId));
    setViewingDemo(false); setFrame(0); setMode("Memories");
    setHistory(["home"]); setScreen(at); window.scrollTo(0, 0);
  };
  const begin = () => {setPaidTier(false);startProject(newProject(), "tier");};
  const editDemoCopy = () => startProject({ ...newProject(), recipientName: "Hanna", relationship: "Spouse", messageSource: "demo", messageParagraphs: initialMessage, memories: sampleMemories(), finalVoiceRecording: { durationSec: 150, demo: true }, cardEngraving: ["HANNA", "FROM ALEX", "2026"] }, "editor");
  const continueDraft = () => { setViewingDemo(false); setHistory(["home"]); setScreen(resumeKeepRecordingFlow(project) as Screen); };


  useEffect(() => {
    if (screen !== "interview") setInterviewInputFocused(false);
  }, [screen]);
  // Each question starts at the top. Compacting on focus also brings the
  // question back into view instead of leaving the browser scrolled to the caret.
  useEffect(() => {
    if (screen === "interview" && interviewBodyRef.current) {
      interviewBodyRef.current.scrollTop = 0;
    }
  }, [screen, project.questionIndex, interviewCompact]);

  // ---- Interview ----
  // A crash between media storage and draft metadata can leave a valid voice
  // blob on this device. Offer it for listening and explicit recovery.
  useEffect(() => {
    if (!hydrated || screen !== "record" || project.finalVoiceRecording?.audioUrl) return;
    let cancelled = false;
    if (!project.publicationId) return;
    void listStoredVoiceRecordings(14, project.publicationId).then(items => {
      if (!cancelled) setOrphanVoices(items.filter(item => item.id !== project.finalVoiceRecording?.audioId && !!project.publicationId && item.id.startsWith("voice-" + project.publicationId + "-")).slice(0,4));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [hydrated, screen, project.publicationId, project.finalVoiceRecording?.audioId, project.finalVoiceRecording?.audioUrl]);
  useEffect(() => () => {
    // Object URL created only after the creator chooses to preview a recovered take.
    if (recoveryPreview?.url) URL.revokeObjectURL(recoveryPreview.url);
  }, [recoveryPreview?.url]);
  const previewOrphanVoice = async (id: string) => {
    const blob = await getBlob(id);
    if (!blob?.size) { toast.error("That recording is no longer available on this device."); return; }
    setRecoveryPreview({id, blob, url:URL.createObjectURL(blob),durationSec:0});
  };
  const downloadPendingVoice = () => {
    if (!pendingVoice) return;
    const url = URL.createObjectURL(pendingVoice.blob);
    const a = document.createElement("a");
    a.href = url; a.download = "keep-voice-backup." + (pendingVoice.mimeType.includes("mp4")?"m4a":"webm");
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const currentAnswer = project.interviewAnswers.find((a) => a.questionIndex === q);
  const upsertAnswer = (a: InterviewAnswer) => setProject((o) => ({ ...o, interviewAnswers: [...o.interviewAnswers.filter((x) => x.questionIndex !== a.questionIndex), a].sort((x, y) => x.questionIndex - y.questionIndex) }));
  const setAnswer = (a: InterviewAnswer) => {
    const old = project.interviewAnswers.find((x) => x.questionIndex === a.questionIndex);
    const updated = {...project, interviewAnswers: [...project.interviewAnswers.filter(x => x.questionIndex !== a.questionIndex), a].sort((x,y)=>x.questionIndex-y.questionIndex)};
    if (!saveDraft(updated)) toast.warning("Your answer is open in this session. Don't close the editor until your draft is backed up.");
    setProject(updated);
    if (old) releaseUrls([old.audioUrl]);
  };
  const aiReady = keepAiAvailable();
  const aiContext = (list: InterviewAnswer[] = project.interviewAnswers) => ({
    packageTier:tier??undefined,
    recipientName: project.recipientName, relationship: project.relationship, occasion: project.occasion, occasionDetail: project.occasionDetail?.trim() || "", recipientFeelings: project.recipientFeelings ?? [], intent: project.intent,
    contributors: project.voiceMode === "together" ? (project.contributors ?? []).map(c => c.name) : [],
    answers: list.filter((a) => a.transcript?.trim()).map((a) => ({ question: a.question, transcript: (a.transcript ?? "").trim() })),
  });
  const runAi = async (kind: "start" | "transcribe" | "next" | "draft", fn: () => Promise<void>) => {
    if (kind === "start" && aiStartInFlight.current) return;
    if (kind === "start") aiStartInFlight.current = true;
    setAiBusy(kind); setAiError(null);
    try { await fn(); } catch { setAiError({ kind, retry: () => void runAi(kind, fn) }); } finally {
      if (kind === "start") aiStartInFlight.current = false;
      setAiBusy(null);
    }
  };
  const requestFirstInterviewQuestion = () => {
    if (!aiReady || project.interviewQuestion || aiStartInFlight.current) return;
    const keepId = project.publicationId;
    // A saved checkpoint may have an answer with its question already recorded.
    // Recover that question without sending the existing answer again.
    const savedQuestion = project.interviewAnswers.find(a => a.questionIndex === q)?.question?.trim();
    if (savedQuestion) {
      patch({ interviewQuestion: savedQuestion });
      return;
    }
    void runAi("start", async () => {
      const r = await fetchNextQuestion(aiContext());
      if (r.done) throw new Error("no question");
      // A late response must not overwrite a different Keep or any saved work.
      setProject(o => o.publicationId !== keepId || o.interviewQuestion ? o : {...o, interviewQuestion: r.question});
    });
  };
  // Resuming an interrupted interview can restore the welcome flag and an
  // empty question. Start the request on entry as well as after the welcome.
  // A synchronous in-flight guard prevents duplicate requests, and errors
  // require an explicit retry instead of an automatic retry loop.
  useEffect(() => {
    if (hydrated && screen === "interview" && project.interviewWelcomeSeen &&
        !project.interviewQuestion && !aiBusy && !aiError && !project.restoreIncomplete && aiReady) {
      requestFirstInterviewQuestion();
    }
  }, [hydrated, screen, project.publicationId, project.interviewWelcomeSeen, project.interviewQuestion, project.restoreIncomplete, aiBusy, aiError, aiReady]);
  const startInterview = () => {
    if(project.voiceMode==="together"){go("collaboration");return;}
    go("interview");
  };
  const acknowledgeInterviewTips = () => {
    patch({ interviewWelcomeSeen: true });
  };
  const setTypedAnswer = (text: string) => {
    if (!currentAnswer && !text) return;
    upsertAnswer({ ...(currentAnswer ?? { questionIndex: q, question: project.interviewQuestion }), transcript: text });
  };
  const startAnswer = async () => { const ok = await recorder.start(); if (!ok) toast.error("The microphone isn't available right now. You can type your answer instead."); };
  const stopAnswer = async () => {
    const r = await recorder.stop();
    if (!r) { toast.error("Nothing was recorded. Try again."); return; }
    const id = newId("answer");
    const stored = await putBlob(id, r.blob);
    if (!stored) toast.warning("Your device couldn't store this audio. Keep the page open while we turn it into text.");
    const answer: InterviewAnswer = { questionIndex: q, question: project.interviewQuestion, audioId: stored ? id : undefined, audioUrl: URL.createObjectURL(r.blob), durationSec: r.durationSec, mimeType: r.mimeType, transcript: currentAnswer?.transcript };
    setAnswer(answer);
    if (!aiReady) return;
    void runAi("transcribe", async () => {
      const text = await transcribeAudio(r.blob, r.mimeType);
      if (!text) throw new Error("empty transcript");
      setProject((o) => ({ ...o, interviewAnswers: o.interviewAnswers.map((a) => (a.questionIndex === answer.questionIndex && a.audioUrl === answer.audioUrl ? { ...a, transcript: text } : a)) }));
    });
  };
  const nextQuestion = () => {
    // Keep the next prompt at the top and let the creator choose when to type.
    interviewAnswerRef.current?.blur();
    setInterviewInputFocused(false);
    void runAi("next", async () => {
      const r = await fetchNextQuestion(aiContext());
      if (r.done) { patch({ interviewSummary: r.summary, interviewSummaryOriginal: undefined }); go("summary"); }
      else patch({ questionIndex: q + 1, interviewQuestion: r.question });
    });
  };
  const updateInterviewSummary = (text: string) => setProject((p) => ({
    ...p, interviewSummaryOriginal: p.interviewSummaryOriginal ?? p.interviewSummary, interviewSummary: text,
  }));
  const createAiMessage = (approvedSummary: string) => {
    go("messageGenerating");
    void runAi("draft", async () => {
      const paragraphs = await fetchDraft({
        ...aiContext(),
        approvedSummary: approvedSummary || undefined,
        originalSummary: approvedSummary ? project.interviewSummaryOriginal ?? project.interviewSummary : undefined,
      });
      patch({ messageParagraphs: paragraphs, messageSource: "ai", paragraphSpeakers: paragraphs.map((_,i) => project.contributors?.[i % Math.max(1,project.contributors.length)]?.id ?? "") });
      setActiveParagraph(0);
      setScreen("message");
      window.scrollTo(0, 0);
    });
  };

  const openAskKeep = () => {
    setAskPrompt("");
    setAskError("");
    setAskSuggestion(null);
    setAskLastInstruction("");
    setAskLastScope("message");
    setAskOpen(true);
  };

  const askKeep = async (instruction: string, scope: "section" | "message" = "section") => {
    const request = instruction.trim();
    if (!request || askBusy) return;
    setAskBusy(true);
    setAskError("");
    setAskSuggestion(null);
    setAskLastInstruction(request);
    setAskLastScope(scope);
    try {
      const context = aiContext();
      const reviewedContext = !project.collaborativeCreative && project.messageSource === "ai" && project.interviewSummary.trim()
        ? { ...context, approvedSummary: project.interviewSummary.trim(), originalSummary: project.interviewSummaryOriginal ?? project.interviewSummary }
        : context;
      // A group revision is one message, not a separate full-length speech
      // for each person. Keep each person's own source and speaker mapping.
      const voices = isTogether ? {
        paragraphSpeakers: project.messageParagraphs.map((_, i) => speakerFor(i)),
        speakers: (project.contributors ?? []).map(person => ({
          id: person.id, name: person.name,
          ...(project.collaborativeCreative && person.story ? {
            relationship: person.story.relationship, answers: person.story.answers,
            written: person.story.written ?? "",
          } : {}),
        })),
        independentStories: !!project.collaborativeCreative,
      } : undefined;
      const suggestion = await fetchRevision(reviewedContext, project.messageParagraphs, activeParagraph, request, scope, voices);
      setAskSuggestion(suggestion);
    } catch {
      setAskError("Keep couldn’t refine your words just now. Your original message is safe.");
    } finally {
      setAskBusy(false);
    }
  };

  const applyAskSuggestion = () => {
    if (!askSuggestion) return;
    const changedIndexes = askSuggestion.paragraphs.map((p, i) => p !== project.messageParagraphs[i] ? i : -1).filter((i) => i >= 0);
    if (!changedIndexes.length) { toast.info("No changes were made to your message."); return; }
    setAppliedAiOriginal({ before: [...project.messageParagraphs], changedIndexes });
    setEditingAiParagraph(null);
    patch({ messageParagraphs: askSuggestion.paragraphs, paragraphSpeakers: project.messageParagraphs.map((_, i) => speakerFor(i)) });
    setRemoteReviewFinished(false);
    setActiveParagraph(changedIndexes[0] ?? activeParagraph);
    setAskOpen(false);
    setAskSuggestion(null);
    setAskError("");
    toast.success("Your message has been updated");
  };
  const completedAnswers = project.interviewAnswers.filter((a) => a.questionIndex < q && a.transcript?.trim()).length;
  const aiErrorText = aiError?.kind === "transcribe" ? "We couldn't turn your recording into text. Your recording is safe — you can type what you said below, or try again." : aiError?.kind === "draft" ? "We couldn't put your message together just now." : "We couldn't reach KEEP just now.";

  // ---- Voice dictation for “I know what I want to say” ----
  const toggleDictation = (target: "write" | "intent" = "write") => {
    if (dictating && dictationRef.current) { dictationRef.current.stop(); return; }
    dictationTargetRef.current = target;
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) { toast.error("Voice dictation isn’t supported in this browser. Try Safari or Chrome, or type your message instead."); return; }
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.onstart = () => setDictating(true);
    recognition.onresult = (event: any) => {
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) finalText += (event.results[i][0]?.transcript ?? "") + " ";
      }
      if (finalText.trim()) {
        setProject((o) => dictationTargetRef.current === "intent" ? ({ ...o, intent: `${o.intent}${o.intent && !o.intent.endsWith(" ") ? " " : ""}${finalText.trim()}` }) : ({ ...o, writtenText: `${o.writtenText}${o.writtenText && !o.writtenText.endsWith(" ") ? " " : ""}${finalText.trim()}` }));
      }
    };
    recognition.onerror = () => { setDictating(false); toast.error("Dictation stopped. Tap Speak to try again."); };
    recognition.onend = () => setDictating(false);
    dictationRef.current = recognition;
    recognition.start();
  };

  const extractDocxText = async (file: File) => {
    const mod: any = await import("mammoth");
    const mammoth = mod.default ?? mod;
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return String(result?.value ?? "").replace(/\n{3,}/g, "\n\n").trim();
  };

  const extractPdfText = async (file: File) => {
    const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const worker: any = await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url");
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const document = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pages: string[] = [];
    try {
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        let pageText = "";
        for (const item of content.items as any[]) {
          if (typeof item?.str !== "string") continue;
          pageText += item.str;
          pageText += item.hasEOL ? "\n" : " ";
        }
        const cleaned = pageText
          .split("\n")
          .map((line) => line.replace(/[ \t]+/g, " ").trim())
          .filter(Boolean)
          .join("\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
        if (cleaned) pages.push(cleaned);
      }
    } finally {
      await document.destroy();
    }
    return pages.join("\n\n").trim();
  };

  const importDraft = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase();
    const supported = ["txt", "md", "rtf", "docx", "pdf"];
    if (!supported.includes(ext ?? "")) {
      toast.error("Upload a .docx, .pdf, .txt, .md, or .rtf file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("That file is too large. Try a document under 10 MB.");
      return;
    }
    setBusy(true);
    try {
      let text = "";
      if (ext === "docx") {
        text = await extractDocxText(file);
      } else if (ext === "pdf") {
        text = await extractPdfText(file);
        if (!text.trim()) {
          toast.error("KEEP couldn't find readable text in that PDF. If it's a scan or photo-based PDF, save it as a searchable PDF or paste the words instead.");
          return;
        }
      } else {
        text = await file.text();
        if (ext === "rtf") {
          text = text
            .replace(/\\par[d]?/g, "\n")
            .replace(/\\'[0-9a-fA-F]{2}/g, "")
            .replace(/\\[a-z]+-?\d* ?/g, "")
            .replace(/[{}]/g, "")
            .replace(/\n{3,}/g, "\n\n")
            .trim();
        }
      }
      if (!text.trim()) {
        toast.error("KEEP couldn't find readable text in that file.");
        return;
      }
      const clean = text.slice(0, 100000);
      patch({ writtenText: clean });
      setUploadedDraftName(file.name);
      setWriteInputMode("upload");
      if (dictationRef.current && dictating) dictationRef.current.stop();
      toast.success("Your writing is ready to work with.");
    } catch {
      toast.error(ext === "pdf" ? "KEEP couldn't read that PDF. Try another PDF or paste the text instead." : ext === "docx" ? "KEEP couldn't read that Word document. Try saving it again as .docx or paste the text instead." : "KEEP couldn't read that file.");
    } finally {
      setBusy(false);
    }
  };

  // ---- Final voice recording ----
  const rec = project.finalVoiceRecording;
  const isTogether = project.voiceMode === "together" && (project.contributors?.length ?? 0) > 1;
  const speakerFor = (i: number) => project.paragraphSpeakers?.[i] || project.contributors?.[i % Math.max(1,project.contributors.length)]?.id || "";
  const speakerName = (i: number) => project.contributors?.find(c => c.id === speakerFor(i))?.name || "Contributor";
  const removeMessageParagraph = async (index: number) => {
    if (deleteParagraphInFlight.current || transcriptOrderLocked(project)) return;
    const paragraph = project.messageParagraphs[index];
    if (paragraph === undefined) return;
    if (paragraph.trim() && !window.confirm(`Delete paragraph ${index + 1}? Its words will be removed from your message.`)) return;
    const signature = JSON.stringify(transcriptParts(project));
    deleteParagraphInFlight.current = true;
    setDeletingParagraph(true);
    try {
      if (usesRemoteRecording(project)) {
        if (!project.publicationId) throw new Error("Please save your Keep before deleting a paragraph.");
        const { invites } = await listRemoteInvites(project.publicationId);
        if (transcriptOrderLocked(project, invites)) {
          throw new Error("This transcript has already been shared for review or recording, so its paragraphs are locked.");
        }
      }
      const current = mediaProject.current;
      if (!mediaMounted.current || messageScreenRef.current !== "message") return;
      if (current.publicationId !== project.publicationId || JSON.stringify(transcriptParts(current)) !== signature) {
        throw new Error("Your transcript changed. Please try deleting the paragraph again.");
      }
      patch(deleteTranscriptParagraph(current, index));
      setAppliedAiOriginal(null);
      setEditingAiParagraph(null);
      setAskSuggestion(null);
      toast.success("Paragraph removed.");
    } catch (issue) {
      toast.error(issue instanceof Error ? issue.message : "Couldn't delete the paragraph. Your message is safe.");
    } finally {
      deleteParagraphInFlight.current = false;
      if (mediaMounted.current) setDeletingParagraph(false);
    }
  };
  const readyPart = (i: number) => (project.voiceParts ?? []).find(part => part.paragraphIndex === i && part.contributorId === speakerFor(i) && part.textFingerprint === (project.messageParagraphs[i] ?? "").trim() && !!part.audioId);
  const readyCount = project.messageParagraphs.filter((p,i) => p.trim() && readyPart(i)).length;
  const speakingPartCount = project.messageParagraphs.filter(p => p.trim()).length;
  const groupReady = speakingPartCount > 1 && readyCount === speakingPartCount;
  const groupSignature = project.messageParagraphs.map((p,i)=>[speakerFor(i),p.trim(),readyPart(i)?.audioId ?? ""].join("::")).join("\n");
  const giverNames = isTogether ? (project.contributors ?? []).map(c => c.name.trim()).filter(Boolean).join(" & ") : "Alex";
  const rerecordFromEditor = () => {
    setEditorPanel(null);
    setReturnToEditorAfterRecording(true);
    setHistory((h) => [...h, "editor"]);
    setScreen(isTogether ? "groupRecord" : "record");
    setGroupPartIndex(0);
    // The teleprompter now resets its own scroll when recording starts.
    // Obsolete page-level setters caused a runtime crash on Re-record.
    window.scrollTo(0, 0);
  };
  const useVoiceOnly = () => {
    recorder.disableSelfie();
    patch({ recordingVisualMode: "photos" });
  };
  const restartCurrentRecording=async()=>{
    // Only the current unsaved take is discarded. Existing saved voices remain untouched.
    recorder.cancel();
    setRecordRestartNonce(value=>value+1);
    const ok=await recorder.start({selfie:selfieSelected,countdown:true});
    if(ok===false)toast.error(selfieSelected
      ?"The camera or microphone couldn't restart. Try voice only."
      :"The microphone couldn't restart. Tap Start recording to try again.");
  };
  const startFinal = async () => {
    if (rec?.audioUrl && !rec.demo && (project.selfieVideos??[]).length && !selfieSelected &&
      !window.confirm("Re-recording your voice will remove the old synced selfie video so the words and picture stay in sync. Continue?")) return;
    const ok=await recorder.start({selfie:selfieSelected,countdown:true});
    if(ok===false)toast.error(selfieSelected?"The camera or microphone isn't available. Try voice only.":"The microphone isn't available right now.");
  };
  const saveSelfieTake = async (blob:Blob|undefined,mimeType:string|undefined,durationSec:number,partIndex:number):Promise<MediaItem|undefined> => {
    if(!blob?.size)return undefined;
    if(blob.size>40*1024*1024){toast.warning("Your voice saved, but the selfie is too large. Try a shorter clip.");return undefined;}
    const id=newId("selfie");
    if(!(await putBlob(id,blob))){toast.warning("Your voice saved, but the selfie couldn't fit on this device.");return undefined;}
    return {id,blobId:id,kind:"video",source:"upload",isSelfie:true,selfiePartIndex:partIndex,
      url:URL.createObjectURL(blob),name:partIndex===0?"Your selfie video":`Selfie · part ${partIndex+1}`,
      persisted:true,mimeType:mimeType??blob.type,videoStartSec:0,videoDurationSec:durationSec,
      displayDurationSec:durationSec};
  };


  const syncFinalCaptions = async (blob: Blob, mimeType?: string, recordedDuration = rec?.durationSec ?? 0, sourceAudioId?: string, troubleshooting = false, quiet = false, speakerHandoffs = rec?.speakerHandoffs, expectedScript = project.messageParagraphs.join(" ")) => {
    const request = ++captionSyncToken.current;
    // Checkpoints belong only to this exact saved take; never reuse timings
    // across a new recording or another person's Keep.
    const recording = sourceAudioId ?? rec?.audioUrl;
    if (!recording || captionCheckpoint.current?.recording !== recording) {
      captionCheckpoint.current = recording ? { recording, sections: new Map() } : null;
    }
    const checkpoint = captionCheckpoint.current?.sections;
    const wordsPerCue = mediaProject.current.captionWordsPerCue ?? 5;
    setCaptionTroubleshooting(troubleshooting);
    setCaptionSyncing(true);
    setCaptionSyncError(false);
    setCaptionSyncErrorMessage("");
    setCaptionSyncProgress(null);
    try {
      const prompt = expectedScript.slice(0, 700);
      const timed = await transcribeTimedAudio(blob, mimeType, prompt, (completed, total) => {
        if (request === captionSyncToken.current) setCaptionSyncProgress({completed, total});
      }, { troubleshooting, expectedScript, ...(speakerHandoffs ? {speakerHandoffs} : {}), wordsPerCue, ...(checkpoint ? { checkpoint } : {}) });
      const cues = groupTimedWords(timed.words, wordsPerCue);
      const trueDuration = timed.audioDurationSec > 0 ? timed.audioDurationSec : recordedDuration;
      if (!cues.length || captionTimingIsBroken(timed.words, cues, trueDuration)) {
        checkpoint?.clear();
        throw new Error("The combined caption timing needs another alignment pass. Use Troubleshoot captions to rebuild it from your saved voice.");
      }
      // Respect the decoded recording clock, never transcript-length estimates.
      if (request !== captionSyncToken.current) return false;
      if (captionCheckpoint.current?.recording === recording) captionCheckpoint.current = null;
      setProject((o) => sourceAudioId && o.finalVoiceRecording?.audioId !== sourceAudioId ? o : ({
        ...o,
        finalVoiceRecording: o.finalVoiceRecording && trueDuration > 0
          ? { ...o.finalVoiceRecording, durationSec: trueDuration } : o.finalVoiceRecording,
        captionTranscript: timed.transcript, captionWords: timed.words,
        captionCues: cues, captionTimingEstimated: false,
      }));
      if (timed.usedClipAlignment && !quiet) toast.success("Captions recovered using short audio-aligned phrases. Preview your Keep to check the timing.");
      return true;
    } catch (error) {
      if (request !== captionSyncToken.current) return false;
      const message = error instanceof Error ? error.message : "Caption alignment failed. Please try again.";
      setCaptionSyncError(true);
      setCaptionSyncErrorMessage(message);
      // The recovery panel contains the specific section and next action.
      // Keep the mobile toast brief so it doesn't obscure those controls.
      if (!quiet) toast.error("Caption sync couldn't complete", { description: isCaptionRecoveryScreen(screen) ? "Your voice is safe. Open caption recovery to retry." : message, duration: 3500 });
      return false;
    } finally {
      if (request === captionSyncToken.current) {
        setCaptionSyncing(false);
        setCaptionTroubleshooting(false);
        setCaptionSyncProgress(null);
      }
    }
  };

  const sandboxFixtureAllowed = typeof window !== "undefined" && window.location.origin === KEEP_QA_ORIGIN;
  const hideSandboxCaptions = () => {
    if (!sandboxFixtureAllowed) return;
    // An older caption request must not overwrite this draft or keep Done disabled.
    captionSyncToken.current++;
    captionCheckpoint.current = null;
    setCaptionSyncing(false);
    setCaptionTroubleshooting(false);
    setCaptionSyncError(false);
    setCaptionSyncErrorMessage("");
    setCaptionSyncProgress(null);
    patch({ captionStyle: "None" });
  };
  const changeCaptionStyle = (style: KeepProject["captionStyle"]) => {
    if (sandboxFixtureAllowed && style === "None") hideSandboxCaptions();
    else patch({ captionStyle: style });
  };
  const finishFinal = async (recoveredTake?: RecordingResult, preservedId?: string, syntheticFixture = false) => {
    if (syntheticFixture && !sandboxFixtureAllowed) return;
    if (voiceFinishInFlight.current) return;
    voiceFinishInFlight.current = true;
    setVoiceSaveProgress({ stage: "finalizing" });
    setVoiceWorkDuration(recoveredTake?.durationSec ?? recorder.elapsed);
    setVoiceFinalizing(true);
    try {
      const r = recoveredTake ?? await recorder.stop();
      if (!r?.blob?.size) { toast.error("No audio was captured. Please try again."); return; }
      setVoiceWorkDuration(r.durationSec);
      setVoiceSaveProgress({ stage: "saving" });
      const id = preservedId ?? newId("voice-" + project.publicationId);
      if (!(await putBlob(id, r.blob))) {
        setPendingVoice(r);
        toast.error("Your recording is still open, but device storage failed. Do not refresh. Retry saving or download the audio backup.", { duration: 12000 });
        return;
      }
      if (r.selfieBlob?.size) setVoiceSaveProgress({ stage: "savingMoments" });
      const selfie = await saveSelfieTake(r.selfieBlob, r.selfieMimeType, r.durationSec, 0);
      const audioUrl = URL.createObjectURL(r.blob);
      const selfies = selfie ? [selfie] : [];
      const updated: KeepProject = {
        ...mediaProject.current,
        stage: "recorded",
        selfieVideos: selfies,
        memories: mediaProject.current.memories.length || mediaProject.current.selfieBaseMedia?.length
          ? composeSelfieStory(personalStoryMoments(mediaProject.current).length ? personalStoryMoments(mediaProject.current) : withoutSelfieScenes(mediaProject.current.memories), selfies, r.durationSec, mediaProject.current)
          : mediaProject.current.memories,
        finalVoiceRecording: { audioId: id, audioUrl, durationSec: r.durationSec, mimeType: r.mimeType, demo: false },
        ...(syntheticFixture ? { captionStyle: "None" as const, musicVolume: 0, musicMix: 0 } : {}),
        captionTranscript: "", captionCues: [], captionWords: [], captionTimingEstimated: false,
      };
      // Durable metadata must be written in the SAME interaction as finishing
      // the voice, not only in a later React effect or debounced cloud autosave.
      setVoiceSaveProgress({ stage: "savingDraft" });
      if (!saveDraft(updated)) {
        URL.revokeObjectURL(audioUrl);
        setPendingVoice(r);
        toast.error("Your audio was captured but the draft couldn't save. Do not refresh; retry saving or download the backup.", { duration: 12000 });
        return;
      }
      setPendingVoice(null);
      setOrphanVoices(items => items.filter(item => item.id !== id));
      if (recoveryPreview?.id === id) setRecoveryPreview(null);
      if (selfieSelected && !selfie) toast.info("Your narration is saved. The optional selfie video was not available.");
      if (rec?.audioUrl && rec.audioUrl !== audioUrl) releaseUrls([rec.audioUrl]);
      // Keep the previous take available until older cloud saves have settled.
      captionSyncToken.current++;
      setProject(updated);
      go(syntheticFixture ? "storyStyle" : "recorded");
      // The account autosave immediately backs up the recorded checkpoint.
      if (!syntheticFixture) void syncFinalCaptions(r.blob, r.mimeType, r.durationSec, id, false, true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The recording couldn't be saved. Please try again.");
    } finally {
      voiceFinishInFlight.current = false;
      setVoiceFinalizing(false);
    }
  };

  const useSandboxNarration = async (file?: File) => {
    if (!sandboxFixtureAllowed || !file || !/\.wav$/i.test(file.name) || file.size > 3_000_000) return;
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      const data = await context.decodeAudioData(await file.arrayBuffer());
      if (!Number.isFinite(data.duration) || data.duration < 1 || data.duration > 45) throw Error("Use a synthetic WAV between one and 45 seconds.");
      await finishFinal({blob:file.slice(0,file.size,"audio/wav"),mimeType:"audio/wav",durationSec:data.duration},undefined,true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not read the synthetic WAV.");
    } finally {
      if (context) await context.close().catch(()=>{});
    }
  };

  const finishGroupPart = async () => {
    if (groupFinishInFlight.current) return;
    groupFinishInFlight.current = true;
    setGroupBusy(true);
    try {
      const r = await recorder.stop();
      if (!r || r.durationSec < 0.25) throw new Error("That recording was too short. Try again.");
      const index = groupPartIndex;
      const id = newId("voice-part");
      if (!(await putBlob(id,r.blob))) throw new Error("Your device could not save this recording. Please free some storage and try again.");
      const selfie=await saveSelfieTake(r.selfieBlob,r.selfieMimeType,r.durationSec,index);
      if(selfieSelected&&!selfie)toast.info("This voice part saved. The optional camera video wasn't captured.");
      const currentParts = project.voiceParts ?? [];
      const oldPart = currentParts.find(p => p.paragraphIndex === index);
      const nextParts = [...currentParts.filter(p => p.paragraphIndex !== index), {
        paragraphIndex:index, contributorId:speakerFor(index), textFingerprint:(project.messageParagraphs[index] ?? "").trim(),
        audioId:id, audioUrl:URL.createObjectURL(r.blob), durationSec:r.durationSec, mimeType:r.mimeType,
      }];
      const old = mediaProject.current;
      const updated = (()=>{
        const selfies=[...(old.selfieVideos??[]).filter(item=>item.selfiePartIndex!==index),...(selfie?[selfie]:[])];
        return {...old,stage:"groupRecord",selfieVideos:selfies,
          memories:(old.memories.length||old.selfieBaseMedia?.length)?composeSelfieStory(personalStoryMoments(old).length?personalStoryMoments(old):withoutSelfieScenes(old.memories),selfies,old.finalVoiceRecording?.durationSec??150,old):old.memories,
          voiceParts:nextParts,finalVoiceRecording:null,groupVoiceSignature:undefined,captionTranscript:"",captionCues:[],captionWords:[],captionTimingEstimated:false};
      })();
      const saved = saveDraft(updated);
      setProject(updated);
      if (!saved) toast.warning("Voice saved in this session. Keep this editor open while your draft backs up.");
      if (oldPart) releaseUrls([oldPart.audioUrl]);
      const nextIndex = project.messageParagraphs.findIndex((p,i) => p.trim() && !nextParts.some(part => part.paragraphIndex === i && part.contributorId === speakerFor(i) && part.textFingerprint === p.trim()));
      if (nextIndex >= 0) setGroupPartIndex(nextIndex);
      toast.success(nextIndex >= 0 ? "Part saved. Hand the phone to the next speaker." : "All voices recorded. Ready to bring them together.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The recording couldn't be saved.");
    } finally {
      groupFinishInFlight.current = false;
      setGroupBusy(false);
    }
  };
  const combineGroupVoices = async () => {
    if (groupFinishInFlight.current || !groupReady) return;
    groupFinishInFlight.current = true;
    setGroupBusy(true);
    setVoiceSaveProgress({ stage: "collecting", completed: 0, total: speakingPartCount });
    setVoiceWorkDuration(estimateKeepSeconds(countKeepWords(project.messageParagraphs.join(" "))));
    setVoiceFinalizing(true);
    try {
      const blobs: Blob[] = [];
      for (let i = 0; i < project.messageParagraphs.length; i++) {
        if (!project.messageParagraphs[i]?.trim()) continue;
        const part = readyPart(i);
        const blob = part?.audioId ? await getBlob(part.audioId) : null;
        if (!blob) throw new Error("A voice is missing. Please record that part again.");
        blobs.push(blob);
        setVoiceSaveProgress({ stage: "collecting", completed: blobs.length, total: speakingPartCount });
      }
      setVoiceSaveProgress({ stage: "combining" });
      const joined = await joinKeepVoiceParts(blobs);
      setVoiceWorkDuration(joined.durationSec);
      setVoiceSaveProgress({ stage: "saving" });
      if (joined.blob.size > 19 * 1024 * 1024) throw new Error("This combined message is too long. Make the parts a little shorter.");
      const id = newId("voice-" + project.publicationId);
      if (!(await putBlob(id,joined.blob))) throw new Error("Not enough device storage to save the combined recording.");
      captionSyncToken.current++;
      const old = mediaProject.current;
      const updated = {...old,stage:"recorded",
        memories:(old.memories.length||old.selfieBaseMedia?.length)?composeSelfieStory(personalStoryMoments(old).length?personalStoryMoments(old):withoutSelfieScenes(old.memories),old.selfieVideos??[],joined.durationSec,old):old.memories,
        finalVoiceRecording:{audioId:id,audioUrl:URL.createObjectURL(joined.blob),durationSec:joined.durationSec,mimeType:"audio/wav",demo:false,
          speakerHandoffs:speakerHandoffsFromParts(joined.partStarts,project.messageParagraphs.flatMap((p,i)=>p.trim()?[speakerFor(i)]:[])),
          voiceSpans:voiceSpansFromParts(joined.partStarts,project.messageParagraphs.flatMap((p,i)=>p.trim()?[speakerFor(i)]:[]),joined.durationSec)},groupVoiceSignature:groupSignature,captionTranscript:"",captionCues:[],captionWords:[],captionTimingEstimated:false};
      if (old.automaticContributorAlignment) Object.assign(updated, contributorStoryLayout(updated, personalStoryMoments(old)) ?? {});
      setVoiceSaveProgress({ stage: "savingDraft" });
      if (!saveDraft(updated)) toast.warning("The combined voice is saved in this session. Keep the editor open while backup completes.");
      setProject(updated);
      if (rec) releaseUrls([rec.audioUrl]);
      go("recorded");
      void syncFinalCaptions(joined.blob, "audio/wav", joined.durationSec, id, false, true, updated.finalVoiceRecording.speakerHandoffs);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The recordings couldn't be combined. Your individual parts are saved.");
    } finally {
      groupFinishInFlight.current = false;
      setGroupBusy(false);
      setVoiceFinalizing(false);
    }
  };

  /**
   * Bring secure, remotely uploaded per-paragraph audio into this creator's
   * local editor, then build the same narration file used for in-person groups.
   * Match contributor AND unchanged exact text to prevent mixing stale scripts.
   */
  const combineRemoteVoices = async () => {
    if(groupFinishInFlight.current || !project.publicationId || !isTogether) return;
    groupFinishInFlight.current = true;
    setGroupBusy(true);
    setVoiceSaveProgress({ stage: "collecting", completed: 0, total: speakingPartCount });
    setVoiceWorkDuration(estimateKeepSeconds(countKeepWords(project.messageParagraphs.join(" "))));
    setVoiceFinalizing(true);
    try {
      const {recordings}=await remoteOwnerDownload(project.publicationId);
      const blobs:Blob[]=[];
      const imported:KeepVoicePart[]=[];
      const reviewedParagraphs=[...project.messageParagraphs];
      for(let index=0;index<project.messageParagraphs.length;index++) {
        const paragraph=project.messageParagraphs[index]!.trim();
        if(!paragraph) continue;
        const contributorId=speakerFor(index);
        const local=readyPart(index);
        if(local) {
          const localBlob=await getBlob(local.audioId);
          if(localBlob?.size) {blobs.push(localBlob);imported.push(local);setVoiceSaveProgress({ stage: "collecting", completed: blobs.length, total: speakingPartCount });continue;}
        }
        const sourceIndex=project.independentContributions?project.contributionSourceIndexes?.[index]:index;
        const remote=recordings.find(item=>item.paragraphIndex===sourceIndex && item.contributorId===contributorId && (item.textFingerprint===paragraph || (!project.independentContributions&&project.collaborativeCreative&&item.originalText===paragraph)));
        if(!remote) throw new Error(`Still waiting for ${speakerName(index)}'s recording of part ${index+1}.`);
        const response=await fetch(remote.signedUrl,{referrerPolicy:"no-referrer"});
        if(!response.ok) throw new Error(`Couldn't download ${speakerName(index)}'s audio. Try again.`);
        const blob=await response.blob();
        if(!blob.size || blob.size>20*1024*1024)throw new Error(`The recording for part ${index+1} could not be read.`);
        const id=newId("remote-voice-part");
        if(!(await putBlob(id,blob)))throw new Error("Your device couldn't save the received audio. Please free up space and retry.");
        reviewedParagraphs[index]=remote.textFingerprint;
        imported.push({paragraphIndex:index,contributorId,textFingerprint:remote.textFingerprint,audioId:id,
          audioUrl:URL.createObjectURL(blob),durationSec:remote.durationSec,mimeType:remote.mimeType});
        blobs.push(blob);
        setVoiceSaveProgress({ stage: "collecting", completed: blobs.length, total: speakingPartCount });
      }
      if(blobs.length!==project.messageParagraphs.filter(p=>p.trim()).length)throw new Error("A speaking part is missing.");
      setVoiceSaveProgress({ stage: "combining" });
      const joined=await joinKeepVoiceParts(blobs);
      setVoiceWorkDuration(joined.durationSec);
      setVoiceSaveProgress({ stage: "saving" });
      if(joined.blob.size>19*1024*1024)throw new Error("The combined narration is too long. Shorten a part and retry.");
      const audioId=newId("voice-" + project.publicationId);
      if(!(await putBlob(audioId,joined.blob)))throw new Error("Not enough device storage for the combined narration.");
      const signature=reviewedParagraphs.map((p,i)=>{
        const part=imported.find(item=>item.paragraphIndex===i && item.contributorId===speakerFor(i) && item.textFingerprint===p.trim());
        return [speakerFor(i),p.trim(),part?.audioId??""].join("::");
      }).join("\n");
      captionSyncToken.current++;
      const oldFinal=project.finalVoiceRecording;
      const old = mediaProject.current;
      const updated = {...old,stage:"recorded",messageParagraphs:reviewedParagraphs,voiceParts:imported,groupVoiceSignature:signature,
        memories:(old.memories.length||old.selfieBaseMedia?.length)?composeSelfieStory(personalStoryMoments(old).length?personalStoryMoments(old):withoutSelfieScenes(old.memories),old.selfieVideos??[],joined.durationSec,old):old.memories,
        finalVoiceRecording:{audioId,audioUrl:URL.createObjectURL(joined.blob),
          durationSec:joined.durationSec,mimeType:"audio/wav",demo:false,
          speakerHandoffs:speakerHandoffsFromParts(joined.partStarts,reviewedParagraphs.flatMap((p,i)=>p.trim()?[speakerFor(i)]:[])),
          voiceSpans:voiceSpansFromParts(joined.partStarts,reviewedParagraphs.flatMap((p,i)=>p.trim()?[speakerFor(i)]:[]),joined.durationSec)},
        captionTranscript:"",captionCues:[],captionWords:[],captionTimingEstimated:false};
      if (old.automaticContributorAlignment) Object.assign(updated, contributorStoryLayout(updated, personalStoryMoments(old)) ?? {});
      setVoiceSaveProgress({ stage: "savingDraft" });
      if (!saveDraft(updated)) toast.warning("The combined voice is saved in this session. Keep the editor open while backup completes.");
      setProject(updated);
      if(oldFinal?.audioUrl)releaseUrls([oldFinal.audioUrl]);
      toast.success("All voices are together. Keep balanced every speaker's audio.");
      go("recorded");
      void syncFinalCaptions(joined.blob,"audio/wav",joined.durationSec,audioId,false,true,updated.finalVoiceRecording.speakerHandoffs,reviewedParagraphs.join(" "));
    }catch(issue){
      toast.error(issue instanceof Error?issue.message:"Couldn't combine the received audio. All recordings are still safely saved.");
    }finally{groupFinishInFlight.current = false;setGroupBusy(false);setVoiceFinalizing(false);}
  };

  // Individual voice edits always use the saved, unmodified master and exact
  // paragraph boundaries. Older Keeps derive those boundaries from their
  // original takes, not from caption or text-duration estimates.
  const prepareIndividualVoice = async () => {
    if (!rec?.audioId || rec.demo || !isTogether || !groupReady || project.groupVoiceSignature !== groupSignature)
      throw new Error("The original speaker recordings must be restored before adjusting individual voices.");
    if (project.restoreIncomplete) throw new Error("Finish restoring your saved voice recordings first.");
    const sourceId = rec.originalAudioId ?? rec.audioId;
    const original = await loadSavedVoiceForCaptionSync(sourceId);
    const duration = await individualVoiceDuration(original);
    let spans = rec.voiceSpans;
    if (!spans?.length) {
      const parts: Blob[] = [];
      const speakerIds: string[] = [];
      for (let i = 0; i < project.messageParagraphs.length; i++) {
        if (!project.messageParagraphs[i]?.trim()) continue;
        const part = readyPart(i);
        if (!part) throw new Error("A saved contributor recording is missing.");
        parts.push(await loadSavedVoiceForCaptionSync(part.audioId));
        speakerIds.push(part.contributorId);
      }
      const joined = await joinKeepVoiceParts(parts);
      const handoffs = speakerHandoffsFromParts(joined.partStarts, speakerIds);
      if (Math.abs(joined.durationSec - duration) > 1 / 24000 ||
          (rec.speakerHandoffs?.length && (rec.speakerHandoffs.length !== handoffs.length || rec.speakerHandoffs.some((t,i) => Math.abs(t - handoffs[i]!) > 1 / 24000)))) {
        throw new Error("The exact speaker boundaries of this older recording could not be verified. Your original voice is unchanged.");
      }
      spans = voiceSpansFromParts(joined.partStarts, speakerIds, duration);
    }
    if (mediaProject.current.publicationId !== project.publicationId || mediaProject.current.finalVoiceRecording?.audioId !== rec.audioId)
      throw new Error("This Keep changed. Reopen the voice adjustments and try again.");
    return { original, sourceId, spans };
  };
  const applyIndividualVoice = async (contributorId: string, settings: IndividualVoiceSettings) => {
    if (redoInFlight.current || captionSyncing || publishingLock.current || !rec?.audioId) throw new Error("Wait until the current save or caption sync finishes.");
    const { original, sourceId, spans } = await prepareIndividualVoice();
    const current = sourceId === rec.audioId ? original : await loadSavedVoiceForCaptionSync(rec.audioId);
    const normalized = normalizeIndividualVoice(settings);
    const enhanced = await enhanceIndividualVoice(current, original, spans, contributorId, normalized);
    if (!(await putBlob(sourceId, original))) throw new Error("The original voice could not be backed up. No edits were saved.");
    const id = newId("voice-enhanced-" + project.publicationId);
    if (!(await putBlob(id, enhanced))) throw new Error("Not enough device storage to save these adjustments. The original is safe.");
    const latest = mediaProject.current;
    if (!mediaMounted.current || latest.publicationId !== project.publicationId || latest.finalVoiceRecording?.audioId !== rec.audioId || publishingLock.current) {
      void deleteBlobs([id]);
      throw new Error("This Keep changed during the adjustment. No edits were saved.");
    }
    const updated = { ...latest, finalVoiceRecording: { ...latest.finalVoiceRecording,
      audioId: id, audioUrl: URL.createObjectURL(enhanced), mimeType: "audio/wav",
      originalAudioId: sourceId, voiceSpans: spans,
      individualVoiceSettings: { ...latest.finalVoiceRecording.individualVoiceSettings, [contributorId]: normalized }
    }};
    // Never re-transcribe just because sound quality changed. Every PCM frame
    // and all caption/scene timestamps are preserved; a new audio identity
    // triggers the ordinary publish/render revision when the creator saves.
    setProject(updated);
    if (!saveDraft(updated)) toast.warning("Voice adjusted in this session. Keep the editor open until your draft is backed up.");
    releaseUrls([latest.finalVoiceRecording.audioUrl]);
    toast.success("Individual voice adjusted. The other voices and captions are unchanged.");
  };

  // Completed replacement requests are staged on the server. Import only
  // when the exact saved draft is idle, and only once per request.
  const redoReady = hydrated && !viewingDemo && screen==="editor" && isTogether && project.voiceRecordingLocation==="remote" &&
    !!project.publicationId && !!rec?.audioId && groupReady && project.groupVoiceSignature===groupSignature &&
    !project.restoreIncomplete && cloudSyncAllowed && !editorPlaying && !captionSyncing && !publishing && !busy && !editorQualityOpen && !repairRunning;
  const redoReadyRef=useRef(false);
  redoReadyRef.current=redoReady;
  const requestRedo=async(contributorId:string)=>{
    if(!redoReadyRef.current||redoInFlight.current)throw new Error("Pause playback and wait for the Keep to finish saving.");
    const latest=mediaProject.current;
    const session=await activeKeepSession();
    if(!session||!latest.publicationId)throw new Error("Sign in and save your Keep first.");
    await saveCloudDraft(latest,session);
    if(mediaProject.current!==latest)throw new Error("The Keep changed while saving. Please try again.");
    return createRedo(latest.publicationId,contributorId);
  };
  const checkVoiceRedos=async(manual=false)=>{
    if(!redoReadyRef.current||redoInFlight.current||publishingLock.current||repairInFlight.current)return;
    const snapshot=mediaProject.current;
    if(!snapshot.publicationId||!snapshot.finalVoiceRecording?.audioId)return;
    redoInFlight.current=true;
    const createdIds:string[]=[];
    const urls:string[]=[];
    let committed=false;
    let requestId="";
    try {
      const {requests}=await redoStatus(snapshot.publicationId);
      const pending=requests.find(r=>r.completed&&snapshot.appliedVoiceRedos?.[r.contributorId]!==r.id);
      if(!pending||!redoReadyRef.current||mediaProject.current!==snapshot)return;
      requestId=pending.id;
      setRedoImporting(true);
      const {recordings}=await downloadRedo(snapshot.publicationId,pending.id);
      verifyRedoParts(snapshot,pending.contributorId,recordings);
      const {original,sourceId,spans}=await prepareIndividualVoice();
      const current=sourceId===snapshot.finalVoiceRecording.audioId?original:await loadSavedVoiceForCaptionSync(snapshot.finalVoiceRecording.audioId);
      const indexes=snapshot.messageParagraphs.flatMap((p,i)=>p.trim()?[i]:[]);
      if(indexes.length!==spans.length||spans.some((span,i)=>span.contributorId!==speakerFor(indexes[i]!)))throw new Error("The original speaker boundaries could not be verified.");
      const replacements=new Map<number,Blob>();
      const parts=[...(snapshot.voiceParts??[])];
      for(const take of recordings){
        const response=await fetch(take.signedUrl,{referrerPolicy:"no-referrer"});
        if(!response.ok)throw new Error("Couldn't download the replacement voice. Try again.");
        const blob=await response.blob();
        if(!blob.size||blob.size>20*1024*1024)throw new Error("The replacement recording could not be read.");
        const joined=await joinKeepVoiceParts([blob]);
        const partIndex=indexes.indexOf(take.index);
        if(partIndex<0)throw new Error("The transcript changed. Send a new recording link.");
        replacements.set(partIndex,joined.blob);
        const audioId=newId("remote-redo-part");
        if(!await putBlob(audioId,blob))throw new Error("Not enough device storage for the new voice.");
        createdIds.push(audioId);
        const audioUrl=URL.createObjectURL(blob);urls.push(audioUrl);
        const part=parts.findIndex(p=>p.paragraphIndex===take.index&&p.contributorId===take.contributorId&&p.audioId===take.originalAudioId);
        if(part<0)throw new Error("The original recording changed.");
        parts[part]={...parts[part]!,audioId,audioUrl,durationSec:joined.durationSec,mimeType:take.mimeType};
      }
      const result=await replaceVoiceParts(current,original,spans,replacements);
      const originalAudioId=newId("voice-redo-original"), audioId=newId("voice-redo");
      createdIds.push(originalAudioId,audioId);
      if(!await putBlob(originalAudioId,result.original)||!await putBlob(audioId,result.edited))throw new Error("Not enough device storage for the new voice.");
      if(!mediaMounted.current||!redoReadyRef.current||mediaProject.current!==snapshot||publishingLock.current)return;
      const audioUrl=URL.createObjectURL(result.edited);urls.push(audioUrl);
      const individualVoiceSettings={...snapshot.finalVoiceRecording.individualVoiceSettings};
      // A fresh take should start clean; keep every other speaker's adjustments.
      delete individualVoiceSettings[pending.contributorId];
      const speakerHandoffs=speakerHandoffsFromParts(result.spans.map(span=>span.start),result.spans.map(span=>span.contributorId));
      const signature=snapshot.messageParagraphs.map((p,i)=>[speakerFor(i),p.trim(),parts.find(part=>part.paragraphIndex===i&&part.contributorId===speakerFor(i)&&part.textFingerprint===p.trim())?.audioId??""].join("::")).join("\n");
      const updated:KeepProject={...snapshot,voiceParts:parts,groupVoiceSignature:signature,
        appliedVoiceRedos:{...snapshot.appliedVoiceRedos,[pending.contributorId]:pending.id},
        finalVoiceRecording:{audioId,audioUrl,originalAudioId,durationSec:result.durationSec,mimeType:"audio/wav",demo:false,voiceSpans:result.spans,speakerHandoffs,individualVoiceSettings},
        captionTranscript:"",captionCues:[],captionWords:[],captionTimingEstimated:false};
      if(snapshot.automaticContributorAlignment)Object.assign(updated,contributorStoryLayout(updated,personalStoryMoments(snapshot))??{});
      // No stale caption/scene undo snapshots may be replayed onto the new clock.
      undoPast.current=[];undoFuture.current=[];undoLast.current=null;setUndoVersion(v=>v+1);
      captionSyncToken.current++;
      setEditorPlaying(false);
      setProject(updated);
      committed=true;
      if(!saveDraft(updated))toast.warning("Your new voice is saved on this device. Keep this editor open until backup completes.");
      releaseUrls([snapshot.finalVoiceRecording.audioUrl,...(snapshot.voiceParts??[]).filter(p=>p.contributorId===pending.contributorId).map(p=>p.audioUrl)]);
      redoErrorRef.current="";
      toast.success(`${pending.contributorName}'s new recording is in your Keep. Re-syncing captions…`);
      await syncFinalCaptions(result.edited,"audio/wav",result.durationSec,audioId,false,false,speakerHandoffs,snapshot.messageParagraphs.join(" "));
    }catch(e){
      const message=e instanceof Error?e.message:"Couldn't import the replacement recording.";
      if(manual)throw e;
      if(requestId&&redoErrorRef.current!==requestId+message){redoErrorRef.current=requestId+message;toast.error(message);}
    }finally{
      if(!committed){urls.forEach(url=>URL.revokeObjectURL(url));void deleteBlobs(createdIds);}
      redoInFlight.current=false;setRedoImporting(false);
    }
  };
  const checkRedoRef=useRef(checkVoiceRedos);
  checkRedoRef.current=checkVoiceRedos;
  useEffect(()=>{
    if(!redoReady)return;
    const poll=()=>{if(document.visibilityState!=="hidden")void checkRedoRef.current();};
    poll();
    const timer=window.setInterval(poll,12000);
    window.addEventListener("focus",poll);document.addEventListener("visibilitychange",poll);
    return()=>{window.clearInterval(timer);window.removeEventListener("focus",poll);document.removeEventListener("visibilitychange",poll);};
  },[redoReady,project.publicationId]);

  const retryCaptionSync = async (troubleshooting = false): Promise<boolean> => {
    const rec = mediaProject.current.finalVoiceRecording;
    if (!rec || rec.demo || (!rec.audioId && !rec.audioUrl)) {
      toast.error("This Keep has no saved voice recording to re-sync.");
      return false;
    }
    if (captionSyncing || captionRetryInFlight.current) {
      toast.info("Your captions are already being synchronized.");
      return false;
    }
    troubleshooting = troubleshooting || captionSyncError;
    captionRetryInFlight.current = true;
    setCaptionTroubleshooting(troubleshooting);
    setCaptionSyncing(true);
    setCaptionSyncError(false);
    setCaptionSyncErrorMessage("");
    setCaptionSyncProgress(null);
    try {
      // The saved draft may contain the original voice ID but no temporary
      // browser URL after a slow iPhone cloud restore. Use the private backup.
      let blob: Blob | undefined;
      if (rec.audioId) blob = await loadSavedVoiceForCaptionSync(rec.audioId, rec.audioUrl);
      else if (rec.audioUrl) {
        const response = await fetch(rec.audioUrl);
        if (!response.ok) throw new Error("Your recorded voice could not be opened.");
        blob = await response.blob();
      }
      if (!blob?.size) throw new Error("Your recorded voice is unavailable. Try reopening your saved Keep.");
      if (rec.audioId && !rec.audioUrl) {
        const restoredUrl = URL.createObjectURL(blob);
        setProject(old => old.finalVoiceRecording && old.finalVoiceRecording.audioId === rec.audioId
          ? { ...old, finalVoiceRecording: { ...old.finalVoiceRecording, audioUrl: restoredUrl } }
          : old);
      }
      return await syncFinalCaptions(blob, rec.mimeType || blob.type, rec.durationSec, rec.audioId, troubleshooting, screen === "recorded");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Your voice recording couldn't be recovered.";
      setCaptionSyncError(true);
      setCaptionSyncErrorMessage(message);
      if (screen !== "recorded") toast.error("Couldn't re-sync captions", { description: message, duration: 9000 });
      return false;
    } finally {
      captionRetryInFlight.current = false;
      setCaptionSyncing(false);
      setCaptionTroubleshooting(false);
    }
  };
  const resyncCaptionsFromVoice = async (troubleshooting = false) => {
    // The editor presents a reliable inline confirmation on iPhone.
    setEditorPlaying(false);
    cancelEditorIntro();
    clearEditorOutro();
    editorAudioRef.current?.pause();
    stopMusicSample();
    setMusicSampling("");
    await editorMixRef.current?.pause().catch(() => undefined);
    const synced = await retryCaptionSync(troubleshooting);
    if (synced) {
      seekEditor(0);
      setPublishError(old => /caption/i.test(old) ? "" : old);
      toast.success("Captions re-synced to your saved voice. Preview them before publishing.");
    }
  };
  useEffect(() => {
    if (screen === "editor" && captionSyncing) {
      setEditorPlaying(false);
      cancelEditorIntro();
      clearEditorOutro();
      editorAudioRef.current?.pause();
      void editorMixRef.current?.pause();
    }
  }, [screen, captionSyncing]);
  useEffect(() => {
    if (screen !== "editor" && screen !== "recorded") return;
    if (project.captionStyle === "None" || (screen === "editor" && finalCaptionTakeChecked.current && finalCaptionTakeChecked.current === (rec?.audioId || rec?.audioUrl))) return;
    if (sandboxFixtureAllowed && project.captionStyle === "None") {
      if (screen === "recorded" && rec?.audioUrl && !rec.demo) setScreen("storyStyle");
      return;
    }
    if (repairInFlight.current || !rec?.audioUrl || rec.demo || project.captionCues.length || captionSyncing || captionSyncError) return;
    void retryCaptionSync();
  }, [screen, project.captionStyle, rec?.audioId, rec?.audioUrl, rec?.demo, project.captionCues.length, project.captionStyle, sandboxFixtureAllowed, captionSyncing, captionSyncError]);

  // Recover previously saved Keeps that contain broken timestamp metadata.
  // The original voice blob and caption text are left untouched.
  useEffect(() => {
    if (repairInFlight.current || !hydrated || !project.active || !rec?.durationSec || rec.demo || !project.captionCues.length || project.captionTimingEstimated) return;
    const corrected = recoverCaptionTiming(project.captionWords ?? [], project.captionCues, rec.durationSec);
    if (!corrected.repaired) return;
    setProject((old) => ({
      ...old,
      captionWords: corrected.words,
      captionCues: corrected.cues,
      captionTimingEstimated: true,
    }));
    toast.info("We repaired gaps in your saved caption timing. Your recording and words are unchanged.");
  }, [hydrated, project.active, project.captionWords, project.captionCues, project.captionTimingEstimated, rec?.durationSec, rec?.demo]);

  const useDemoRecording = () => {
    if (rec) { releaseUrls([rec.audioUrl]); if (rec.audioId) void deleteBlobs([rec.audioId]); }
    patch({ finalVoiceRecording: { durationSec: 150, demo: true }, captionTranscript: "", captionCues: [], captionWords: [] });
    go("recorded");
  };
  // ---- Memories ----
  const [styleTouched, setStyleTouched] = useState(false);
  const photoCount = personalMedia.filter(m => m.kind === "image").length;
  const videoCount = personalMedia.filter(m => m.kind === "video").length;
  // Narration-first photo guidance: use the real voice recording when available,
  // otherwise estimate speaking time from the current message at a brisk reading pace.
  const narrationWordCount = countKeepWords(project.messageParagraphs.join(" "));
  const estimatedNarrationSec = narrationWordCount ? estimateKeepSeconds(narrationWordCount) : 0;
  const recordedNarrationSec = rec && !rec.demo && rec.durationSec > 0 ? rec.durationSec : 0;
  const guidanceSeconds = recordedNarrationSec || estimatedNarrationSec;
  const momentContributorCount = isTogether ? project.contributors!.length : 1;
  const {min:minRecommendedMoments,max:maxRecommendedMoments,ideal:idealRecommendedMoments,perPerson:recommendedPerContributor}=keepMomentGuide(guidanceSeconds, momentContributorCount, tier, project.openingMessage);
  const narrationLengthText = guidanceSeconds ? (guidanceSeconds < 60 ? `${Math.round(guidanceSeconds)} seconds` : `${Math.floor(guidanceSeconds / 60)} min${Math.round(guidanceSeconds % 60) ? ` ${Math.round(guidanceSeconds % 60)} sec` : ""}`) : "";

  const suggestedStyle = recommendedStyle(personalMedia.length, rec?.durationSec ?? 150);
  const chosenStyle = styleTouched ? (project.creationStyle ?? "memories") : personalMedia.length ? "memories" : suggestedStyle;
  const recoverMomentContributors = async (latest: KeepProject, moments: MediaItem[]) => {
    if (!latest.publicationId || !moments.some(m => m.remoteMediaId && m.contributorId === undefined)) return moments;
    const response = await listRemoteMedia(latest.publicationId);
    const ids = new Map(response.media.map(m => [m.id, m.contributorId]));
    return moments.map(m => m.contributorId === undefined && m.remoteMediaId && ids.has(m.remoteMediaId)
      ? {...m, contributorId:ids.get(m.remoteMediaId)} : m);
  };
  const realignContributorPhotos = async (assignmentSaved = false) => {
    const latest = mediaProject.current;
    setEditorPlaying(false); editorAudioRef.current?.pause();
    try {
      const moments = await recoverMomentContributors(latest, personalStoryMoments(latest));
      if (mediaProject.current !== latest) { toast.info(assignmentSaved ? "Assignment saved. The Keep changed; reopen Assign photos & videos to align again." : "The Keep changed. Reopen Assign photos & videos to align again."); return; }
      const layout = contributorStoryLayout(latest, moments);
      if (!layout) { toast.info(assignmentSaved ? "Assignment saved. Speaker timing is unavailable, so your order is unchanged." : "Couldn't find reliable speaker timing for these moments. Your order is unchanged."); return; }
      patch({...layout,creativePrepared:true});
      seekEditor(0, true); setFrame(0);
      const omitted = layout.selfieBaseMedia.filter(item => item.excludedFromAutoFilm).length;
      toast.success(omitted ? `Photos aligned. ${omitted} extra ${omitted === 1 ? "moment is" : "moments are"} saved outside the film.` : "Photos aligned to each contributor's voice.");
    } catch { toast.error(assignmentSaved ? "Assignment saved, but we couldn't retrieve contributor details to align the film." : "Couldn't retrieve contributor details. Your photo order is unchanged."); }
  };
  const assignContributorPhotos = (ids: string[], contributorId: string, align: boolean) => {
    setEditorPlaying(false);
    editorAudioRef.current?.pause();
    // Commit by ID before alignment, so even excluded uploads and remote
    // imports retain the new attribution through autosave and recovery.
    flushSync(() => setProject(old => assignStoryMoments(old, ids, contributorId)));
    if (align) void realignContributorPhotos(true);
  };
  const [finishingCaptionCheck, setFinishingCaptionCheck] = useState(false);
  const finalCaptionTakeChecked = useRef("");
  const createStory = async () => {
    if (sharedPreviewPending || sharedPreviewNotice) return;
    const latest = mediaProject.current;
    let moments = personalStoryMoments(latest);
    if (latest.restoreIncomplete || missingReviewedMoments(latest, moments).length || moments.some(item => !item.url)) {
      toast.error("Some of your reviewed photos or videos are missing. Restore or re-add them before building your Keep.");
      go("memories");
      return;
    }
    if (latest.voiceMode === "together") {
      try { moments = await recoverMomentContributors(latest, moments); }
      catch { toast.info("Contributor details are unavailable. Use Assign photos & videos later in the editor."); }
      if (mediaProject.current !== latest) return;
    }
    const story = prepareKeepStory(latest, moments, chosenStyle);
    if (Object.keys(story).length) patch(story);
    setFrame(0);
    setEditorPosition(0);
    setEditorPlaying(false);
    setEditorPanel(null);
    setEditorExpanded(false);
    setGeneration(0);
    setFinishingCaptionCheck(aiReady && !captionSyncing && needsFinalCaptionAlignment(latest));
    go("generating");
  };
  const frames = project.memories;
  const shown = frames.length ? frames : sampleMemories();
  const selected = shown[frame % shown.length];
  const nextEditorMoment = shown[(frame % shown.length) + 1];
  const activeTransitionPreview = photoTransitionPreview && screen === "editor" && editorPanel === "Memories" && !editorPlaying &&
    selected?.id === photoTransitionPreview.fromId && selected.url === photoTransitionPreview.fromUrl &&
    nextEditorMoment?.id === photoTransitionPreview.toId && nextEditorMoment.url === photoTransitionPreview.toUrl &&
    (selected.transition ?? "dissolve") === photoTransitionPreview.transition ? photoTransitionPreview : null;
  // Cancel a local animation if the moment, film, or editor changes. Never
  // advance the real narration clock or selected thumbnail for this preview.
  useEffect(() => {
    if (photoTransitionPreview && !activeTransitionPreview) setPhotoTransitionPreview(null);
  }, [photoTransitionPreview, activeTransitionPreview]);
  const photoDrag = useRef<{ x: number; y: number; focusX: number; focusY: number; width: number; height: number } | null>(null);
  const updateSelectedMoment = (changes: Partial<MediaItem>) => setProject((prev) => {
    const moments = prev.memories.length ? prev.memories : sampleMemories();
    const target=moments[frame % moments.length];
    if(!target || target.isSelfie)return prev;
    return {
      ...prev,
      ...(changes.contributorId !== undefined ? {automaticContributorAlignment:false} : {}),
      memories:moments.map((m,i)=>i===frame % moments.length?{...m,...changes}:m),
      selfieBaseMedia:(prev.selfieBaseMedia??[]).map(m=>m.id===target.id?{...m,...changes}:m)
    };
  });
  const previewPhotoTransition = (transition: PhotoTransition) => {
    if (!selected || selected.isSelfie || !nextEditorMoment) return;
    setEditorPlaying(false);
    cancelEditorIntro();
    clearEditorOutro();
    editorAudioRef.current?.pause();
    void editorMixRef.current?.pause().catch(() => undefined);
    stopMusicSample();
    stopVoiceSample();
    setMusicSampling("");
    // Replay the active choice too, without creating an unnecessary edit.
    if ((selected.transition ?? "dissolve") !== transition) updateSelectedMoment({ transition });
    setPhotoTransitionPreview({
      id: ++transitionPreviewSequence.current, fromId: selected.id, toId: nextEditorMoment.id,
      fromUrl: selected.url, toUrl: nextEditorMoment.url, transition,
    });
  };
  // Stable IDs are assigned before processing. A closed tab can restore the
  // complete selection from IndexedDB and skip items already in its draft.
  const hasImported = (p: KeepProject, id: string) =>
    [...p.memories, ...(p.selfieBaseMedia ?? [])].some(m => m.id === id);
  const processPendingMoments = async (batch: PendingMomentBatch) => {
    const total = batch.files.length;
    let processed = 0;
    let added = 0;
    let optimizedPhotoCount = 0;
    let originalPhotoBytes = 0;
    let optimizedPhotoBytes = 0;
    const skipped: string[] = [];
    const rejected: string[] = [];
    const current = () => mediaMounted.current && mediaProject.current.publicationId === batch.keepId &&
      (mediaProject.current.draftOwnerId ?? "") === batch.owner && !mediaProject.current.restoreIncomplete;
    const update = (detail?: string) => {
      if (current()) setMediaImport({ total, completed: processed, detail, deviceBackedUp: true });
    };
    for (const entry of batch.files) {
      if (!current()) return;
      if (hasImported(mediaProject.current, entry.id)) {
        if (!hasImported(loadDraft(batch.keepId) ?? newProject(), entry.id) && !saveDraft(mediaProject.current))
          throw new Error("Your selected originals are backed up. Retry to finish saving the draft.");
        processed++; update(); continue;
      }
      const blob = await getBlob(entry.id);
      if (!blob?.size) throw new Error("A selected file could not be recovered from device storage. Please retry.");
      const f = new File([blob], entry.name, { type: entry.type || blob.type });
      const kind = isKeepVideoFile(f) ? "video" as const : "image" as const;
      let displayDurationSec = 7;
      let videoDurationSec: number | undefined;
      let optimizedPhoto: Blob | null = null;
      try {
        if (kind === "video") {
          // Count against the latest durable project, including earlier files
          // recovered from this batch, but not the moment being replaced.
          const p = mediaProject.current;
          const base = p.selfieBaseMedia?.length ? p.selfieBaseMedia : withoutSelfieScenes(p.memories);
          if (!remainingKeepVideos(base.filter(item => item.id !== batch.replacementId))) throw new Error(KEEP_VIDEO_LIMIT_MESSAGE);
          if (f.size > KEEP_VIDEO_MAX_SOURCE_BYTES) throw new Error("This source video is very large. Please trim the clip in Photos without reducing its resolution.");
          update("Checking video length…");
          let seconds: number;
          try { seconds = await readKeepVideoDuration(f); }
          catch { throw new Error("Couldn't read this video's length. Try an MP4 or MOV clip."); }
          if (!Number.isFinite(seconds) || seconds <= 0) throw new Error("Couldn't read this video's length.");
          displayDurationSec = Math.min(KEEP_VIDEO_MAX_SECONDS, seconds);
          videoDurationSec = seconds;
          const issue = checkKeepVideo(f.size, seconds);
          if (issue) throw new Error(issue);
        } else if (shouldOptimizeKeepPhoto(f)) {
          update("Optimizing photo without losing detail…");
          // Optimization is optional. The original is already safely stored.
          optimizedPhoto = await optimizeKeepPhoto(f, { name: f.name });
        }
      } catch (issue) {
        skipped.push(f.name + ": " + (issue instanceof Error ? issue.message : "This file could not be added."));
        rejected.push(entry.id, keepOptimizedPhotoId(entry.id));
        processed++; update();
        continue;
      }
      if (!current()) return;
      const optimizedSaved = optimizedPhoto ? await putBlob(keepOptimizedPhotoId(entry.id), optimizedPhoto) : false;
      if (!current()) return;
      if (optimizedSaved && optimizedPhoto) {
        optimizedPhotoCount++;
        originalPhotoBytes += f.size;
        optimizedPhotoBytes += optimizedPhoto.size;
      }
      const item: MediaItem = {
        id: entry.id, kind, source: "upload", url: URL.createObjectURL(optimizedSaved && optimizedPhoto ? optimizedPhoto : blob),
        name: f.name, mimeType: f.type, persisted: true, displayDurationSec,
        ...(videoDurationSec !== undefined ? {videoDurationSec, ...(videoDurationSec <= KEEP_VIDEO_MAX_SECONDS ? {videoStartSec: 0, videoEndSec: videoDurationSec} : {})} : {}),
      };
      // Checkpoint the item before progressing to the next file. flushSync lets
      // the existing autosave layout effect persist the exact current project.
      flushSync(() => setProject(old => {
        if (hasImported(old, item.id)) return old;
        const base = old.selfieBaseMedia?.length ? old.selfieBaseMedia : withoutSelfieScenes(old.memories);
        if (batch.replacementId === undefined) {
          const existing = personalStoryMoments(old);
          const nextBase = [...existing, {...item, ...(old.voiceMode === "together" && old.voiceRecordingLocation === "remote" ? {contributorId:old.contributors?.[0]?.id} : {})}];
          const savedOutsideFilm = stagePreparedMedia(old, nextBase);
          if (savedOutsideFilm) return {...old,...savedOutsideFilm};
          const layout = old.automaticContributorAlignment ? contributorStoryLayout(old, nextBase) : undefined;
          return {...old, creationStyle:"memories", ...(layout ?? {memories:composeSelfieStory(nextBase,old.selfieVideos??[],old.finalVoiceRecording?.durationSec??150,old),selfieBaseMedia:nextBase})};
        }
        const scenes = old.memories.length ? old.memories : sampleMemories();
        const target = scenes.find(moment => moment.id === batch.replacementId);
        if (!target || target.isSelfie) return old;
        const keepAuthoredTiming=old.creativePrepared && old.automaticContributorAlignment===false;
        const replacement = {...item, contributorId:target.contributorId, displayDurationSec:keepAuthoredTiming ? target.displayDurationSec??7 : item.kind === "video" ? item.displayDurationSec : target.displayDurationSec??7,
          focusX:target.focusX,focusY:target.focusY,zoom:target.zoom,motion:target.motion,transition:target.transition};
        const nextBase = base.map(moment => moment.id === batch.replacementId ? replacement : moment);
        return {...old,automaticContributorAlignment:false,selfieBaseMedia:nextBase,
          memories:!keepAuthoredTiming&&(old.selfieVideos??[]).length ? composeSelfieStory(nextBase,old.selfieVideos??[],old.finalVoiceRecording?.durationSec??150,old)
            : scenes.map(moment => moment.id === batch.replacementId ? replacement : moment),
          readMemoryOrder:old.readMemoryOrder.map(id => id === batch.replacementId ? replacement.id : id)};
      }));
      if (!hasImported(mediaProject.current, item.id)) {
        releaseUrls([item.url]);
        rejected.push(item.id, keepOptimizedPhotoId(item.id));
        skipped.push("The moment you selected to replace has changed.");
      } else {
        if (!hasImported(loadDraft(batch.keepId) ?? newProject(), item.id) &&
            !saveDraft(mediaProject.current)) {
          throw new Error("The selected originals are backed up, but the draft could not be saved. Free some browser storage and retry.");
        }
        added++;
      }
      processed++; update();
      // Yield without depending on animation frames (which stop in background).
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    if (!current()) return;
    // Verify the exact project is durable before removing the recovery manifest.
    const saved = loadDraft(batch.keepId);
    if (!saved || batch.files.some(entry => !rejected.includes(entry.id) && !hasImported(saved, entry.id))) {
      throw new Error("Your selected originals are backed up. Retry to finish saving the draft.");
    }
    if (!await finishPendingMoments(batch, rejected)) throw new Error("Your moments are saved. Retry to finish clearing the recovery queue.");
    if (!current()) return;
    if (screen === "editor" && (mediaProject.current.selfieBaseMedia?.length ? mediaProject.current.selfieBaseMedia : mediaProject.current.memories)
      .some(item => !item.stagedForFilm && batch.files.some(entry => entry.id === item.id) && needsKeepVideoTrim(item))) {
      beginFramingReview("editor");
    }
    if (added) {
      const stagedForFilm=personalStoryMoments(mediaProject.current).some(item=>item.stagedForFilm && batch.files.some(entry=>entry.id===item.id));
      toast.success(stagedForFilm ? "Moments saved without changing your timing. Open Photos to place them." : batch.replacementId ? "Moment updated" : `${added} ${added === 1 ? "moment" : "moments"} added`);
    }
    if (optimizedPhotoCount) toast.success(`${optimizedPhotoCount} ${optimizedPhotoCount === 1 ? "photo" : "photos"} optimized — ${keepPhotoSavings(originalPhotoBytes, optimizedPhotoBytes)}% less image data, originals preserved.`, {duration:5500});
    if (skipped.length) {
      setHelpMediaFailures(n=>n+1);
      toast.error(skipped.length === 1 ? skipped[0]! : `${skipped.length} files skipped. ${skipped[0]}`, {duration:8000});
    } else setHelpMediaFailures(0);
  };

  const runMomentImport = async (selection?: {batch: PendingMomentBatch; files: File[]}) => {
    const p = mediaProject.current;
    if (mediaImportLock.current || !p.active || p.restoreIncomplete || !p.publicationId || !p.draftOwnerId) return;
    // A phone's file picker may dispatch focus just before its change event.
    // A read-only recovery probe must not steal the import lock from that event.
    const next = selection ?? unsavedSelection.current;
    let batch: PendingMomentBatch | null = null;
    let ownsBusy = false;
    let ownsLock = false;
    if (next) { mediaImportLock.current = true; ownsLock = true; }
    try {
      batch = await loadPendingMoments(p.draftOwnerId, p.publicationId);
      if (!mediaMounted.current || mediaProject.current.publicationId !== p.publicationId) return;
      if (!ownsLock) {
        if (!batch || mediaImportLock.current) return;
        mediaImportLock.current = true; ownsLock = true;
      }
      if (batch && selection) toast.info("Finishing your previous selection first. You can add more when it is saved.");
      if (!batch && next && next.batch.keepId === p.publicationId && next.batch.owner === p.draftOwnerId) {
        unsavedSelection.current = next;
        ownsBusy = true;
        setBusy(true);
        setMediaImport({total:next.files.length, completed:0, detail:"Safely backing up your selected originals…"});
        if (!await storePendingMoments(next.batch, next.files)) throw new Error("Your selection could not be backed up on this device. Keep this page open, free storage, and retry.");
        batch = next.batch;
        unsavedSelection.current = null;
      }
      if (!batch) return;
      setMediaPendingError("");
      ownsBusy = true;
      setBusy(true);
      setMediaImport({total:batch.files.length, completed:0, detail:"Restoring your saved selection…", deviceBackedUp:true});
      await processPendingMoments(batch);
    } catch (error) {
      if (!mediaMounted.current) return;
      const message = error instanceof Error ? error.message : "Adding moments was interrupted. Retry when you are ready.";
      setMediaPendingError(message);
      toast.error(message);
    } finally {
      if (ownsLock) mediaImportLock.current = false;
      if (mediaMounted.current && ownsBusy) { setMediaImport(null); setBusy(false); }
    }
  };
  useEffect(() => {
    if (!hydrated || viewingDemo || !project.active || project.restoreIncomplete || !project.publicationId || !project.draftOwnerId) return;
    const resume = () => { if (document.visibilityState !== "hidden") void runMomentImport(); };
    resume();
    window.addEventListener("pageshow", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [hydrated, viewingDemo, project.active, project.restoreIncomplete, project.publicationId, project.draftOwnerId]);

  const addFiles = async (e: ChangeEvent<HTMLInputElement>, replacementId?: string) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    if (mediaImportLock.current || unsavedSelection.current || mediaPendingError) { toast.info("Please finish adding your previous selection before adding more moments."); return; }
    const supported = files.filter(f => f.type.startsWith("image/") || f.type.startsWith("video/") || /\.(heic|heif|jpe?g|png|gif|webp|mov|mp4|m4v)$/i.test(f.name));
    if (!supported.length) { setHelpMediaFailures(n=>n+1); toast.error("Choose photos or short video clips to add."); return; }
    if (supported.length !== files.length) toast.info("Some selected files weren't recognized as photos or videos.");
    const p = mediaProject.current;
    if (!p.publicationId || !p.draftOwnerId) { toast.error("Sign in to save your moments."); return; }
    const selected = replacementId === undefined ? supported : supported.slice(0, 1);
    await runMomentImport({batch:{owner:p.draftOwnerId,keepId:p.publicationId,replacementId,
      files:selected.map(f=>({id:newId("media"),name:f.name,type:f.type}))},files:selected});
  };
  const importContributorMoments = async (items:RemoteMediaItem[]):Promise<number> => {
    const current = mediaProject.current;
    if (mediaImportLock.current || current.restoreIncomplete) throw new Error("Finish restoring or adding your previous moments first.");
    const existing=importedContributorMomentIds([...personalStoryMoments(current),...(current.selfieVideos??[])]);
    const newItems=items.filter((item,index)=>!existing.has(item.id)&&items.findIndex(other=>other.id===item.id)===index&&(!current.independentContributions||item.purpose!=="selfie"||current.paragraphSpeakers?.some((speaker,i)=>speaker===item.contributorId&&current.contributionSourceIndexes?.[i]===item.paragraphIndex)));
    if(!newItems.length)return 0;
    if(newItems.filter(item=>item.kind==="video"&&item.purpose!=="selfie").length>remainingKeepVideos(personalStoryMoments(current)))throw new Error(KEEP_VIDEO_LIMIT_MESSAGE+" Deselect some shared videos and try again.");
    const staged:MediaItem[]=[];
    const savedIds:string[]=[];
    mediaImportLock.current = true;
    try{
      for(const media of newItems){
        if(media.kind!=="image"&&media.kind!=="video")throw new Error("An unsupported media type was shared.");
        if(media.bytes<100||media.bytes>(media.kind==="video"?40:15)*1024*1024)throw new Error("This shared file is too large.");
        const response=await fetch(media.signedUrl,{referrerPolicy:"no-referrer"});
        if(!response.ok)throw new Error(`Couldn't retrieve ${media.name}. Please refresh the shared moments.`);
        const blob=await response.blob();
        if(blob.size<100||blob.size>(media.kind==="video"?40:15)*1024*1024)
          throw new Error(`The file ${media.name} couldn't be verified.`);
        const id=newId(media.purpose==="selfie"?"selfie":"media");
        if(!(await putBlob(id,blob)))throw new Error("Your device couldn't save a shared moment. Free up space and try again.");
        savedIds.push(id);
        staged.push({
          id,kind:media.kind,source:"upload",name:media.name,mimeType:media.mimeType,
          remoteMediaId:media.id,contributorId:media.contributorId,persisted:true,url:URL.createObjectURL(blob),
          ...(media.purpose!=="selfie"&&media.framing?media.framing:{}),
          ...(media.kind==="video" && media.durationSec ? {videoDurationSec:media.durationSec} : {}),
          ...(media.purpose==="selfie"?{
            isSelfie:true,blobId:id,selfiePartIndex:project.independentContributions?Math.max(0,project.paragraphSpeakers?.findIndex((speaker,i)=>speaker===media.contributorId&&project.contributionSourceIndexes?.[i]===media.paragraphIndex)??-1):media.paragraphIndex??0,
            videoDurationSec:media.durationSec??7,videoStartSec:0
          }:{}),
          displayDurationSec:media.kind==="video"?Math.max(.01,Math.min(media.purpose==="selfie"?300:KEEP_VIDEO_MAX_SECONDS,
            media.framing?.videoEndSec !== undefined && media.purpose !== "selfie"
              ? media.framing.videoEndSec-(media.framing.videoStartSec??0) : media.durationSec??7)):7
        });
      }
      if (mediaProject.current.publicationId !== current.publicationId) throw new Error("This Keep changed while downloading. Reopen the contributor photos.");
      flushSync(() => setProject(old=>{
        const present=importedContributorMomentIds([...personalStoryMoments(old),...(old.selfieVideos??[])]);
        const added=staged.filter(item=>!present.has(item.remoteMediaId));
        const selfies=[...(old.selfieVideos??[]),...added.filter(item=>item.isSelfie)];
        if (old.creativePrepared && old.automaticContributorAlignment === false && old.memories.some(item=>!item.isSelfie && item.source!=="text")) {
          const recovered = new Set<string>();
          const restore = (existing: MediaItem): MediaItem => {
            if (existing.url || !existing.remoteMediaId || existing.isSelfie) return existing;
            const downloaded = added.find(item=>!item.isSelfie && item.remoteMediaId===existing.remoteMediaId && item.kind===existing.kind);
            if (!downloaded) return existing;
            recovered.add(downloaded.id);
            return {...existing,url:downloaded.url,blobId:downloaded.blobId??downloaded.id,persisted:true};
          };
          const memories=old.memories.map(restore), base=old.selfieBaseMedia?.map(restore);
          const preparedSelfies=[...(old.selfieVideos??[]),...added.filter(item=>item.isSelfie).map(item=>({...item,stagedForFilm:true,excludedFromAutoFilm:true}))];
          const rebuilt={...old,memories:memories.every((item,i)=>item===old.memories[i])?old.memories:memories,...(base?{selfieBaseMedia:base}:{}),selfieVideos:preparedSelfies};
          const unplaced=stagePreparedMedia(rebuilt,added.filter(item=>!recovered.has(item.id)));
          return unplaced ? {...rebuilt,...unplaced} : rebuilt;
        }
        const restored = importedContributorMomentIds(added);
        const ordinary=[...personalStoryMoments(old).filter(item=>!item.remoteMediaId||!restored.has(item.remoteMediaId)),...added.filter(item=>!item.isSelfie)];
        const layout = old.automaticContributorAlignment ? contributorStoryLayout({...old,selfieVideos:selfies}, ordinary) : undefined;
        return {...old,creationStyle:"memories",selfieVideos:selfies,...(layout ?? {selfieBaseMedia:ordinary,memories:composeSelfieStory(ordinary,selfies,old.finalVoiceRecording?.durationSec??150,old)})};
      }));
      if (!saveDraft(mediaProject.current)) toast.warning("Shared moments are in this session. Keep this editor open while the draft backs up.");
      const savedOutsideFilm=personalStoryMoments(mediaProject.current).some(item=>item.stagedForFilm && staged.some(added=>added.id===item.id));
      toast.success(savedOutsideFilm ? "Shared moments saved without changing your timing. Open Photos to place them." : `${staged.length} shared ${staged.length===1?"moment":"moments"} added. Arrange them in Photos.`);
      return staged.length;
    }catch(error){
      staged.forEach(item=>URL.revokeObjectURL(item.url));
      await deleteBlobs(savedIds);
      throw error;
    } finally { mediaImportLock.current = false; }
  };
  const continueToRecording = (mode: "photos" | "selfie") => {
    setSelfieBackupOpen(false);
    patch({ recordingVisualMode: personalMedia.length ? "photos" : mode });
    go("recordPrep");
  };
  const beginFramingReview = (origin: NonNullable<KeepProject["framingReviewOrigin"]>) => {
    setEditorPlaying(false);
    editorAudioRef.current?.pause();
    patch({ framingReviewIndex: 0, framingReviewOrigin: origin });
    go("framing");
  };
  const completeMediaReview = () => {
    const next = nextAfterMedia(project, personalMedia.length);
    if (next === "offerSelfie") setSelfieBackupOpen(true);
    else if (next === "recordPrep") continueToRecording(hasSavedVoice(project) ? project.recordingVisualMode ?? "photos" : "photos");
    else { setStyleTouched(false); go("storyStyle"); }
  };
  const continueFromMedia = () => {
    if (busy || mediaImportLock.current) return;
    if (personalMedia.length) beginFramingReview("memories");
    else {
      if (missingReviewedMoments(project).length && !window.confirm("Your previously reviewed moments are unavailable. Continue without photos and videos?")) return;
      patch({ reviewedMomentIds: [] });
      completeMediaReview();
    }
  };
  const completeFramingReview = () => {
    if (project.framingReviewOrigin === "editor" || project.framingReviewOrigin === "remoteInvite") {
      if (project.framingReviewOrigin === "editor") {
        setHistory(h => h.at(-1) === "editor" ? h.slice(0, -1) : h);
        setScreen("editor");
        resetPageScroll();
      } else if (project.creativePrepared || returnToEditorAfterRecording) go("editor");
      else {
        patch({ reviewedMomentIds: personalMedia.map(item => item.id) });
        completeMediaReview();
      }
    } else {
      patch({ reviewedMomentIds: personalMedia.map(item => item.id) });
      completeMediaReview();
    }
  };
  const removeMomentById = (id: string, nextReviewIndex?: number) => {
    if (!id) return;
    const removedIndex = frames.findIndex(moment => moment.id === id);
    setEditorPlaying(false);
    editorAudioRef.current?.pause();
    setFrame(current => Math.max(0, Math.min(
      removedIndex >= 0 && current > removedIndex ? current - 1 : current,
      Math.max(0, frames.length - 2),
    )));
    setProject(previous => nextReviewIndex === undefined
      ? removeEditableMoment(previous, id)
      : removeFramedMoment(previous, id, nextReviewIndex));
  };
  const removeMemory = (i: number) => {
    const item = (frames.length ? frames : shown)[i];
    if (!item) return;
    if (item.isSelfie) return;
    removeMomentById(item.id);
  };
  const moveMemory = (from: number, to: number) => {
    const list = [...(frames.length ? frames : shown)];
    if (to < 0 || to >= list.length || from === to) return;
    if(list[from]?.isSelfie||list[to]?.isSelfie)return;
    const [m] = list.splice(from, 1);
    if (!m) return;
    list.splice(to, 0, m);
    // The active photo keeps its identity after a reorder. Move the playback
    // head to its NEW scaled time as well, otherwise the next audio timeupdate
    // unexpectedly selects the photo that previously occupied this position.
    const duration = rec?.audioUrl && !rec.demo && rec.durationSec > 0
      ? rec.durationSec
      : Math.max(rec?.durationSec ?? 0, filmTotal(list));
    const time = sceneSeekTime(list, to, duration);
    setEditorPlaying(false);
    // Reordering photos is a deliberate playhead move. Route it through the
    // same transport as caption/video scrubbing so music cannot stay behind.
    seekEditor(time);
    patch({ memories: list, automaticContributorAlignment:false, selfieBaseMedia:preserveUnusedContributorMoments(project,list.filter(item=>!item.isSelfie)) });
    setFrame(to);
  };
  const duplicateMoment = async (index:number, firstDuration?:number, secondDuration?:number) => {
    const item = shown[index];
    if (!item) return;
    if(item.isSelfie)return;
    const id = newId("media");
    let persisted = item.persisted;
    let url = item.url;
    if (item.source === "upload") {
      const blob = await getBlob(item.blobId??item.id);
      if (!blob) { toast.error("The original photo is missing. Please re-add it."); return; }
      persisted = await putBlob(id,blob);
      if (!persisted) { toast.error("This moment could not be duplicated. Free some device storage and try again."); return; }
      url = URL.createObjectURL(blob);
    }
    const copy:MediaItem = {...item,id,blobId:id,url,persisted,displayDurationSec:secondDuration??item.displayDurationSec};
    const list = [...shown];
    if(firstDuration!==undefined) list[index]={...item,displayDurationSec:firstDuration};
    list.splice(index+1,0,copy);
    const base=list.filter(moment=>!moment.isSelfie);
    patch({memories:list,automaticContributorAlignment:false,selfieBaseMedia:preserveUnusedContributorMoments(project,base)});
    setFrame(index+1);
    toast.success(firstDuration!==undefined?"Moment split into two clips.":"Moment duplicated.");
  };
  const splitMoment = (index:number, at:number) => {
    const duration = shown[index]?.displayDurationSec??7;
    if(at<1||duration-at<1){toast.error("Move the playhead inside the clip to split it.");return;}
    void duplicateMoment(index,Math.round(at*2)/2,Math.round((duration-at)*2)/2);
  };
  const openCreatorPreview = () => {
    setViewingDemo(false);
    setEditorPlaying(false);
    cancelEditorIntro();
    clearEditorOutro();
    editorAudioRef.current?.pause();
    void editorMixRef.current?.pause();
    stopMusicSample();
    stopVoiceSample();
    setMusicSampling("");
    seekEditor(0);
    setScreen("recipientPreview");
    resetPageScroll();
  };
  const closeCreatorPreview = () => {
    setScreen("editor");
    resetPageScroll();
  };
  const stopVoiceSample = () => {
    const active = voiceSampleRef.current;
    if (!active) return;
    voiceSampleRef.current = null;
    if (active.timer !== null) window.clearTimeout(active.timer);
    active.audio.onended = null;
    active.audio.pause();
    active.audio.removeAttribute("src");
    active.audio.load();
    void active.mixer.stop();
    setVoiceSampling(null);
  };
  const toggleVoiceSample = async (tone: VoiceTone) => {
    if (voiceSampleRef.current?.tone === tone) { stopVoiceSample(); return; }
    stopVoiceSample();
    if (!rec?.audioUrl || rec.demo) {
      toast.info("Record your own voice first to hear these effects.");
      return;
    }
    stopMusicSample();
    setMusicSampling("");
    const audio = new Audio(rec.audioUrl);
    audio.preload = "auto";
    const mixer = createKeepVoiceMix(audio, project.musicMood, "Soft", Math.max(rec.durationSec, 10), 0, { voiceTone: tone, voiceMuted: false, musicMuted: true }, true);
    if (!mixer) {
      toast.error("Voice samples are not supported in this browser.");
      return;
    }
    const sample = { tone, audio, mixer, timer: null as number | null };
    voiceSampleRef.current = sample;
    mixer.setTrackMutes(false, true);
    mixer.setLevels(85, 0);
    audio.onended = () => { if (voiceSampleRef.current === sample) stopVoiceSample(); };
    setVoiceSampling(tone);
    try {
      // Both playback requests start inside the same tap for iOS Safari audio permissions.
      const audioStart = audio.play();
      const graphStart = mixer.play();
      await Promise.all([audioStart, graphStart]);
      if (voiceSampleRef.current === sample) {
        sample.timer = window.setTimeout(() => { if (voiceSampleRef.current === sample) stopVoiceSample(); }, 8000);
      }
    } catch {
      if (voiceSampleRef.current === sample) stopVoiceSample();
      toast.error("Couldn't play that voice sample. Tap to try again.");
    }
  };
  useEffect(() => {
    if (screen !== "storyStyle" && voiceSampleRef.current) stopVoiceSample();
  }, [screen]);
  useEffect(() => () => {
    const active = voiceSampleRef.current;
    if (!active) return;
    voiceSampleRef.current = null;
    if (active.timer !== null) window.clearTimeout(active.timer);
    active.audio.pause();
    void active.mixer.stop();
  }, []);

  const toggleMusicSample = async (trackName: string) => {
    // Audition the music alone, never over the still-playing editor mix.
    if (screen === "editor") {
      setEditorPlaying(false);
      cancelEditorIntro();
      clearEditorOutro();
      editorAudioRef.current?.pause();
      void editorMixRef.current?.pause();
    }
    stopVoiceSample();
    if (musicSampling === trackName || musicSampleLoading === trackName) {
      stopMusicSample();
      return;
    }
    try {
      await playMusicSample(trackName, 12, (state, error) => {
        setMusicSampleLoading(state === "loading" ? trackName : "");
        setMusicSampling(state === "playing" ? trackName : "");
        if (error) toast.error(error);
      });
    } catch {
      toast.error("Music preview could not start. Please tap play again.");
    }
  };

  useEffect(() => {
    if (screen !== "generating" || !finishingCaptionCheck) return;
    const snapshot = mediaProject.current;
    const take = snapshot.finalVoiceRecording;
    const takeKey = take?.audioId || take?.audioUrl || "";
    if (!take || !takeKey || !needsFinalCaptionAlignment(snapshot) || finalCaptionTakeChecked.current === takeKey) {
      setFinishingCaptionCheck(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
      setFinishingCaptionCheck(false);
    }, 10_000);
    finalCaptionTakeChecked.current = takeKey;
    void (async () => {
      try {
        const blob = take.audioId
          ? await loadSavedVoiceForCaptionSync(take.audioId, take.audioUrl)
          : await fetch(take.audioUrl!, { signal: controller.signal }).then(response => response.ok ? response.blob() : undefined);
        if (controller.signal.aborted || !blob?.size) return;
        const expectedScript = snapshot.messageParagraphs.join(" ");
        const wordsPerCue = snapshot.captionWordsPerCue ?? 5;
        const result = await transcribeTimedAudio(blob, take.mimeType || blob.type, expectedScript.slice(0, 700), undefined, {
          expectedScript, wordsPerCue, ...(take.speakerHandoffs ? { speakerHandoffs: take.speakerHandoffs } : {}), signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        const original = snapshot.captionWords ?? [];
        const normalized = (word: string) => word.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
        // Where auto timing exists, accept the new clock only for the same words. Keep the original caption text.
        if (snapshot.captionCues.length && (original.length !== result.words.length ||
          original.some((word, i) => normalized(word.word) !== normalized(result.words[i]!.word)))) return;
        const words = snapshot.captionCues.length
          ? result.words.map((word, i) => ({ ...word, word: original[i]!.word }))
          : result.words;
        const cues = groupTimedWords(words, wordsPerCue);
        const duration = result.audioDurationSec > 0 ? result.audioDurationSec : take.durationSec;
        if (!cues.length || captionTimingIsBroken(words, cues, duration)) return;
        setProject(old => !controller.signal.aborted && old.finalVoiceRecording &&
          (old.finalVoiceRecording.audioId || old.finalVoiceRecording.audioUrl) === takeKey &&
          old.captionStyle === snapshot.captionStyle && old.captionWordsPerCue === snapshot.captionWordsPerCue &&
          old.captionCues === snapshot.captionCues && old.captionWords === snapshot.captionWords
          ? { ...old, captionCues: cues, captionWords: words, captionTimingEstimated: false,
            captionTranscript: snapshot.captionCues.length ? old.captionTranscript : result.transcript }
          : old);
      } catch { /* This pass is optional; the current recording and caption edits remain intact. */ }
      finally {
        window.clearTimeout(timer);
        if (!controller.signal.aborted) setFinishingCaptionCheck(false);
      }
    })();
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [screen, finishingCaptionCheck]);

  useEffect(() => {
    if (screen !== "generating" || finishingCaptionCheck) return;
    if (generation >= 3) {
      const t = window.setTimeout(() => {
        // The previous step remains finishing preferences, not the transient build screen.
        setScreen("editor");
        resetPageScroll();
      }, 650);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => setGeneration((n) => n + 1), 1250);
    return () => window.clearTimeout(t);
  }, [screen, generation, finishingCaptionCheck]);
  const captionLines = project.messageParagraphs.map((p) => (p.split(/(?<=[.!?])\s/)[0] ?? p).trim()).filter(Boolean).slice(0, 8);
  // The recorded voice is the editor's master clock. Photo timing and captions follow it.
  const editorMediaTotal = Math.max(1, filmTotal(shown));
  const measuredEditorDuration = rec?.audioUrl && !rec.demo && editorAudioMetadata && editorAudioMetadata.url === rec.audioUrl
    ? editorAudioMetadata.duration : 0;
  const editorDuration = rec?.audioUrl && !rec.demo && (measuredEditorDuration || rec.durationSec) > 0
    ? (measuredEditorDuration || rec.durationSec)
    : Math.max(rec?.durationSec ?? 0, editorMediaTotal);
  const editorSceneAt = (time: number) => sceneIndexAt(shown, time, editorDuration);
  const editorSceneAtRef = useRef(editorSceneAt);
  editorSceneAtRef.current = editorSceneAt;
  const editorCueAtRef = useRef((time: number) => captionAtTime(project.captionCues, time));
  editorCueAtRef.current = time => captionAtTime(project.captionCues, time);
  const updateEditorPlaybackPosition = (time: number) => {
    if (editorScrubRef.current) return;
    paintEditorPosition(time);
    const published = editorPublishedTimeRef.current;
    const nextFrame = editorSceneAtRef.current(time);
    if (time !== published && (Math.abs(time - published) >= 0.12 || time >= editorDuration ||
        nextFrame !== editorSceneAtRef.current(published) ||
        editorCueAtRef.current(time) !== editorCueAtRef.current(published))) {
      setEditorPosition(time);
      setFrame(nextFrame);
    }
  };
  const editorCue = editorCueAtRef.current(editorTime);
  const editorCaption = editorCue?.text ?? (rec?.demo ? captionLines[Math.min(captionLines.length - 1, Math.floor(editorTime / Math.max(1, editorDuration / Math.max(1, captionLines.length))))] ?? "" : "");
  const seekEditor = (time: number, inspection = false) => {
    cancelEditorIntro();
    clearEditorOutro();
    editorAudioRef.current?.pause();
    void editorMixRef.current?.pause().catch(() => undefined);
    const next = Math.max(0, Math.min(editorDuration, time));
    setEditorSeekRevision(revision => revision + 1);
    editorInspectionRef.current = inspection;
    editorRequestedTimeRef.current = next;
    // Both original tracks share the same film clock. Rewinding captions or
    // replaying begins at the music intro; scrubbing aligns to the same song time.
    const audio = editorAudioRef.current;
    if (audio && Math.abs(audio.currentTime - next) > 0.001) {
      // WebKit can temporarily reject a seek before metadata is available.
      // Keep the chosen playhead; the Play gesture will apply it again.
      try { audio.currentTime = next; } catch { /* retain requested position */ }
    }
    editorMixRef.current?.seekNarration(next);
    if(next<0.05){
      editorNarrationStartedRef.current=false;
      editorIntroRemainingRef.current=KEEP_MUSIC_LEAD_SECONDS*1000;
    }else{
      editorNarrationStartedRef.current=true;
      editorIntroRemainingRef.current=0;
    }
    setEditorPosition(next);
    setFrame(editorSceneAt(next));
  };
  const updateEditorScrub = (event: ReactPointerEvent<HTMLInputElement>) => {
    const scrub = editorScrubRef.current;
    if (!scrub || scrub.pointerId !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    // The native thumb is 24px wide; its center travels between these insets.
    const inset = Math.min(12, rect.width / 2);
    const travel = rect.width - inset * 2;
    if (travel <= 0) return;
    const fraction = Math.max(0, Math.min(1, (event.clientX - rect.left - inset) / travel));
    scrub.time = Math.min(editorDuration, Math.round(fraction * editorDuration * 100) / 100);
    paintEditorScrubPosition(scrub.time);
  };
  const beginEditorScrub = (event: ReactPointerEvent<HTMLInputElement>) => {
    if (event.button !== 0 || event.isPrimary === false || editorScrubRef.current) return;
    event.preventDefault(); // Avoid competing native range drag/scroll behavior on mobile.
    editorScrubRef.current = { pointerId: event.pointerId, time: editorPositionRef.current };
    try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* capture can be lost by the browser */ }
    event.currentTarget.focus({ preventScroll: true });
    setEditorPlaying(false);
    cancelEditorIntro();
    clearEditorOutro();
    editorAudioRef.current?.pause();
    void editorMixRef.current?.pause().catch(() => undefined);
    updateEditorScrub(event);
  };
  const finishEditorScrub = (event: ReactPointerEvent<HTMLInputElement>, useFinalPosition = false) => {
    if (editorScrubRef.current?.pointerId !== event.pointerId) return;
    if (useFinalPosition) updateEditorScrub(event);
    const scrub = editorScrubRef.current;
    if (!scrub) return;
    editorScrubRef.current = null;
    // Commit before releasing capture; WebKit can lose it before pointerup.
    seekEditor(scrub.time);
    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    } catch { /* already released */ }
  };
  const startEditorPreview = () => {
    if (captionSyncing) return;
    // If a mobile browser dropped pointerup/lostpointercapture, Play still
    // commits the user's last selected time instead of silently doing nothing.
    const scrub = editorScrubRef.current;
    if (scrub) {
      editorScrubRef.current = null;
      seekEditor(scrub.time);
      try {
        if (editorSliderRef.current?.hasPointerCapture?.(scrub.pointerId)) editorSliderRef.current.releasePointerCapture(scrub.pointerId);
      } catch { /* already released */ }
    }
    // Start the complete film after local edits. A deliberate scrub or an
    // ordinary pause/resume still uses the playhead.
    if (editorInspectionRef.current || editorPositionRef.current >= editorDuration - .1) seekEditor(0);
    editorInspectionRef.current = false;
    const audio = editorAudioRef.current;
    const controller = editorMixRef.current;
    const target = editorPositionRef.current;
    editorRequestedTimeRef.current = target;
    if (audio) {
      // Trust the scrubbed selection, not the decoder's potentially stale time.
      try {
        if (Math.abs(audio.currentTime - target) > 0.015) audio.currentTime = target;
      } catch {
        toast.error("The voice is still loading. Tap play again in a moment.");
        return;
      }
      void controller?.unlock().catch(() => undefined);
      if (!controller || target >= 0.05 || editorNarrationStartedRef.current) {
        // A nonzero seek has no opening music lead. Request native playback
        // synchronously in the tap even while the decoder is seeking; waiting
        // for a silent play/pause/rewind here can lose iOS's user activation.
        cancelEditorIntro();
        editorNarrationStartedRef.current = true;
        editorIntroRemainingRef.current = 0;
        controller?.releaseNarration();
        let promise: Promise<void>;
        try { promise = Promise.resolve(audio.play()); }
        catch (error) { promise = Promise.reject(error); }
        void promise.catch(() => undefined);
        editorDirectPlayRef.current = { audio, promise };
      } else if (!editorPrimeRef.current) {
        // The true beginning still uses silent authorization and the original
        // soundtrack lead-in; cancelled primes cannot rewind a newer gesture.
        editorPrimingRef.current = true;
        const prime = controller.primeNarration(target).then(async ok => {
          if (editorPrimeRef.current !== prime) return false;
          return ok && await settleNarrationPosition(audio, editorRequestedTimeRef.current);
        }).finally(() => {
          if (editorPrimeRef.current === prime) editorPrimingRef.current = false;
        });
        editorPrimeRef.current = prime;
      }
    }
    setEditorPlaying(true);
  };
  const toggleEditorPreview = () => {
    if (editorPlaying) setEditorPlaying(false);
    else startEditorPreview();
  };
  const toggleEditingTools = () => {
    if (project.restoreIncomplete) return;
    setEditorPlaying(false);
    editorAudioRef.current?.pause();
    stopMusicSample();
    setMusicSampling("");
    setCompareOriginalStyle(false);
    setEditorExpanded((value) => !value);
    setEditorPanel(editorExpanded ? null : "Memories");
  };
  const markEditorInspection = () => {
    if (!editorPlaying) editorInspectionRef.current = true;
  };
  // The editor and recipient player use the same voice-processing and music-mixing engine.
  // Keep one AudioContext per editor audio element; changing moods updates its backing track.
  useEffect(() => {
    if (screen !== "editor" || !rec?.audioUrl || rec.demo) return;
    const audio = editorAudioRef.current;
    if (!audio) return;
    let controller: ReturnType<typeof createKeepVoiceMix> = null;
    try {
      controller = createKeepVoiceMix(audio, project.musicMood, project.voiceMusicBalance as MusicBalance, rec.durationSec, KEEP_MUSIC_LEAD_SECONDS, mix, false, () => { cancelEditorIntro(); clearEditorOutro(); setEditorPlaying(false); });
      editorMixRef.current = controller;
      controller?.setLevels(project.voiceVolume ?? 60, project.musicVolume ?? 60);
      // A new audio element is a new transport, not the previous session clock.
      editorNarrationStartedRef.current = false;
      editorIntroRemainingRef.current = KEEP_MUSIC_LEAD_SECONDS * 1000;
      editorInspectionRef.current = false;
      editorRequestedTimeRef.current = 0;
      setEditorPosition(0);
      setFrame(0);
      setEditorPlaying(false);
      if (controller) {
        void controller.pause();
        // Warm the verified soundtrack before the first mid-film seek.
        void controller.prepare?.().catch(() => undefined);
      }
    } catch {
      toast.error("Music mixing is unavailable on this device. Voice playback will still work.");
    }
    return () => {
      cancelEditorIntro();
      clearEditorOutro();
      audio.pause();
      if (editorMixRef.current === controller) editorMixRef.current = null;
      editorPrimeRef.current = null;
      editorPrimingRef.current = false;
      void controller?.stop();
    };
  }, [screen, rec?.audioUrl, rec?.demo]);

  // Caption alignment can refine the measured narration duration. Never
  // rebuild MediaElementSource/AudioContext on the existing voice element.
  useEffect(() => {
    if (screen === "editor" && rec?.audioUrl && !rec.demo) editorMixRef.current?.setNarrationDuration(editorDuration);
  }, [screen, rec?.audioUrl, rec?.demo, editorDuration]);
  useEffect(() => {
    if (screen !== "editor" || !editorMixRef.current) return;
    editorMixRef.current.restartMusic(project.musicMood, project.voiceMusicBalance as MusicBalance, mix);
    void editorMixRef.current.prepare?.().catch(() => undefined);
  }, [screen, project.musicMood, project.voiceMusicBalance, mix.fadeIn, mix.fadeOut, mix.ducking]);
  useEffect(() => { editorMixRef.current?.setTrackMutes(mix.voiceMuted, mix.musicMuted); }, [screen, mix.voiceMuted, mix.musicMuted]);
  useEffect(() => { editorMixRef.current?.setLevels(project.voiceVolume ?? 60, project.musicVolume ?? 60); }, [screen, project.voiceVolume, project.musicVolume]);
  useEffect(() => { editorMixRef.current?.setVoiceTone(mix.voiceTone ?? "natural"); }, [screen, mix.voiceTone]);

  useEffect(() => {
    if (screen !== "editor") { undoLast.current = null; return; }
    const snap = takeSnapshot(project);
    if (!undoLast.current) { undoLast.current = snap; return; }
    const t = window.setTimeout(() => {
      const last = undoLast.current;
      if (last && !sameSnapshot(last, snap)) {
        undoPast.current = [...undoPast.current.slice(-59), last];
        undoFuture.current = [];
        undoLast.current = snap;
        setUndoVersion((v) => v + 1);
      }
    }, 350);
    return () => window.clearTimeout(t);
  }, [screen, ...EDIT_KEYS.map((k) => project[k])]);
  const stepHistory = (dir: "undo" | "redo") => {
    setPhotoTransitionPreview(null);
    const from = dir === "undo" ? undoPast : undoFuture;
    const to = dir === "undo" ? undoFuture : undoPast;
    const target = from.current[from.current.length - 1];
    if (!target) return;
    from.current = from.current.slice(0, -1);
    to.current = [...to.current, takeSnapshot(project)];
    undoLast.current = target;
    setProject((o) => ({ ...o, ...target }));
    setUndoVersion((v) => v + 1);
  };
  useEffect(() => {
    if (screen !== "editor") return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); stepHistory(e.shiftKey ? "redo" : "undo"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if(screen!=="editor")return;
    const audio=editorAudioRef.current;
    if(!audio||!rec?.audioUrl||rec.demo)return;
    if(!editorPlaying || captionSyncing){
      if(captionSyncing && editorPlaying)setEditorPlaying(false);
      cancelEditorIntro();
      clearEditorOutro();
      audio.pause();
      void editorMixRef.current?.pause();
      return;
    }
    stopMusicSample();
    setMusicSampling("");
    const attempt=++editorPlayAttemptRef.current;
    let startupTimer: number | undefined;
    void (async()=>{
      try{
        const controller=editorMixRef.current;
        const direct = editorDirectPlayRef.current;
        if (direct?.audio === audio) {
          // Native play() already ran inside the tap. Do not wait for seeked
          // before invoking it, or run another play/pause prime on this element.
          await Promise.race([direct.promise, new Promise<never>((_, reject) => {
            startupTimer = window.setTimeout(() => reject(new Error("Voice playback did not start")), 8000);
          })]);
          if (startupTimer !== undefined) window.clearTimeout(startupTimer);
          if (attempt !== editorPlayAttemptRef.current || editorDirectPlayRef.current !== direct) return;
          editorDirectPlayRef.current = null;
          // Start the score at the actual decoder position, not at the old
          // playhead. It may have advanced slightly while buffering resolved.
          if (controller) {
            controller.seekNarration(audio.currentTime);
            await controller.play();
            if (attempt !== editorPlayAttemptRef.current) return;
            const musicTime = controller.musicPosition?.();
            if (!audio.paused && !audio.seeking && typeof musicTime === "number" && Math.abs(musicTime - (audio.currentTime + KEEP_MUSIC_LEAD_SECONDS)) > 0.25) controller.seekNarration(audio.currentTime);
          }
          return;
        }
        // Complete the silent native authorization before starting the soundtrack.
        const prime = editorPrimeRef.current;
        if (prime && !(await prime)) {
          if (attempt !== editorPlayAttemptRef.current) return;
          if (editorPrimeRef.current === prime) editorPrimeRef.current = null;
          throw new Error("Narration was not authorized");
        }
        if(attempt!==editorPlayAttemptRef.current)return;
        if (audio.seeking && !(await settleNarrationPosition(audio, editorRequestedTimeRef.current))) throw new Error("Narration seek did not complete");
        if(attempt!==editorPlayAttemptRef.current)return;
        // If an older browser cannot mix tracks, narration still works.
        if(controller)await controller.play();
        if(attempt!==editorPlayAttemptRef.current)return;
        const startVoice=()=>{
          if(attempt!==editorPlayAttemptRef.current)return;
          if (editorIntroTimerRef.current !== null) window.clearInterval(editorIntroTimerRef.current);
          editorIntroTimerRef.current=null;
          editorIntroRemainingRef.current=0;
          editorNarrationStartedRef.current=true;
          controller?.releaseNarration();
          void audio.play().catch(()=>{
            if(attempt!==editorPlayAttemptRef.current)return;
            setEditorPlaying(false);
            toast.error("Tap play again to enable audio on this device.");
          });
        };
        if(controller && !editorNarrationStartedRef.current && audio.currentTime<0.05){
          editorIntroStartedAtRef.current=performance.now();
          // Follow audible soundtrack time, including a suspended context or
          // late decoder. A wall-clock timer can release narration too early.
          editorIntroTimerRef.current = window.setInterval(() => {
            const musicTime = controller.musicPosition?.();
            if (typeof musicTime === "number" && Number.isFinite(musicTime)) {
              if (musicTime < KEEP_MUSIC_LEAD_SECONDS) return;
            } else if (performance.now() - editorIntroStartedAtRef.current < editorIntroRemainingRef.current) return;
            startVoice();
          }, 25);
        }else startVoice();
      }catch{
        if(attempt!==editorPlayAttemptRef.current)return;
        if (startupTimer !== undefined) window.clearTimeout(startupTimer);
        editorDirectPlayRef.current = null;
        setEditorPlaying(false);
        toast.error("Playback couldn't start. Tap play to try again.");
      }
    })();
    return ()=>{
      if (startupTimer !== undefined) window.clearTimeout(startupTimer);
      cancelEditorIntro();
      audio.pause();
    };
  },[screen,editorPlaying,rec?.audioUrl,rec?.demo,captionSyncing]);
  useEffect(()=>{
    if(screen!=="editor")return;
    const onHide=()=>{if(document.hidden)setEditorPlaying(false);};
    document.addEventListener("visibilitychange",onHide);
    return ()=>document.removeEventListener("visibilitychange",onHide);
  },[screen]);

  // One playback clock: recorded narration when present; otherwise a monotonic
  // animation-frame clock. Paint the scrubber every frame, but update the more
  // expensive editor tree only as needed (and immediately at cue/scene changes).
  useEffect(() => {
    if (screen !== "editor" || editorScrubRef.current) return;
    if (!editorPlaying) {
      const time = Math.min(editorDuration, editorPositionRef.current);
      if (time !== editorPublishedTimeRef.current) {
        setEditorPosition(time);
        setFrame(editorSceneAtRef.current(time));
      }
      return;
    }
    let raf = 0;
    const audio = editorAudioRef.current;
    const voiceClock = !!(rec?.audioUrl && !rec.demo && audio);
    const started = performance.now();
    const initialTime = editorPositionRef.current;
    const tick = (now: number) => {
      const elapsed = (now - started) / 1000;
      if (voiceClock && (editorPrimingRef.current || audio?.seeking)) { raf = window.requestAnimationFrame(tick); return; }
      const audioTime = audio?.currentTime ?? 0;
      // Never advance visuals while a recorded narration is buffering or paused.
      const next = Math.min(editorDuration, voiceClock ? audioTime : initialTime + elapsed);
      updateEditorPlaybackPosition(next);
      if (next >= editorDuration) {
        // Keep the existing final photograph up while the soundtrack rises
        // after the final spoken word. onEnded owns the music-tail timeout.
        if (voiceClock) {
          if (audio?.ended) return;
        } else {
          setEditorPlaying(false);
          return;
        }
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [screen, editorPlaying, rec?.audioUrl, rec?.demo, editorDuration]);

  const engraving = project.cardEngraving;
  // Publishing happens as part of finishing, not through a separate "Update" action.
  // A published Keep is always republished under its original ID/token.
  const finishAndShare = async (updated?: KeepProject) => {
    if (redoInFlight.current || publishingLock.current || !cloudSyncAllowed || mediaImportLock.current || mediaPendingError || editExpired) return;
    const original = updated ?? project;
    if(blockTierViolation(original)){setPublishError("Your Keep exceeds the selected package. Shorten it or upgrade before saving.");return;}
    if (captionSyncing) { setPublishError("Keep is still syncing your captions. Finish that step before sharing."); return; }
    const status = captionRecoveryStatus(original, false, captionSyncError);
    if (status && status !== "ready") {
      setPublishError("Please re-sync your captions using the reminder above before sharing.");
      return;
    }
    // Retain the publishing safeguard when a non-demo voice is present but
    // its actual audio has not yet been recovered.
    if (original.captionStyle !== "None" && original.finalVoiceRecording && !original.finalVoiceRecording.demo && !original.captionCues.length) {
      setPublishError("Your saved voice must be restored before captions can be synced. Return to your saved Keep and retry.");
      return;
    }
    const recovered = recoverCaptionTiming(original.captionWords ?? [], original.captionCues, original.finalVoiceRecording?.durationSec ?? 0);
    const current = recovered.repaired ? {
      ...original, captionCues: recovered.cues, captionWords: recovered.words, captionTimingEstimated: true,
    } : original;
    if (current.captionStyle !== "None" && current.captionTimingEstimated) {
      setProject(current);
      setPublishError("Caption timing needs verification. Use Re-sync captions in the reminder above before sharing.");
      return;
    }
    if (current.restoreIncomplete) {
      setPublishError("Finish restoring your saved memories before publishing.");
      return;
    }
    if (current.voiceMode === "together" && (!groupReady || current.groupVoiceSignature !== groupSignature)) {
      setPublishError("Your shared script has changed. Re-record any updated parts and combine your voices again.");
      return;
    }
    publishingLock.current = true;
    setPublishing(true);
    setPublishError("");
    setPublishStatus("Saving your Keep…");
    const publicationId = current.publicationId || crypto.randomUUID();
    // Keep the in-progress screen until publication succeeds. Persist the ID
    // before uploading so network retries never accidentally create a new link.
    const next = { ...current, publicationId };
    setProject((previous) => ({ ...previous, publicationId }));
    saveDraft(next);
    try {
      const session = await activeKeepSession();
      if (!session) throw new Error("Sign in to your Keep account before saving.");
      // Record the exact save intent before any account transfer.
      await markPendingPublication(next,publicationId);
      await saveCloudDraft(next,session);
      const result = await publishKeep(next, publicationId, setPublishStatus, true);
      const complete = { ...next, stage: "finalizing", publicationId: result.keepId, publicationToken: result.token };
      setProject(complete);
      saveDraft(complete);
      if(next.draftOwnerId)clearPendingPublication(next.draftOwnerId,publicationId);
      // The verified source snapshot is the finished online Keep.
      // Persist the editable version as well so Back to editor restores these edits.
      try {
        const session = await activeKeepSession();
        if (session) await saveCloudDraft(complete, session);
      } catch {
        toast.info("Your published Keep is saved. A cloud draft backup will retry when you reopen the editor.");
      }
      // Publishing already verified the saved media and preserved the viewing token.
      // The saved confirmation never waits for a separate MP4.
      if(recipientEditUntil){toast.success("Your updated Keep is saved. The recipient will be notified.");window.location.assign("/app");return;}
      window.location.assign(keepCheckoutPath(result.keepId)+(complete.voiceMode==="together" && (complete.contributors?.length??0)>1?"&contributors=1":""));
    } catch (error) {
      if (error instanceof KeepDraftConflictError) setCloudSyncAllowed(false);
      const message = error instanceof Error ? error.message : "Couldn't save your Keep. Please try again.";
      setPublishError(message);
      toast.error(message);
      publishingLock.current = false;
      setPublishing(false);
      setPublishStatus("");
    }
  };
  // After an interrupted explicit Save, resume only the identical authored
  // revision, with no purchase or checkout charge triggered automatically.
  useEffect(() => {
    if (repairInFlight.current || !hydrated || screen !== "card" || !cloudSyncAllowed || project.restoreIncomplete || !project.publicationId || !project.draftOwnerId) return;
    const id = project.publicationId;
    const owner = project.draftOwnerId;
    let cancelled = false;
    const resume = async () => {
      if (cancelled || document.visibilityState === "hidden" || publishingLock.current || mediaImportLock.current) return;
      const fingerprint = pendingPublicationFingerprint(owner,id);
      if (!fingerprint || autoPublishAttempt.current === fingerprint) return;
      if (await publicationFingerprint(project) !== fingerprint || cancelled || publishingLock.current) return;
      autoPublishAttempt.current = fingerprint;
      void finishAndShare(project);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") autoPublishAttempt.current = null;
      else void resume();
    };
    void resume();
    window.addEventListener("pageshow", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [hydrated, screen, cloudSyncAllowed, project]);
  const toCard = () => {
    if(redoImporting)return;
    if(blockTierViolation(project))return;
    if (mediaImportLock.current || mediaPendingError || captionSyncing) {
      toast.info((mediaImportLock.current || mediaPendingError) ? "Finish adding your photos and videos before continuing." : "Keep is still syncing your captions.");
      return;
    }
    setEditorPlaying(false);
    cancelEditorIntro();
    clearEditorOutro();
    editorAudioRef.current?.pause();
    void editorMixRef.current?.pause().catch(() => undefined);
    stopMusicSample(); stopVoiceSample(); setMusicSampling("");
    setPhotoTransitionPreview(null);
    editorQualityContinuing.current = false;
    setEditorQualityOpen(true);
  };
  const approveEditorQuality = (): void | string => {
    if (editorQualityContinuing.current) return;
    const current = mediaProject.current;
    // Never silently swallow Continue. Keep the review open with the reason
    // when a background operation races the quality scan.
    if (redoImporting) return "A replacement recording is still being added. Wait a moment, then continue.";
    if (mediaImportLock.current) return "Your photos and videos are still being saved. Wait a moment, then continue.";
    if (mediaPendingError) return "A photo or video upload needs attention. Go back to the editor to retry it, then continue.";
    if ((captionSyncing || captionRetryInFlight.current) && !(sandboxFixtureAllowed && current.captionStyle === "None"))
      return "Captions are still syncing. Wait for them to finish, then continue.";
    if (current.restoreIncomplete) return "Some original files still need restoring. Go back to the editor to recover them before continuing.";
    if (isTogether && (!groupReady || current.groupVoiceSignature !== groupSignature))
      return "A contributor's recording needs combining. Go back to shared recordings, combine the latest voices, and continue.";
    // A timing repair can change package eligibility. Close the higher-z-index
    // quality dialog so the existing upgrade options are actually actionable.
    if (blockTierViolation(current)) { setEditorQualityOpen(false); return; }
    const next: KeepProject = {
      ...current,
      stage: resumeScreen("card"),
      ...(tier!=="basic" && !current.publicationToken && !current.cardEngravingLayout && !engraving[0]?.trim()
        ? { cardEngraving: [(name || "YOUR KEEP").toUpperCase(), engraving[1] || "", engraving[2] || ""], cardEngravingLayout: engravingLayout() }
        : {}),
    };
    editorQualityContinuing.current = true;
    setProject(next);
    if (!saveDraft(next)) toast.info("Your edits are open in this session. Keep the editor open until your draft is backed up.");
    setPublishError("");
    setEditorQualityOpen(false);
    go("card");
  };
  const repairEditorIssue = async (issue: QualityIssue): Promise<boolean> => {
    if (!issue.fix) return false;
    if (issue.fix === "captions") {
      const synced = await retryCaptionSync(true);
      if (synced) { flushSync(() => { setCaptionSyncError(false); setPublishError(""); }); seekEditor(0, true); }
      return synced;
    }
    if (issue.fix === "restore") {
      const latest = mediaProject.current;
      const session = await activeKeepSession();
      if (!session) throw new Error("Sign in again to restore your original files.");
      if (latest.draftOwnerId && latest.draftOwnerId !== session.user.id) throw new Error("Sign in to the account that owns this Keep.");
      // Recover just the exact final narration. A successful playback URL
      // must not be thrown away because another audio decoder failed.
      if (issue.category === "Voice" && latest.finalVoiceRecording?.audioId && !latest.restoreIncomplete) {
        const voice = latest.finalVoiceRecording;
        const blob = await loadSavedVoiceForCaptionSync(voice.audioId!, voice.audioUrl);
        if (!mediaMounted.current || mediaProject.current.publicationId !== latest.publicationId ||
          mediaProject.current.finalVoiceRecording?.audioId !== voice.audioId ||
          mediaProject.current.finalVoiceRecording?.audioUrl !== voice.audioUrl) return false;
        const audioUrl = URL.createObjectURL(blob);
        flushSync(() => setProject(previous => ({ ...previous, finalVoiceRecording: { ...voice, audioUrl } })));
        return true;
      }
      // Force a fresh private recovery for the affected source, not a new
      // upload or a substitute. Recovery keeps all original source IDs.
      const targets = new Set([...latest.memories,...(latest.selfieBaseMedia ?? []),...(latest.selfieVideos ?? [])].filter(m => (issue.momentIds ?? [issue.momentId]).includes(m.id)).map(m => m.blobId ?? m.id));
      const reset = (m: MediaItem) => targets.has(m.blobId ?? m.id) ? { ...m, url: "" } : m;
      const candidate: KeepProject = { ...latest, memories: latest.memories.map(reset), ...(latest.selfieBaseMedia ? { selfieBaseMedia: latest.selfieBaseMedia.map(reset) } : {}), ...(latest.selfieVideos ? { selfieVideos: latest.selfieVideos.map(reset) } : {}),
        finalVoiceRecording: issue.category === "Voice" && latest.finalVoiceRecording ? { ...latest.finalVoiceRecording, audioUrl: undefined } : latest.finalVoiceRecording };
      if (issue.category === "Voice" && latest.finalVoiceRecording?.audioId) targets.add(latest.finalVoiceRecording.audioId);
      const restored = await retryMissingCloudMedia(candidate, session, undefined, targets);
      if (!mediaMounted.current || mediaProject.current !== latest) return false;
      if (restored.restoreIncomplete) throw new Error("Some original files still couldn't be recovered. Your saved Keep is safe; try again or review the affected moment.");
      flushSync(() => setProject(previous => ({ ...previous, memories: restored.memories, selfieBaseMedia: restored.selfieBaseMedia ?? [], selfieVideos: restored.selfieVideos ?? [], finalVoiceRecording: restored.finalVoiceRecording, voiceParts: restored.voiceParts ?? [], interviewAnswers: restored.interviewAnswers, restoreIncomplete: false, restoreMissingCount: 0 })));
      setCloudSyncAllowed(true);
      return true;
    }
    const before = mediaProject.current;
    const next = repairEditorQuality(before, issue.fix!, issue);
    if (next === before || JSON.stringify(next) === JSON.stringify(before)) return false;
    flushSync(() => setProject(previous => previous === before ? next : previous));
    return mediaProject.current === next;
  };
  const diagnoseAndRepair = async (category: RepairCategory, onProgress: (message: string) => void): Promise<RepairOutcome> => {
    const snapshot = mediaProject.current;
    if (repairInFlight.current || redoInFlight.current || captionRetryInFlight.current || publishingLock.current || mediaImportLock.current || restoreRetrying || (!cloudSyncAllowed && !snapshot.restoreIncomplete))
      throw new Error("Wait until your Keep has finished its current operation.");
    if (!snapshot.publicationId || !snapshot.active || snapshot.finalVoiceRecording?.demo)
      throw new Error("Open a saved Keep from your account.");
    const keepId = snapshot.publicationId;
    const source = snapshot.finalVoiceRecording?.audioId;
    repairInFlight.current = true;
    setRepairRunning(true);
    if (snapshot.restoreIncomplete) setRepairingRestore(true);
    const controller = new AbortController();
    const assertCurrent = () => {
      const current = mediaProject.current;
      if (!mediaMounted.current || current.publicationId !== keepId || current.draftOwnerId !== snapshot.draftOwnerId || current.finalVoiceRecording?.audioId !== source || publishingLock.current)
        throw new Error("This Keep changed during repair.");
      return current;
    };
    try {
      setEditorPlaying(false);
      cancelEditorIntro();
      clearEditorOutro();
      editorAudioRef.current?.pause();
      stopMusicSample();
      stopVoiceSample();
      setMusicSampling("");
      await editorMixRef.current?.pause().catch(() => undefined);
      const session = await activeKeepSession();
      if (!session || snapshot.draftOwnerId !== session.user.id) throw new Error("Sign in to the owner account.");
      assertCurrent();
      const id = crypto.randomUUID();
      // The server checks ownership and opens a bounded, private audit session
      // before we touch any editable settings. The recorded voice is never replaced.
      const started = await repairRequest(session, {p_action: "start", p_id: id, p_keep_id: keepId, p_category: category, p_stage: snapshot.restoreIncomplete ? "restore" : screen});
      if (started.status !== "running") throw new Error("This repair is no longer active.");
      // Hold the audit lease even during a long caption alignment.
      const heartbeat = window.setInterval(() => {
        void repairRequest(session, {p_action:"event",p_id:id,p_value:"heartbeat"}).catch(() => undefined);
      }, 60000);
      const report = async (code: string) => {
        await repairRequest(session, {p_action:"event",p_id:id,p_value:code});
      };
      let outcome: RepairOutcome;
      try {
        try {
        outcome = await runKeepRepair({
          category, report, onProgress,
          canRebuildCaptions: () => {
            const current = assertCurrent();
            return current.captionStyle !== "None" && !!(current.finalVoiceRecording?.audioId || current.finalVoiceRecording?.audioUrl);
          },
          scan: () => checkEditorQuality(assertCurrent(), {
            signal: controller.signal, onStep: () => undefined,
            captionFailed: repairCaptionFailed.current,
            reportUnverifiedVoiceLevels: category === "voice" || category === "playback",
            groupValid: !isTogether || (groupReady && assertCurrent().groupVoiceSignature === groupSignature),
          }),
          fix: async issue => {
            assertCurrent();
            const ok = await repairEditorIssue(issue);
            // Wait for the real caption state to commit before verifying it.
            await new Promise(resolve => setTimeout(resolve, 0));
            assertCurrent();
            return ok;
          },
          save: async () => {
            const current = assertCurrent();
            saveDraft(current);
            await saveCloudDraft(current, session);
            assertCurrent();
          },
        });
      } catch (error) {
        if (error instanceof KeepDraftConflictError) setCloudSyncAllowed(false);
        // A failed probe, network fault, or draft conflict never becomes a
        // claimed successful repair. If reachable, hand the existing audit to support.
        try { await report("error"); } catch { /* Finish still gets its own retry. */ }
        outcome = {status:"escalated",applied:[],remaining:[]};
      }
      const record = await repairRequest(session, {p_action:"finish",p_id:id,p_value:outcome.status});
      if (record.status !== outcome.status || (outcome.status === "escalated" && !record.ticket_id))
        throw new Error("The repair record could not be completed.");
      if (outcome.applied.length && mediaMounted.current && mediaProject.current.publicationId === keepId) seekEditor(0, true);
      if (snapshot.restoreIncomplete && !mediaProject.current.restoreIncomplete) {
        if (outcome.status === "escalated") toast.info("Your files are restored. Keep support has a case for the remaining checks.");
        else toast.success("Your original files are restored and your draft was backed up.");
      }
      return {...outcome, ...(record.ticket_id ? {ticketId: record.ticket_id} : {})};
      } finally {
        window.clearInterval(heartbeat);
      }
    } finally {
      controller.abort();
      repairInFlight.current = false;
      setRepairRunning(false);
      setRepairingRestore(false);
    }
  };
  const reviewEditorIssue = (issue: QualityIssue) => {
    setEditorQualityOpen(false);
    if (issue.id === "trim-required" || issue.id === "video-trim") { beginFramingReview("editor"); return; }
    if (issue.id === "group-voice" || (issue.category === "Voice" && (issue.id === "voice-missing" || issue.id === "voice-read"))) {
      if (isTogether && project.voiceRecordingLocation === "remote") { setReturnToEditorAfterRecording(true); go("remoteInvite"); return; }
      if (issue.id === "group-voice" || issue.id === "voice-missing" || issue.id === "voice-read") { rerecordFromEditor(); return; }
    }
    const panel = issue.momentId ? "Memories" : issue.category;
    setEditorPanel(panel); setEditorExpanded(true);
    const index = project.memories.findIndex(m => m.id === issue.momentId);
    if (index >= 0) { setFrame(index); seekEditor(sceneSeekTime(project.memories,index,editorDuration), true); }
  };
  const totalSec = rec?.durationSec ?? 150;

  const recipientReady = !!chosenRelationship
    && (chosenRelationship === "Myself" || !!name.trim())
    && (chosenRelationship !== "Someone else" || !!(otherRelationship || savedCustomRelationship).trim());
  const completeRecipient = () => {
    if (!recipientReady) return;
    if (chosenRelationship === "Someone else") {
      patch({ relationship: (otherRelationship || savedCustomRelationship).trim() });
    }
    go("occasion");
  };

  const title = (eyebrow: string, heading: string, sub?: ReactNode) => <div className="mb-10 keep-page-heading"><h1 className="keep-editorial-title">{heading}</h1>{sub && <p className="keep-page-description mt-5">{sub}</p>}</div>;
  const top = (_label?: string, onBack = back, helpMenu?: ReactNode) => <header className="sticky top-0 z-30 flex h-[calc(4.25rem+env(safe-area-inset-top))] w-full min-w-0 items-center justify-between border-b border-border/50 bg-background/95 px-6 pt-[env(safe-area-inset-top)] backdrop-blur-sm"><Button variant="bare" size="icon" aria-label="Go back" onClick={onBack}><ArrowLeft /></Button><span className="keep-wordmark !text-[26px]">Keep</span><div className="flex items-center gap-2">{helpMenu ?? accountLink}</div></header>;
  const nextButton = (label: string, action: () => void, disabled = false) => <Button variant="keep" size="touch" className="keep-premium-action w-full justify-between" onClick={action} disabled={disabled}>{label}<ArrowRight /></Button>;
  const wave = (count = 27, active = true) => <div className="flex h-12 items-center justify-center gap-[3px]" aria-hidden="true">{Array.from({ length: count }, (_, i) => <span key={i} className={`${active ? "wave-bar" : "opacity-40"} w-[2px] rounded-full bg-accent`} style={{ height: `${10 + ((i * 17) % 34)}px`, animationDelay: `${-(i % 7) * 0.13}s` }} />)}</div>;
  const note = (children: ReactNode) => <p className="text-center text-[11px] leading-5 text-muted-foreground">{children}</p>;
  const sheet = (heading: string, onClose: () => void, children: ReactNode) => <div className={`keep-fixed-screen fixed left-0 right-0 top-0 z-40 flex items-end justify-center ${heading === "Moments" ? "pointer-events-none bg-transparent" : "bg-background/80"}`} onClick={heading === "Moments" ? undefined : onClose}><div className={`keep-sheet-panel w-full max-w-[540px] overflow-y-auto rounded-t-lg bg-card px-7 pb-[max(40px,env(safe-area-inset-bottom))] pt-6 ${heading === "Moments" ? "pointer-events-auto max-h-[43dvh] border-t border-border shadow-2xl" : ""}`} onClick={(e) => e.stopPropagation()}><div className="flex items-center justify-between"><h2 className="font-display text-[30px]">{heading}</h2><Button variant="bare" size="icon" aria-label="Close" onClick={onClose}><X /></Button></div>{children}</div></div>;
  const micUnavailable = recorder.supported === false || recorder.status === "denied" || recorder.status === "error";
  const micMessage = recorder.supported === false ? "This browser can't record audio here." : recorder.status === "denied" ? "Microphone access was blocked. You can allow it in your browser settings." : recorder.status === "error" ? "The microphone couldn't start." : "";
  const isRecording = recorder.status === "recording" || recorder.status === "paused";
  const recordingPreparing = recorder.status === "countdown" || recorder.status === "requesting";
  const showCollaborationSpace=!!project.publicationId&&project.collaborativeCreative&&usesRemoteRecording(project);
  const helpLocked = isRecording || recordingPreparing || dictating || !!aiBusy || publishing || busy || !!mediaImport || voiceFinalizing || groupBusy || captionSyncing || !!project.restoreIncomplete || askOpen || (screen === "interview" && !project.interviewWelcomeSeen);
  const changedQuestionHistory = useRef<{slot: string; prompts: string[]}>({slot:"", prompts:[]});
  const canChangeQuestion = screen === "interview" && !!project.interviewQuestion && !aiBusy && !isRecording && recorder.status !== "requesting" && !currentAnswer?.transcript?.trim() && !currentAnswer?.audioUrl && !currentAnswer?.audioId;
  const changeInterviewQuestion = () => {
    if (!canChangeQuestion || !project.interviewQuestion) return;
    const slot = (project.publicationId ?? "local") + ":" + q;
    const history = changedQuestionHistory.current.slot === slot ? changedQuestionHistory.current.prompts : [];
    const prompts = [...history, project.interviewQuestion];
    const replacement = alternateHelpQuestion(project.interviewQuestion, project.occasion, [...project.interviewAnswers.map(answer => answer.question), ...prompts]);
    if (replacement === project.interviewQuestion) return;
    changedQuestionHistory.current = {slot, prompts};
    patch({interviewQuestion: replacement});
    setAiError(null);
  };
  const applyBeautiful = () => {
    if (helpLocked) return;
    setEditorPlaying(false); editorAudioRef.current?.pause(); stopMusicSample(); stopVoiceSample(); setMusicSampling("");
    const change = beautifulKeepSettings(project);
    if (screen === "editor") {
      undoPast.current = [...undoPast.current.slice(-59), takeSnapshot(project)];
      undoFuture.current = [];
      undoLast.current = takeSnapshot({...project, ...change});
      setUndoVersion(v=>v+1);
    }
    patch(change);
    toast.success("Your recommended finishing touches are ready. Your words and recordings are unchanged.");
  };
  const repairStage = screen === "editor" || screen === "card";
  const repairUnavailableReason = !repairStage ? undefined : rec?.demo
    ? "Open your own Keep rather than a sample to run a private repair."
    : !cloudSyncAllowed
      ? "Review the latest saved version of your Keep before running a repair. Your local edits are protected."
      : !project.active || !project.publicationId || !project.draftOwnerId
        ? "Save your Keep to your account first. Then reopen Help so Keep AI can safely check, repair, and back up your changes."
        : undefined;
  const creativeHelp = () => <KeepCreativeHelp
    key={screen} stage={creativeHelpStage(screen)} trigger={screen === "editor" ? "button" : "menu"} mode={project.voiceMode === "together" ? usesRemoteRecording(project) ? "Remote creator" : "Together" : "Solo"}
    disabled={helpLocked || viewingDemo}
    keepId={project.active && autosave.status === "saved" ? project.publicationId : undefined}
    onRepair={repairStage && !repairUnavailableReason ? diagnoseAndRepair : undefined}
    repairUnavailableReason={repairUnavailableReason}
    stepKey={screen === "interview" ? q : screen}
    idle={screen === "interview" && !!project.interviewQuestion && !currentAnswer?.transcript?.trim() && !currentAnswer?.audioUrl && !interviewInputFocused}
    question={project.interviewQuestion} occasion={project.occasion}
    issue={aiError ? "AI question" : micUnavailable && ["interview","record","groupRecord"].includes(screen) ? "Microphone" : helpMediaFailures > 0 && ["memories","editor"].includes(screen) ? "Upload" : screen === "editor" && captionSyncError ? "Rendering" : screen === "card" && publishError ? "Saving" : undefined}
    onAlternate={canChangeQuestion ? changeInterviewQuestion : undefined}
    onSkip={canChangeQuestion ? changeInterviewQuestion : undefined}
    onWrite={screen === "interview" ? () => go("write") : undefined}
    onAi={screen === "message" && project.messageParagraphs.length > 0 ? openAskKeep : undefined}
    onBeautiful={screen === "storyStyle" || screen === "editor" ? applyBeautiful : undefined}
    onRetry={screen === "interview" || screen === "messageGenerating" ? aiError?.retry : screen === "editor" && captionSyncError ? () => void retryCaptionSync() : undefined}
    onVoiceOnly={["record","groupRecord"].includes(screen) && selfieSelected ? useVoiceOnly : undefined}
    onPhotos={screen === "memories" ? () => addInput.current?.click() : undefined}
    onOpen={screen === "editor" || screen === "storyStyle" ? () => { setEditorPlaying(false); editorAudioRef.current?.pause(); stopMusicSample(); stopVoiceSample(); setMusicSampling(""); } : undefined}
  />;
  const accountLink = publishing ? <span className="w-10" /> : <div className="flex items-center gap-1">{showCollaborationSpace&&<KeepOwnerCollaboration keepId={project.publicationId!} recipientName={project.recipientName} compact/>}{creationScreens.includes(screen) ? creativeHelp() : <KeepAppMenu />}</div>;
  const fileInputs = <><input ref={draftInput} type="file" accept=".docx,.pdf,.txt,.md,.rtf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf,text/plain,text/markdown,application/rtf" className="sr-only" aria-label="Upload something you have already written" tabIndex={-1} onChange={(e) => void importDraft(e)} /><input ref={addInput} type="file" accept="image/*,video/mp4,video/quicktime,video/*" multiple className="sr-only" aria-label="Choose photos and videos" tabIndex={-1} onChange={(e) => void addFiles(e)} /><input ref={replaceInput} type="file" accept="image/*,video/mp4,video/quicktime,video/*" className="sr-only" aria-label="Choose a replacement photo or short video" tabIndex={-1} onChange={(e) => { const id = replaceTargetId.current; replaceTargetId.current = null; void addFiles(e, id ?? undefined); }} /></>;

  if (editExpired) return <main className="app-shell flex min-h-dvh flex-col justify-center gap-5 px-8 py-10"><span className="keep-wordmark">Keep</span><h1 className="font-display text-4xl">Your editing window has ended.</h1><p className="text-sm leading-6 text-muted-foreground">Your last published Keep is safe. Unsaved edits will not change what the card opens. Request another approval to continue editing.</p><a href="/app" className="keep-premium-action flex min-h-12 items-center justify-center px-5">Back to My Keeps</a></main>;
  if (resumeError) return <main className="app-shell flex min-h-dvh flex-col px-8 py-10"><header className="flex items-center justify-between"><a href="/app" className="keep-wordmark" aria-label="Keep home">Keep</a><KeepCreativeHelp stage="saving" issue="Saving" onRetry={()=>window.location.reload()}/></header><div className="my-auto max-w-sm"><h1 className="font-display text-[38px] leading-tight">We couldn't open your Keep.</h1><p role="alert" className="mt-5 text-sm leading-7 text-muted-foreground">{resumeError}</p><div className="mt-9 flex flex-col gap-3"><Button variant="keep" size="touch" onClick={() => window.location.reload()}>Try again</Button><a href="/app" className="rounded-xl border border-border px-5 py-3 text-center text-sm">Back to your creations</a></div></div></main>;
  if (!hydrated) return restoringPersonalKeep
    ? <KeepOpeningScreen phase={openingPhase} progress={openingProgress} onBack={() => window.location.assign("/app")} />
    : <KeepLoadingScreen />;
  if (project.restoreIncomplete || repairingRestore) return <main className="app-shell flex min-h-dvh flex-col px-8 py-10">
    <header className="flex items-center justify-between"><a href="/app" className="keep-wordmark" aria-label="Keep home">Keep</a><KeepCreativeHelp stage="saving" issue="Saving" disabled={restoreRetrying} keepId={project.publicationId} onRepair={project.publicationId && project.draftOwnerId ? diagnoseAndRepair : undefined} onRetry={()=>void retryMissingRestore()}/></header>
    <div className="my-auto max-w-sm">
      <h1 className="font-display text-[38px] leading-tight">Let's restore your Keep.</h1>
      <p role="alert" className="mt-5 text-sm leading-7 text-muted-foreground">{project.restoreMissingCount ?? "Some"} saved files could not be opened yet. Your existing draft has not been overwritten. Editing and saving are paused until these files are restored.</p>
      <div className="mt-9 flex flex-col gap-3"><Button variant="keep" size="touch" disabled={restoreRetrying || repairRunning} onClick={() => void retryMissingRestore()}>{restoreRetrying ? <><Loader2 className="size-4 animate-spin" /> Restoring…</> : "Retry restoring files"}</Button><a href="/app" className="rounded-xl border border-border px-5 py-3 text-center text-sm">Back to your creations</a></div>
    </div>
  </main>;
  const onCaptionRecovery = (troubleshoot = false) => {
    if (screen === "preview" || screen === "recipientPreview" || screen === "recipientReveal") {
      leaveKeepFullscreen();
      setHistory([]);
      setScreen("editor");
      resetPageScroll();
    }
    void resyncCaptionsFromVoice(troubleshoot);
  };
  const recoveryStatus = captionRecoveryStatus(project, captionSyncing, captionSyncError);
  const recoveryScreen = isCaptionRecoveryScreen(screen);
  return <main className={`app-shell keep-creator-app keep-creator-app--${screen}`}>{fileInputs}
    {screen==="tier"&&<div className="mx-auto max-w-xl px-6 py-9"><a href="/app" className="keep-wordmark">Keep</a><h1 className="mt-8 font-display text-4xl">Choose your Keep.</h1><p className="mt-3 text-sm text-muted-foreground">Choose the time and voices that feel right for your gift.</p><div className="mt-6 grid gap-3">{(["basic","signature","deluxe"] as const).map(key=>{const p=KEEP_TIERS[key];return <button key={key} className="rounded-xl border border-[#d8cec1] bg-[#fffdf9] p-5 text-left" onClick={()=>{setProject(previous=>applyTier(key,previous));go("recipient");}}><span className="flex items-center justify-between"><strong className="font-display text-2xl">{p.name}</strong><span className="text-lg">{keepMoney(p.price)}</span></span><span className="mt-2 block text-sm text-muted-foreground">{key==="deluxe"?"Unlimited film time · Unlimited contributors":`Up to ${formatKeepTime(p.seconds)} · ${p.contributors} contributor${p.contributors===1?"":"s"}`}</span><span className="mt-1 block text-xs">{p.engraving?"Engraving included":"Classic Keep Card"} · Standard U.S. shipping</span></button>;})}</div><p className="mt-4 text-xs text-muted-foreground">Choose a package to create your Keep. Payment is collected only through secure checkout when orders are open.</p></div>}
    {upgrade&&tier&&<Dialog open onOpenChange={open=>{if(!open&&!upgradeBusy)setUpgrade(null);}}><DialogContent className="max-w-[min(440px,calc(100vw-32px))] bg-[#FFFCF8]"><DialogTitle className="font-display text-3xl">Make room for more.</DialogTitle><DialogDescription>{upgrade.reason} Upgrade to {KEEP_TIERS[upgrade.target].name} for {keepMoney(KEEP_TIERS[upgrade.target].price-KEEP_TIERS[tier].price)} more.</DialogDescription><div className="rounded-xl border border-border p-4 text-sm"><strong>{KEEP_TIERS[upgrade.target].name}</strong><p className="mt-2">{upgrade.target==="deluxe"?"Unlimited film time and contributors.":"Up to 3:00 and two contributors."} Personalized engraving included.</p><p className="mt-2 text-xs text-muted-foreground">{paidTier?"Secure Stripe checkout. Your package changes only after verified payment.":"Your selected package total changes; no payment is collected in this preview."}</p></div><button type="button" disabled={upgradeBusy} className="keep-premium-action min-h-12 w-full" onClick={()=>void confirmTierUpgrade()}>{upgradeBusy?"Opening secure checkout…":`Upgrade · ${keepMoney(KEEP_TIERS[upgrade.target].price-KEEP_TIERS[tier].price)} more`}</button>{tier==="basic"&&upgrade.target==="signature"&&<button type="button" disabled={upgradeBusy} className="min-h-11 text-sm font-semibold text-foreground" onClick={()=>void confirmTierUpgrade("deluxe")}>Choose Deluxe instead · {keepMoney(KEEP_TIERS.deluxe.price-KEEP_TIERS.basic.price)} more</button>}{upgradeError&&<p role="alert" className="text-xs text-destructive">{upgradeError}</p>}<button type="button" disabled={upgradeBusy} className="min-h-11 text-sm text-muted-foreground" onClick={()=>setUpgrade(null)}>Keep my {KEEP_TIERS[tier].name}</button></DialogContent></Dialog>}

    {recipientEditUntil&&!publishing&&<div className="border-b border-border px-3 py-2 text-center text-xs text-muted-foreground">Recipient-approved edit window · ends {editWindowTime(recipientEditUntil)}</div>}
    {project.active && cloudSyncAllowed && !publishing && !viewingDemo && <div className="flex min-h-8 items-center justify-center gap-1.5 border-b border-border/40 bg-background px-4 py-1.5 text-center text-[10px] leading-4 text-muted-foreground" role="status" aria-live="polite">
      {autosave.status === "saved" ? <><Check className="size-3 text-[#827450]" aria-hidden="true"/> Saved to your account · Continue on any device</> : autosave.status === "saving" ? <><Loader2 className="size-3 animate-spin" aria-hidden="true"/> Saving to your account…</> : <><span>{autosave.status==="device"?"Saved on this device · Account backup pending":autosave.status==="failed"?"Save failed · Keep this page open":"Saving paused"}</span><button type="button" className="font-semibold underline" onClick={autosave.retry}>Retry</button></>}
    </div>}
    {!cloudSyncAllowed && !project.restoreIncomplete && <div role="alert" className="mx-4 mt-3 rounded-xl border border-[#AD8F66] bg-[#FFF9F1] px-4 py-3 text-xs leading-5 text-[#594C40]">This Keep has newer changes on another device. Cloud backup is paused to protect the latest version. Your local edits have not been uploaded. <button type="button" className="font-semibold underline" onClick={()=>window.location.reload()}>Review latest version</button></div>}
    {recoveryStatus && recoveryStatus !== "ready" && recoveryScreen && !project.restoreIncomplete && !publishing && !mediaImport && !voiceFinalizing && !(screen === "preview" && viewingDemo) &&
      <KeepCaptionRecovery key={`${screen}:${rec?.audioId ?? rec?.audioUrl ?? ""}`} status={recoveryStatus} progress={captionSyncProgress} errorMessage={captionSyncErrorMessage} troubleshooting={captionTroubleshooting} onResync={() => onCaptionRecovery()} onTroubleshoot={() => onCaptionRecovery(true)} /> }
    {mediaPendingError && !mediaImport && <div role="alert" className="mx-4 mt-3 rounded-xl border border-[#AD8F66] bg-[#FFF9F1] px-4 py-3 text-xs leading-5 text-[#594C40]">{mediaPendingError} <button type="button" className="font-semibold underline" onClick={() => void runMomentImport()}>Resume adding moments</button></div>}
    {publishing && <KeepFinishingDialog savingStatus={publishStatus} />}
    {mediaImport && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 px-6 backdrop-blur-[4px]" role="status" aria-live="polite" aria-label="Adding selected photos and videos to Keep">
      <div className="w-full max-w-xs rounded-[22px] border border-[#DED4C8] bg-[#F7F5F2] px-7 py-8 text-center text-[#181614] shadow-[0_25px_80px_rgba(0,0,0,.27)]">
        <Loader2 className="mx-auto mb-5 size-7 animate-spin text-[#7B6551]" />
        <p className="font-display text-[27px] leading-tight">Adding your moments.</p>
        <p className="mt-3 text-[13px] leading-5 text-[#73695F]">{mediaImport.detail ?? `Checking and adding ${mediaImport.total === 1 ? "your moment" : `${mediaImport.total} moments`} to Keep…`}</p>
        {mediaImport.compressionPercent !== undefined && <p className="mt-2 text-[12px] tabular-nums text-[#73695F]">{mediaImport.compressionPercent}% compressed</p>}
        <div className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-[#E7DED4]"><div className="h-full rounded-full bg-[#6A5849] transition-[width] duration-200" style={{ width: `${(mediaImport.completed / mediaImport.total) * 100}%` }} /></div>
        <p className="mt-3 text-xs tabular-nums text-[#73695F]">{mediaImport.completed} of {mediaImport.total} added</p>
        <p className="mt-3 text-[11px] text-[#8B8177]">{mediaImport.deviceBackedUp ? "Your originals are saved on this device. If interrupted, Keep will resume when you return." : "Keep this page open until your selection is safely backed up."}</p>
      </div>
    </div>}
    <div key={screen} className={`page-enter keep-screen keep-screen--${screen}`}
      style={screen === "interview" && interviewViewport ? {
        "--keep-interview-height": `${interviewViewport.height}px`,
        "--keep-interview-top": `${interviewViewport.top}px`,
      } as CSSProperties : undefined}>
    {screen === "you" && <>{top()}<div className="px-7 pt-8">{title("Your space", "Your Keeps.", "The things worth keeping, all in one place.")}<div className="mt-12 border-t border-border">{[{ label: "My cards", Icon: Radio }, { label: "Downloads & backups", Icon: Download }, { label: "Privacy", Icon: LockKeyhole }, { label: "Help", Icon: CircleHelp }].map(({ label, Icon }) => <Button key={label} variant="bare" className="flex h-17 w-full justify-between border-b border-border px-0 text-sm font-normal" onClick={() => setSetting(label)}><span className="flex items-center gap-4"><Icon className="size-4 text-accent" />{label}</span><ChevronRight className="size-4 text-muted-foreground" /></Button>)}{project.active && <Button variant="bare" className="flex h-17 w-full justify-between border-b border-border px-0 text-sm font-normal text-destructive" onClick={() => { if (!window.confirm("Delete your draft Keep? Recordings and photos added to it will be removed from this device.")) return; discard(project); clearDraft(project.publicationId); setProject({...newProject(),draftOwnerId:project.draftOwnerId}); void activeKeepSession().then(session=>session&&removeCloudDraft(session)).catch(()=>toast.error("Cloud draft could not be deleted.")); toast.success("Draft deleted"); }}><span className="flex items-center gap-4"><Trash2 className="size-4" />Delete draft Keep</span></Button>}</div><p className="mt-9 text-xs leading-6 text-muted-foreground">Your Keeps are private.</p></div>{setting && sheet(setting, () => setSetting(""), <><p className="mt-5 text-sm leading-7 text-muted-foreground">{setting === "Privacy" ? "Your working draft is saved on this device and can sync to your signed-in Keep account. Published Keeps use private viewing links; anyone with a link can view that Keep, so share it intentionally." : setting === "My cards" ? "Digital Keeps can be viewed and managed in My Keeps. Physical card ordering and fulfillment are not yet live." : setting === "Downloads & backups" ? "Keep saves drafts on this device and syncs to your account when signed in. If an upload is still in progress, keep this browser's data until backup finishes. Finished Keeps are saved online. Find your Keep and its private viewing link in My Keeps. Previously saved MP4 films remain available when present." : "If something doesn't work, don't clear your browser data. Return to My Keeps and preserve your draft. Open Help during creation for guidance, or visit Support to reach the Keep team."}</p><Button variant="quiet" className="mt-8 w-full" onClick={() => setSetting("")}>Done</Button></>)}</>}
    {screen === "detail" && <>{top("READY")}<div className="relative mx-4 h-[min(55dvh,520px)] overflow-hidden"><img src={memoryImages[0]} alt="Couple at the coast, illustrative prototype photograph" className="h-full w-full object-cover" /><div className="absolute inset-0 photo-bottom" /><div className="absolute bottom-8 left-6"><p className="eyebrow text-foreground">ANNIVERSARY · 2026</p><h1 className="display mt-3 text-5xl">HANNA</h1><p className="mt-3 text-sm">from Alex · 2:30</p></div></div><div className="space-y-3 px-6 pt-7">{nextButton("Play Keep", () => { setViewingDemo(true); go("preview"); })}<Button variant="quiet" size="touch" className="w-full" onClick={editDemoCopy}><Settings2 /> Edit a copy</Button><Button variant="bare" size="touch" className="w-full" asChild><Link to="/recipient" search={{ keep: "" }}><Radio /> View as recipient</Link></Button></div></>}
    {screen === "recipient" && <>{top("01 / 05")}<div className="px-7 pb-12 pt-11">
      {title("Begin with someone", "Who is this Keep for?")}<KeepPhoneTip />
      <div aria-label="Who is this Keep for?" className="space-y-7">
        {relationshipGroups.map((group) => <section key={group.title} aria-label={group.title}>
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[.14em] text-[#817365]">{group.title}</h2>
          <div className="space-y-3" role="group" aria-label={group.title + " relationships"}>
            {Array.from({ length: Math.ceil(group.options.length / 2) }, (_, i) => group.options.slice(i * 2, i * 2 + 2))
              .map((row) => <div key={row.join("|")}>
                <div className="grid grid-cols-2 gap-3">
                  {row.map((relationship) => <KeepRecipientChoice key={relationship}
                    relationship={relationship} selected={chosenRelationship === relationship}
                    onClick={() => {
                      patch({ relationship, ...(relationship === "Myself" ? { recipientName: "Myself" }
                        : chosenRelationship === "Myself" ? { recipientName: "" } : {}) });
                      if (relationship !== "Someone else") setOtherRelationship("");
                      else if (savedCustomRelationship) setOtherRelationship(savedCustomRelationship);
                    }} />)}
                </div>
                {row.some((relationship) => relationship === chosenRelationship) && (
                  <div id="recipient-details" role="region" aria-label="Next, personalize your Keep"
                    className="page-enter mt-3 rounded-[18px] border border-[#D7C9B9] bg-[#F2EDE6] px-5 py-5 shadow-sm">
                    {chosenRelationship === "Someone else" && <div className="mb-6">
                      <label htmlFor="other-relationship" className="block text-[11px] font-semibold uppercase tracking-[.14em] text-[#746658]">Who are they to you?</label>
                      <input id="other-relationship"
                        value={otherRelationship || savedCustomRelationship}
                        onChange={(e) => {
                          if (savedCustomRelationship) patch({ relationship: "Someone else" });
                          setOtherRelationship(e.target.value.slice(0, 50));
                        }}
                        placeholder="My coach" autoComplete="off"
                        className="mt-3 w-full rounded-xl border border-[#CBBCAE] bg-white px-4 py-3 font-display text-[26px] text-[#241F19] outline-none focus:border-[#6A5849] focus:ring-2 focus:ring-[#6A5849]/20" />
                    </div>}
                    {chosenRelationship !== "Myself" ? <>
                      <label htmlFor="recipient-name" className="block text-[11px] font-semibold uppercase tracking-[.14em] text-[#746658]">What's their name?</label>
                      <input id="recipient-name" value={name}
                        onChange={(e) => patch({ recipientName: e.target.value.slice(0, 60) })}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); completeRecipient(); } }}
                        enterKeyHint="done"
                        placeholder="Type their name here" autoComplete="off"
                        className="mt-3 w-full rounded-xl border border-[#CBBCAE] bg-white px-4 py-3 font-display text-[26px] text-[#241F19] outline-none focus:border-[#6A5849] focus:ring-2 focus:ring-[#6A5849]/20" />
                      <p className="mt-3 text-xs leading-5 text-[#766A60]">This name will appear throughout your Keep.</p>
                    </> : <p className="text-sm leading-6 text-[#66584C]">A Keep for yourself. You're ready for the next step.</p>}
                    <div className="mt-6">{nextButton("Continue", completeRecipient, !recipientReady)}</div>
                  </div>
                )}
              </div>)}
          </div>
        </section>)}
      </div>
    </div></>}
    {screen === "occasion" && <>{top("02 / 05")}<div className="px-7 pb-12 pt-11">
      {title("Give it a moment", "What are you keeping?", "Choose an occasion or moment.")}
      <KeepOccasionChoices occasion={project.occasion} occasionDetail={project.occasionDetail} onChange={patch}
        continueButton={(disabled) => nextButton("Continue", () => {
          const isOther = chosenKeepOccasion(project.occasion) === "Other";
          const detail = (project.occasionDetail || (isOther && project.occasion !== "Other" ? project.occasion : "")).trim();
          patch({ occasion: isOther ? detail : project.occasion, occasionDetail: detail });
          go("voices");
        }, disabled)} />
    </div></>}
    {screen === "voices" && <>{top("03 / 05")}<div className="mx-auto max-w-[620px] px-7 pb-12 pt-9">
      {title("The voices behind it", "Will anyone create this Keep with you?", "Most Keeps are made by one person. You can also bring several voices together in one gift.")}
      <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Choose how many voices">
        <button type="button" aria-pressed={project.voiceMode !== "together"} onClick={() => patch({voiceMode:"solo"})}
          className={`keep-step-choice group ${project.voiceMode !== "together" ? "keep-step-choice--active" : "keep-step-choice--light"}`}>
          <span className="keep-step-choice__top">
            <span className="keep-step-choice__icon"><Mic className="size-6" strokeWidth={1.6}/></span>
            <span className="keep-step-choice__arrow" aria-hidden="true"><ArrowRight className="size-5" strokeWidth={1.6}/></span>
          </span>
          <span className="keep-step-choice__eyebrow">A PERSONAL MESSAGE</span>
          <strong className="keep-step-choice__title">Just me</strong>
          <span className="keep-step-choice__description">One voice, one heartfelt message.</span>
        </button>
        <button type="button" aria-pressed={project.voiceMode === "together"} onClick={() => requestContributor("together")}
          className={`keep-step-choice group ${project.voiceMode === "together" ? "keep-step-choice--active" : "keep-step-choice--light"}`}>
          <span className="keep-step-choice__top">
            <span className="keep-step-choice__icon font-display text-3xl leading-none">♡</span>
            <span className="keep-step-choice__arrow" aria-hidden="true"><ArrowRight className="size-5" strokeWidth={1.6}/></span>
          </span>
          <span className="keep-step-choice__eyebrow">SHARE THE STORY</span>
          <strong className="keep-step-choice__title">Create together</strong>
          <span className="keep-step-choice__description">Different voices. One beautiful Keep.</span>
        </button>
      </div>
      {project.voiceMode === "together" && <KeepCollaborativeVoices
        contributors={project.contributors ?? []}
        location={project.voiceRecordingLocation}
        onRename={(id, name) => patch({ contributors: (project.contributors ?? []).map(person => person.id === id ? { ...person, name } : person) })}
        onRelationship={(id,relationship)=>patch({contributors:(project.contributors??[]).map(p=>p.id===id?{...p,relationship}:p)})}
        onAdd={() => requestContributor("add")}
        onRemove={(id) => patch({ contributors: (project.contributors ?? []).filter(person => person.id !== id) })}
        onLocationChange={(voiceRecordingLocation) => patch({ voiceRecordingLocation })}
      />}
      <div className="mt-7">
        <Button type="button" variant="keep" size="touch" className="keep-voices-continue"
          onClick={() => {if(!blockTierViolation(project))go("intent");}}
          disabled={project.voiceMode === "together" && ((project.contributors?.length ?? 0) < 2 || (project.contributors ?? []).some(p => !p.name.trim()) || new Set((project.contributors ?? []).map(p => p.name.trim().toLowerCase())).size !== (project.contributors?.length ?? 0))}>
          Continue <span className="keep-voices-continue__arrow" aria-hidden="true"><ArrowRight strokeWidth={1.6} /></span>
        </Button>
      </div>
    </div></>}
    {screen === "intent" && <>{top("04 / 05")}
      <KeepHeartAndFeelings intent={project.intent} selected={project.recipientFeelings ?? []}
        forSelf={project.relationship === "Myself"} dictating={dictating && dictationTargetRef.current === "intent"}
        onIntentChange={(intent) => patch({ intent })} onToggleDictation={() => toggleDictation("intent")}
        onFeelingsChange={(recipientFeelings) => patch({ recipientFeelings })} onContinue={() => {if(project.voiceMode==="together"&&!project.collaborativeCreative&&!project.messageParagraphs.length&&!project.contributors?.some(p=>p.story)){patch({independentContributions:true,collaborativeCreative:true,voiceRecordingLocation:"remote"});}go(project.voiceMode==="together"?"collaboration":"path");}} />
    </>}
    {screen === "collaboration" && <KeepCreativeCollaboration project={project} renderHeader={(onBack,helpMenu)=>top(undefined,onBack,<>{showCollaborationSpace&&<KeepOwnerCollaboration keepId={project.publicationId!} recipientName={project.recipientName} compact/>}{helpMenu}</>)} onChange={patch} onComplete={change=>{patch(change);setActiveParagraph(0);go(change.independentContributions?"remoteInvite":"message");}}/>}
    {screen === "path" && <>{top("05 / 05")}<div className="px-7 pt-11">
      {title("The heart of it", "What do you want to say?")}
      <div className="keep-creator-path-options grid grid-cols-1 gap-3">
        <button type="button" className="keep-step-choice keep-step-choice--featured group" onClick={startInterview}>
          <span className="keep-step-choice__top">
            <span className="keep-step-choice__icon"><Sparkles className="size-6" strokeWidth={1.6}/></span>
            <span className="keep-step-choice__arrow" aria-hidden="true"><ArrowRight className="size-5" strokeWidth={1.6}/></span>
          </span>
          <span className="keep-step-choice__eyebrow">GUIDED BY KEEP</span>
          <strong className="keep-step-choice__title">Help me find the words</strong>
          <span className="keep-step-choice__description">A few thoughtful questions to guide you.</span>
        </button>
        <button type="button" className="keep-step-choice keep-step-choice--light group" onClick={() => go(project.voiceMode==="together"?"collaboration":"write")}>
          <span className="keep-step-choice__top">
            <span className="keep-step-choice__icon font-display text-3xl leading-none">“</span>
            <span className="keep-step-choice__arrow" aria-hidden="true"><ArrowRight className="size-5" strokeWidth={1.6}/></span>
          </span>
          <span className="keep-step-choice__eyebrow">IN YOUR OWN WORDS</span>
          <strong className="keep-step-choice__title">I know what I want to say</strong>
          <span className="keep-step-choice__description">Speak, type, or upload your words.</span>
        </button>
      </div>
    </div></>}
    {screen === "interview" && <div
      className={`keep-interview-screen flex min-h-0 w-full flex-col bg-background ${interviewCompact ? "keep-interview-screen--compact" : ""}`}
    >
      {top()}
      <div className="keep-interview-progress">
        <div className="keep-interview-progress__line">
          <p className="keep-interview-progress__count">Question {q + 1} · 8–10 total</p>
          {interviewCompact && <button type="button" className="keep-interview-progress__done" onPointerDown={e => e.preventDefault()} onClick={() => { interviewAnswerRef.current?.blur(); setInterviewInputFocused(false); }}>Done typing</button>}
        </div>
        <div className="keep-interview-progress__track grid h-[5px] gap-1.5" style={{ gridTemplateColumns: "repeat(10, minmax(0, 1fr))" }}
             role="progressbar" aria-label="Interview progress" aria-valuemin={0}
             aria-valuemax={10} aria-valuenow={Math.min(q + 1, 10)}
             aria-valuetext={`Question ${q + 1} of 8 to 10. Some stories need one or two extra questions.`}>
          {Array.from({ length: 10 }, (_, i) =>
            <span key={i} className={`h-[4px] rounded-full ${i < completedAnswers ? "bg-accent" : i === q ? "bg-accent/60" : "bg-border"}`} />)}
        </div>
      </div>
      <div ref={interviewBodyRef} className="keep-interview-body thin-scroll">
      <div key={q} className="keep-interview-question">
        {!aiReady ? <div className="mx-auto max-w-md py-4 text-center page-enter">
          <h1 className="font-display text-3xl leading-tight">Let's find your words another way.</h1>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">The guided interview is temporarily unavailable. You can still write your message.</p>
        </div> : aiBusy === "start" || aiBusy === "next" ? <div className="mx-auto max-w-md py-8 text-center page-enter">
          {wave(17,true)}
          <p className="mt-5 font-display text-2xl">{aiBusy === "start" ? "Getting ready to listen…" : "Thinking about your words…"}</p>
        </div> : !project.interviewQuestion ? <div className="mx-auto max-w-md py-8 text-center">
          <p className="font-display text-2xl">{aiError ? "Let's try that again." : "Ready when you are."}</p>
          {!aiError && project.interviewWelcomeSeen && <Button variant="bare" size="sm" className="mt-4 text-accent" onClick={requestFirstInterviewQuestion}><RotateCcw /> Load your first question</Button>}
        </div>
        : <div className="mx-auto max-w-md page-enter">
          <p className="keep-interview-question__eyebrow">A question for you</p>
          <h1 id="keep-interview-question" className="keep-interview-question__title" aria-live="polite">{project.interviewQuestion}</h1>
          <Button variant="bare" size="sm" className="mt-3 px-0 text-accent" onClick={changeInterviewQuestion} disabled={!canChangeQuestion}><RotateCcw /> Change question</Button>
          {!canChangeQuestion && !!currentAnswer?.transcript?.trim() && <p id="keep-change-question-note" className="mt-1 text-xs text-muted-foreground">Finish this answer before changing questions.</p>}
          {currentAnswer?.audioUrl && !isRecording && !interviewCompact && <KeepRecordedAnswerPlayer
            key={currentAnswer.audioUrl} src={currentAnswer.audioUrl} durationSec={currentAnswer.durationSec} />}
          {aiBusy === "transcribe" && <p role="status" className="mt-5 text-sm text-accent animate-pulse">Turning your recording into words…</p>}
          {micUnavailable && !interviewCompact && <p className="mt-4 text-xs leading-5 text-muted-foreground">{micMessage} You can type your answer instead.</p>}
        </div>}
        {aiError && aiReady && <div className="mx-auto mt-5 max-w-md border-l-2 border-accent pl-4 text-left" role="alert">
          <p className="text-sm leading-6">{aiErrorText}</p>
          <Button variant="bare" size="sm" className="mt-2 px-0 text-accent" onClick={aiError.retry}><RotateCcw /> Retry</Button>
        </div>}
      </div>
      <div className="keep-interview-response">
        <div className="keep-interview-response__inner mx-auto max-w-md">
          {!aiReady ? <Button variant="keep" size="touch" className="keep-interview-response__primary" onClick={() => go("write")}><span>Write my message instead</span><span className="keep-interview-response__icon"><ArrowRight strokeWidth={1.5}/></span></Button>
          : isRecording ? <div className="keep-interview-response__recording">
            <p role="status" className="keep-interview-response__recording-status"><span className="keep-interview-response__recording-dot" aria-hidden="true" /> Recording <span className="keep-interview-response__timer">{fmt(recorder.elapsed)}</span></p>
            <Button variant="keep" size="touch" className="keep-interview-response__primary" onClick={() => void stopAnswer()}><span className="keep-interview-response__icon"><Square fill="currentColor" strokeWidth={1.5}/></span> Stop recording</Button>
          </div> : !project.interviewQuestion ? <Button variant="quiet" size="touch" className="keep-interview-response__secondary" onClick={() => go("write")}>Write my message instead <ArrowRight strokeWidth={1.5}/></Button>
          : <>
            {aiBusy !== "transcribe" && <div className="keep-interview-response__paper">
              <label htmlFor="keep-interview-answer" className="keep-interview-response__label">Your answer</label>
              <textarea ref={interviewAnswerRef} id="keep-interview-answer" aria-label="Your answer" aria-describedby={aiBusy === "start" || aiBusy === "next" ? undefined : "keep-interview-question"} disabled={aiBusy === "start" || aiBusy === "next"} value={currentAnswer?.transcript ?? ""}
                onChange={(e) => setTypedAnswer(e.target.value)}
                onFocus={() => setInterviewInputFocused(true)}
                onBlur={() => setInterviewInputFocused(false)}
                placeholder="Begin in your own words…"
                rows={interviewCompact ? 2 : 4}
                className="keep-interview-response__input thin-scroll"
              />
            </div>}
            <div className="keep-interview-response__actions">
              {currentAnswer?.transcript?.trim()
                ? <Button variant="keep" size="touch" className="keep-interview-response__primary" disabled={!!aiBusy} onPointerDown={e => { if (interviewInputFocused) e.preventDefault(); }} onClick={nextQuestion}>Continue <span className="keep-interview-response__icon"><ArrowRight strokeWidth={1.5}/></span></Button>
                : !micUnavailable && aiBusy !== "transcribe"
                  ? <Button variant="keep" size="touch" className="keep-interview-response__primary" disabled={!!aiBusy || recorder.status === "requesting" || recorder.supported === null} onClick={() => void startAnswer()}><span className="keep-interview-response__icon"><Mic strokeWidth={1.6}/></span>{recorder.status === "requesting" ? "Waiting for microphone…" : "Speak your answer"}</Button>
                  : aiBusy === "transcribe" ? <p className="keep-interview-response__saving" role="status">Saving your words…</p> : null}
              {!interviewCompact && (currentAnswer?.transcript?.trim() ? !micUnavailable : true) && !micUnavailable && !!currentAnswer?.transcript?.trim() && <Button variant="bare" size="sm" className="keep-interview-response__secondary" disabled={!!aiBusy} onClick={() => void startAnswer()}><Mic strokeWidth={1.5}/> Record again</Button>}
              {!interviewCompact && <Button variant="bare" size="sm" className="keep-interview-response__secondary keep-interview-response__alternative" onClick={() => go("write")}>Write my message instead <ArrowRight strokeWidth={1.5}/></Button>}
            </div>
          </>}
        </div>
      </div>
      </div>
    </div>}
    {screen === "interview" && q === 0 && !project.interviewWelcomeSeen &&
      <KeepInterviewIntro onReady={acknowledgeInterviewTips} />}
    {screen === "summary" && <>{top()}
      <KeepInterviewSummary
        summary={project.interviewSummary}
        originalSummary={project.interviewSummaryOriginal}
        aiReady={aiReady}
        onChange={updateInterviewSummary}
        onRefine={(summary, instruction) => fetchSummaryRefinement(aiContext(), summary, instruction)}
        onCreate={createAiMessage}
        onWrite={() => go("write")}
      />
    </>}
    {screen === "messageGenerating" && <div className="relative flex keep-min-screen flex-col overflow-hidden px-7 pb-[max(40px,env(safe-area-inset-bottom))] pt-[max(36px,env(safe-area-inset-top))]">
      <div className="pointer-events-none absolute inset-x-[-25%] top-[20%] h-72 rounded-full bg-accent/[0.06] blur-3xl" />
      <div className="relative z-10 flex items-center justify-between"><span className="brand">Keep</span>{creativeHelp()}</div>
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center text-center">
        <div className="mb-10 flex size-20 items-center justify-center rounded-full border border-accent/25 bg-accent/[0.04]"><Sparkles className="size-7 animate-pulse text-accent" /></div>
        <h1 className="display max-w-sm text-[clamp(48px,13vw,68px)] leading-[0.98]">Putting your words together.</h1>
        {aiBusy === "draft" && <div className="mt-9 w-full max-w-xs">
          {wave(23, true)}
          <div className="mt-4 text-center text-sm text-muted-foreground">Shaping your story into words</div>
        </div>}
        {aiError?.kind === "draft" && <div className="mt-10 w-full max-w-sm border-l border-accent pl-4 text-left page-enter" role="alert"><p className="text-sm leading-6 text-foreground/85">{aiErrorText}</p><div className="mt-3 flex gap-4"><Button variant="bare" size="sm" className="px-0 text-accent" onClick={aiError.retry}><RotateCcw /> Try again</Button><Button variant="bare" size="sm" className="px-0 text-muted-foreground" onClick={back}>Back</Button></div></div>}
      </div>
    </div>}
    {screen === "write" && <>{top("05 / 05")}
      <KeepWritingStep
        text={project.writtenText}
        tier={tier}
        opening={project.openingMessage}
        onUpgrade={tier==="basic"||tier==="signature"?()=>offerUpgrade(tier==="basic"?"signature":"deluxe","If you’d like more film time, you can upgrade without losing your draft."):undefined}
        mode={writeInputMode}
        dictating={dictating}
        busy={busy}
        uploadedName={uploadedDraftName}
        onSpeak={() => { setWriteInputMode("speak"); toggleDictation("write"); }}
        onType={() => { setWriteInputMode("type"); if (dictationRef.current && dictating) dictationRef.current.stop(); window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your message"]')?.focus(), 0); }}
        onUpload={() => draftInput.current?.click()}
        onTextChange={(text) => { setWriteInputMode("type"); patch({ writtenText: text }); }}
        onClear={() => { patch({ writtenText: "" }); setUploadedDraftName(""); setWriteInputMode("type"); }}
        onContinue={() => {
          const paras = project.writtenText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
          patch({ messageParagraphs: paras, messageSource: "own", paragraphSpeakers: paras.map((_,i)=>project.contributors?.[i % Math.max(1,project.contributors?.length ?? 0)]?.id ?? "") });
          setActiveParagraph(0); go("message");
        }}
      />
    </>}
    {screen === "message" && project.collaborativeCreative && project.messageSource === "own" && <>{top()}<div className="mx-auto max-w-[650px] space-y-5 px-7 pb-12 pt-9">{title("", "Let’s finish your message.", "Everyone’s answers are saved. Keep needs to turn them into a written transcript before anyone approves or records.")}<button type="button" className="keep-message-actions__primary w-full" onClick={()=>go("collaboration")}><span>Regenerate transcript</span><span className="keep-message-actions__arrow" aria-hidden="true"><Sparkles size={19}/></span></button></div></>}
    {screen === "message" && !(project.collaborativeCreative && project.messageSource === "own") && <>{top()}
      <div className="keep-message-review mx-auto max-w-[650px] px-7 pb-32 pt-9">
        {title("", project.messageSource === "own" ? "Your message." : "Your message is ready.", isTogether ? project.collaborativeCreative ? "Everyone’s stories are woven into one message. Review each person’s words before recording." : "Make these words your own, or let Keep AI help. Choose who reads each paragraph, adding or splitting paragraphs when the speaker changes. Record each part separately." : "These are your words. Make them yours, or let Keep help you shape them.")}
        {isTogether&&!project.collaborativeCreative&&!hasSavedVoice(project)&&<button type="button" className="mb-4 keep-message-actions__secondary w-full" onClick={()=>go("collaboration")}>Create this Keep together · gather everyone’s memories <ArrowRight size={18}/></button>}
        {project.collaborativeCreative&&<button type="button" className="mb-4 keep-message-actions__secondary w-full" onClick={()=>go("collaboration")}>Regenerate transcript <Sparkles size={18}/></button>}
        <KeepLengthGuide text={project.messageParagraphs.join(" ")} contributorCount={isTogether ? project.contributors?.length ?? 1 : 1} tier={tier} opening={project.openingMessage} className="mb-6" />
        <button type="button" onClick={openAskKeep} className="group mb-6 flex min-h-[82px] w-full items-center gap-4 rounded-2xl border border-[#C5B6A1] bg-[#28231F] px-5 text-left text-[#FAF8F5] shadow-[0_10px_26px_rgba(38,31,25,.13)] transition-transform active:scale-[.99]">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full border border-[#C9B69C]/40 bg-[#C9B69C]/15"><Sparkles className="size-6 text-[#E7D4B7]" strokeWidth={1.6}/></span>
          <span className="flex min-w-0 flex-1 flex-col gap-1"><strong className="text-[15px] font-medium">Ask Keep AI</strong><small className="text-[11px] leading-4 text-[#C8BCAD]">Find the ideal length and make the words feel more like yours</small></span>
          <ArrowRight className="size-5 shrink-0 text-[#D9C6AA] transition-transform group-hover:translate-x-1"/>
        </button>
        {appliedAiOriginal && appliedAiOriginal.changedIndexes.length > 0 && <div className="mb-5 flex items-start gap-3 rounded-xl border border-[#C9B092] bg-[#F3E9DB] px-4 py-3">
          <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-[#44382B] text-white"><Check className="size-3.5" /></span>
          <p className="text-[12px] leading-5 text-[#554639]"><strong className="font-semibold">Keep AI updated your message.</strong> The revised wording is highlighted below. Tap any highlighted paragraph to edit it yourself.</p>
        </div>}
        {project.messageParagraphs.length>1 && <KeepTranscriptOrder allowSolo key={project.publicationId} project={project} onApply={change => {
          patch(change);
          setActiveParagraph(0);
          setAppliedAiOriginal(null);
          setEditingAiParagraph(null);
          setAskSuggestion(null);
          setRemoteReviewFinished(false);
        }}/>}
        <div className="keep-message-paragraphs">
          {project.messageParagraphs.map((p, i) => {
            const highlighted = !!appliedAiOriginal?.changedIndexes.includes(i) && editingAiParagraph !== i && appliedAiOriginal.before[i] !== p;
            return <div key={i} className={`keep-message-paragraph${highlighted ? " keep-message-paragraph--revised" : ""}`}>
              <div className="keep-message-paragraph__head flex-wrap">
                <span>Paragraph {String(i + 1).padStart(2, "0")}</span>
                <div className="flex flex-wrap items-center justify-end gap-x-2">
                  {highlighted ? <button type="button" aria-label={`Edit updated paragraph ${i + 1}`} className="keep-message-paragraph__status min-h-11" onClick={() => { setActiveParagraph(i); setEditingAiParagraph(i); }}><Sparkles size={13} strokeWidth={1.6} aria-hidden="true" /> AI edited · Edit</button>
                  : <label className="keep-message-paragraph__status min-h-11 cursor-text" htmlFor={`keep-message-paragraph-${i}`}><Settings2 size={14} strokeWidth={1.5} aria-hidden="true" /> Edit</label>}
                  <button type="button" aria-label={`Delete paragraph ${i + 1}`} title={transcriptOrderLocked(project) ? "Paragraphs are locked after recording" : "Delete paragraph"} disabled={deletingParagraph || transcriptOrderLocked(project) || (project.messageParagraphs.length === 1 && !p.trim())} onClick={() => void removeMessageParagraph(i)} className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-1 text-[11px] font-medium normal-case tracking-normal text-[#93554B] hover:text-[#773C33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8B7157] disabled:opacity-35">
                    <Trash2 size={15} strokeWidth={1.6} aria-hidden="true" /><span>Delete</span>
                  </button>
                </div>
              </div>
              {highlighted ? <button type="button" aria-label={`Review updated paragraph ${i + 1}`} className="keep-message-paragraph__revision" onClick={() => { setActiveParagraph(i); setEditingAiParagraph(i); }}>
                <p className="keep-message-copy__revised"><KeepWordChanges before={appliedAiOriginal!.before[i] ?? ""} after={p}/></p>
              </button> : <>
                <div className="keep-message-copy">
                  <div aria-hidden="true" className="keep-message-copy__measure">{p || " "}{" "}</div>
                  <textarea id={`keep-message-paragraph-${i}`} aria-label={`Message paragraph ${i + 1}`} rows={2}
                value={p} onFocus={() => setActiveParagraph(i)} onChange={(event) => {
                  patch({ messageParagraphs: project.messageParagraphs.map((item,j) => i === j ? event.target.value : item) });
                  if (appliedAiOriginal?.changedIndexes.includes(i)) setAppliedAiOriginal((old) => old ? { ...old, changedIndexes: old.changedIndexes.filter((j) => j !== i) } : null);
                }}
                className="keep-message-copy__input" placeholder="Write your next thought…" />
                </div>
              </>}
              {isTogether && <label className="keep-message-paragraph__speaker"><span className="font-medium">{project.collaborativeCreative?"Words by":"Read by"}</span><select aria-label={`Speaker for paragraph ${i+1}`} value={speakerFor(i)} onChange={event=>patch({paragraphSpeakers:project.messageParagraphs.map((_,j)=>j===i?event.target.value:speakerFor(j))})} className="keep-message-paragraph__speaker-select">{(project.contributors ?? []).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
            </div>;
          })}
        </div>
        <div className="keep-message-actions">
        {isTogether && project.messageParagraphs.length===1 && <button type="button" className="keep-message-actions__secondary" onClick={()=>{ const paragraphs=splitForVoices(project.messageParagraphs[0]??"",(project.contributors??[]).length); if(paragraphs.length<2){toast.info("Add another paragraph to give someone else a turn.");return;} patch({messageParagraphs:paragraphs,paragraphSpeakers:paragraphs.map((_,i)=>project.contributors?.[i%(project.contributors?.length??1)]?.id??"")}); }}><span>Split this message into speaking parts</span><span className="keep-message-actions__secondary-icon" aria-hidden="true"><ArrowRight size={17} strokeWidth={1.6}/></span></button>}
        <button type="button" className="keep-message-actions__secondary" onClick={() => { patch({ messageParagraphs: [...project.messageParagraphs, ""], paragraphSpeakers: [...project.messageParagraphs.map((_,i)=>speakerFor(i)),project.contributors?.[project.messageParagraphs.length % Math.max(1,project.contributors?.length ?? 0)]?.id ?? ""] }); setActiveParagraph(project.messageParagraphs.length); }}>
          <span className="keep-message-actions__secondary-icon" aria-hidden="true"><Plus size={18} strokeWidth={1.6}/></span><span>Add paragraph</span>
        </button>
        {isTogether && (project.contributors??[]).some(person=>!project.messageParagraphs.some((p,i)=>p.trim()&&speakerFor(i)===person.id)) && <p className="keep-message-actions__note">Every contributor needs their own speaking part.</p>}
        {isTogether && project.messageParagraphs.filter(p=>p.trim()).length < 2 && <p className="keep-message-actions__note">Create at least two speaking parts so everyone can take a turn.</p>}
        <button type="button" className="keep-message-actions__primary" onClick={() => {
          patch({ messageParagraphs: project.messageParagraphs.filter((p) => p.trim()), paragraphSpeakers: project.messageParagraphs.map((p,i)=>p.trim()?speakerFor(i):"").filter(Boolean) });
          setAppliedAiOriginal(null);
          setRemoteReviewFinished(false);
          if(usesRemoteRecording(project))patch({remoteReviewFinished:false,remoteInviteStep:0});
          go(nextAfterMessage(project, returnToEditorAfterRecording));
        }} disabled={deletingParagraph || !project.messageParagraphs.some((p) => p.trim()) || (isTogether && (project.contributors??[]).some(person=>!project.messageParagraphs.some((p,i)=>p.trim()&&speakerFor(i)===person.id)))}>
          <span>{nextAfterMessage(project, returnToEditorAfterRecording) === "memories" ? "Choose photos & videos" : isTogether ? project.voiceRecordingLocation==="remote" ? project.collaborativeCreative ? "Review & approve together" : "Record yours & invite others" : "Record together" : "Record Your Keep"}</span>
          <span className="keep-message-actions__arrow" aria-hidden="true"><ArrowRight size={19} strokeWidth={1.6}/></span>
        </button>
        </div>
      </div>
      {askOpen && <KeepAskAIModal
        paragraphs={project.messageParagraphs}
        opening={project.openingMessage}
        activeParagraph={activeParagraph}
        speakerNames={isTogether ? project.messageParagraphs.map((_, i) => project.contributors?.find(person => person.id === speakerFor(i))?.name ?? "") : undefined}
        onParagraph={setActiveParagraph}
        busy={askBusy}
        error={askError}
        suggestion={askSuggestion}
        instruction={askLastInstruction}
        scope={askLastScope}
        onAction={(instruction, scope) => { void askKeep(instruction, scope); }}
        onApply={applyAskSuggestion}
        onBackToChoices={() => { setAskSuggestion(null); setAskError(""); }}
        onDismiss={() => { if (askBusy) return; setAskOpen(false); setAskSuggestion(null); setAskError(""); }}
      />}
    </>}
    {screen === "remoteInvite" && <>{top()}{project.collaborativeCreative&&usesRemoteRecording(project)&&!remoteReviewFinished?<KeepRemoteScriptApproval project={project} onBack={()=>{setScreen("message");resetPageScroll();}} onContinue={paragraphs=>{patch({messageParagraphs:paragraphs});setRemoteReviewFinished(true);resetPageScroll();}}/>:<KeepRemoteInviteManager project={project} initialStep={remoteFinishHandoff?1:project.remoteInviteStep??0} onStepChange={step=>patch({remoteInviteStep:step})}
      onBack={()=>{setRemoteFinishHandoff(false);if(project.independentContributions){setScreen("collaboration");return;}setRemoteReviewFinished(false);patch({remoteInviteStep:0});setHistory(h=>[...h,"remoteInvite"]);setScreen("message");}}
      onArrange={order=>{if(!project.independentContributions||project.finalVoiceRecording||project.voiceParts?.length||project.selfieVideos?.length||order.length<2||new Set(order).size!==order.length||order.some(i=>!Number.isInteger(i)||i<0||i>=project.messageParagraphs.length))return;const indexes=project.contributionSourceIndexes??[];if(indexes.length!==project.messageParagraphs.length)return;patch({messageParagraphs:order.map(i=>project.messageParagraphs[i]!),paragraphSpeakers:order.map(i=>speakerFor(i)),contributionSourceIndexes:order.map(i=>indexes[i]!)});}}
      onContinue={()=>{if (personalMedia.length) beginFramingReview("remoteInvite"); else if(returnToEditorAfterRecording || project.memories.length) go("editor"); else go("memories");}}
      onCombine={combineRemoteVoices} onImportMedia={importContributorMoments} onMediaReviewConfirmed={()=>patch({remoteMediaReviewConfirmed:true})} combining={groupBusy}/>}</>}
    {screen === "recordPrep" && <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-[#111113]/65 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-[max(16px,env(safe-area-inset-top))] backdrop-blur-[5px]">
      <section role="dialog" aria-modal="true" aria-labelledby="record-tips-title" aria-describedby="record-tips-intro" className="flex max-h-[calc(100dvh-32px)] w-full max-w-[440px] flex-col overflow-hidden rounded-[22px] border border-[#E6DED3] bg-[#F7F5F2] text-[#0B0B0B] shadow-[0_24px_80px_rgba(0,0,0,.35)]">
        <div className="min-h-0 overflow-y-auto px-7 pt-7 sm:px-9 sm:pt-9">
          <div className="mb-6 flex size-11 items-center justify-center rounded-full border border-[#D8C5AC] bg-[#EAE1D7]"><Mic className="size-5 text-[#6A5849]" strokeWidth={1.65} /></div>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[.16em] text-[#806B57]">Next step · Recording</p>
          <h2 id="record-tips-title" className="font-display text-[clamp(35px,9vw,44px)] leading-[1.04] tracking-[-.035em]">{isTogether ? "Time to capture your voices." : "Time to capture your voice."}</h2>
          <p id="record-tips-intro" className="mt-4 max-w-[34ch] text-[14px] leading-6 text-[#746E67]">{isTogether ? "Each person records their own section. Pass the phone around, and Keep will combine your voices." : "It doesn't need to sound perfect. It just needs to sound like you."}</p>
          <div className="mt-7 divide-y divide-[#DDD5CB] border-y border-[#DDD5CB]">
            {([
              ["Find a quiet space", "Silence notifications and keep your phone about 6–12 inches away."],
              ["Speak to them", "Imagine they're right there with you. Read naturally, not like a performance."],
              ["Take your time", "Go a little slower. Pauses are welcome."],
              ["Keep the real moments", "A laugh, a stumble, or a little emotion makes it yours."],
            ] as const).map(([heading, explanation], i) => <div key={heading} className="flex gap-4 py-3.5">
              <span className="pt-0.5 font-display text-[21px] leading-none text-[#A98D72]">{String(i + 1).padStart(2, "0")}</span>
              <div className="min-w-0"><h3 className="text-[14px] font-medium leading-5">{heading}</h3><p className="mt-1 text-[12px] leading-[1.55] text-[#746E67]">{explanation}</p></div>
            </div>)}
          </div>
        </div>
        <div className="shrink-0 bg-[#F7F5F2] px-7 pb-7 pt-5 sm:px-9 sm:pb-9">
          <Button autoFocus variant="keep" size="touch" className="keep-premium-action w-full justify-between" onClick={() => { setGroupPartIndex(0); setScreen(isTogether ? "groupRecord" : "record"); resetPageScroll(); }}>I'm ready <ArrowRight className="size-5" /></Button>
          <p className="mt-3 text-center text-[11px] leading-5 text-[#746E67]">Recording begins after a three-second countdown.</p>
        </div>
      </section>
    </div>}
    {(screen === "record" || screen === "recordPrep") && <div inert={screen === "recordPrep"} aria-hidden={screen === "recordPrep"} className="flex h-[100dvh] min-h-0 flex-col overflow-hidden">
      <div className="shrink-0">{top()}</div>
      <div className="mx-auto flex min-h-0 w-full max-w-[650px] flex-1 flex-col px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:px-7">
        <div className="shrink-0 pb-3 text-center">
          <h1 className="mt-1 font-display text-[clamp(28px,7.2vw,40px)] leading-[1.05] tracking-[-.025em]">Now say it in your own voice.</h1>
          {!isRecording && !recordingPreparing && <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">Read naturally. The words will scroll for you.</p>}
        </div>
        {!isRecording && !recordingPreparing && selfieSelected && <div className="shrink-0 pb-2 text-center">
          {!!recorder.cameraError && <p role="alert" className="text-xs text-destructive">{recorder.cameraError}</p>}
          <button type="button" disabled={recorder.status === "requesting"} onClick={useVoiceOnly} className="min-h-8 text-xs text-[#806B57] underline underline-offset-4 disabled:opacity-50">Use voice only instead</button>
        </div>}
        <KeepTeleprompter text={project.messageParagraphs.join("\n\n")}
          cameraStream={selfieSelected?recorder.previewStream:null}
          isRecording={isRecording} isPaused={recorder.status === "paused"} elapsed={recorder.elapsed} countdown={recorder.countdown} preparing={recordingPreparing}
          onRestartRecording={restartCurrentRecording} restartNonce={recordRestartNonce} />
        <div className="shrink-0 pt-3">
          {pendingVoice && !isRecording && <div role="alert" className="mb-3 rounded-xl border border-amber-600/40 bg-amber-50 p-3 text-sm text-amber-950">
            <strong className="block">Your recording is still here, but isn't safely saved.</strong>
            <p className="mt-1 text-xs">Do not refresh or close this page. Retry saving, or keep an audio backup.</p>
            <div className="mt-2 flex gap-2">
              <Button variant="keep" size="sm" disabled={voiceFinalizing} onClick={() => void finishFinal(pendingVoice)}>Retry save</Button>
              <Button variant="quiet" size="sm" onClick={downloadPendingVoice}><Download className="size-4" /> Download audio</Button>
            </div>
          </div>}
          {!pendingVoice && !isRecording && orphanVoices.length>0 && !project.finalVoiceRecording?.audioUrl && <div className="mb-3 rounded-xl border border-[#D3B993] bg-[#FAF1E4] p-3 text-[#493726]" role="region" aria-label="Recover a recording">
            <strong className="block text-sm">We found a recording on this phone.</strong>
            <p className="mt-1 text-xs leading-5">If your last take disappeared, listen before deciding whether to restore it.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {orphanVoices.map(item => <button type="button" key={item.id} className="rounded-lg border border-[#C7B39B] bg-white px-3 py-2 text-xs" onClick={() => void previewOrphanVoice(item.id)}>
                {new Date(item.recordedAt).toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}
              </button>)}
            </div>
            {recoveryPreview && <div className="mt-3 space-y-2">
              <audio src={recoveryPreview.url} controls preload="metadata" className="w-full" aria-label="Listen to recovered recording"
                onLoadedMetadata={event => { const seconds=event.currentTarget.duration; if(Number.isFinite(seconds)&&seconds>0) setRecoveryPreview(old=>old?.id===recoveryPreview.id?{...old,durationSec:seconds}:old); }} />
              <Button variant="keep" size="sm" disabled={voiceFinalizing} onClick={() => void finishFinal({
                blob:recoveryPreview.blob,
                mimeType:recoveryPreview.blob.type || "audio/mp4",
                durationSec:recoveryPreview.durationSec || estimateKeepSeconds(countKeepWords(project.messageParagraphs.join(" "))),
              },recoveryPreview.id)}>Restore this recording</Button>
            </div>}
          </div>}
          {sandboxFixtureAllowed && !isRecording && !recordingPreparing && !voiceFinalizing && <label className="mb-2 block text-xs">
            Sandbox only: upload synthetic narration (WAV)
            <input aria-label="Sandbox only: upload synthetic narration (WAV)" type="file" accept=".wav,audio/wav" onChange={e=>void useSandboxNarration(e.currentTarget.files?.[0])} />
          </label>}
          {micUnavailable ? <>
            <p role="alert" className="mb-2 text-center text-xs text-destructive">{micMessage}</p>
            <Button variant="keep" size="touch" className="w-full" onClick={useDemoRecording}>Use demo recording (2:30)</Button>
          </> : !isRecording ? (
            <Button variant="keep" size="touch" className="w-full" disabled={!!pendingVoice || voiceFinalizing || recordingPreparing || recorder.supported !== true} onClick={() => void startFinal()}>
              {recordingPreparing ? <Loader2 className="size-5 animate-spin" /> : <Mic className="size-5" />}
              {recordingPreparing ? "Getting ready…" : selfieSelected?"Start selfie & voice":"Start recording"}
            </Button>
          ) : (
            <div className="flex gap-2">
              {recorder.canPause && <Button variant="quiet" size="touch" className="flex-1" onClick={() => recorder.status === "paused" ? recorder.resume() : recorder.pause()}>
                {recorder.status === "paused" ? <Play className="size-4" /> : <Pause className="size-4" />}
                {recorder.status === "paused" ? "Resume" : "Pause"}
              </Button>}
              <Button variant="keep" size="touch" className="flex-1" disabled={voiceFinalizing} onClick={() => void finishFinal()}>{voiceFinalizing ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} {voiceFinalizing ? "Saving audio…" : "Finish recording"}</Button>
            </div>
          )}
        </div>
      </div>
    </div>}
    {screen === "groupRecord" && <div className="keep-group-recording flex h-[100dvh] min-h-0 flex-col overflow-hidden">
      <div className="shrink-0">{top()}</div>
      <div className="keep-group-recording__body mx-auto flex min-h-0 w-full max-w-[650px] flex-1 flex-col px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:px-7">
        <div className="shrink-0 pb-3">
          <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#7C6752]">CREATE TOGETHER · {readyCount} OF {speakingPartCount} PARTS SAVED</p>
          <h1 className="mt-1 font-display text-[clamp(29px,7.5vw,42px)] leading-[1.07] tracking-[-.025em]">Every voice matters.</h1>
          {!isRecording && !recordingPreparing && <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">Each person reads their turn. Pass the phone when you're done.</p>}
        </div>
        <div className="mb-3 flex shrink-0 gap-2 overflow-x-auto pb-1" role="group" aria-label="Choose a recording part">
          {project.messageParagraphs.map((p,i) => <button type="button" key={i} disabled={isRecording || recordingPreparing || groupBusy} aria-pressed={groupPartIndex === i} aria-label={"Part " + (i+1) + " for " + speakerName(i)} onClick={() => setGroupPartIndex(i)}
            className="keep-group-recording__part">
            {readyPart(i) ? <Check className="keep-group-recording__part-check size-3.5" /> : <Mic className="size-3.5" />} {i+1}. {speakerName(i)}
          </button>)}
        </div>
        {!isRecording && !recordingPreparing && selfieSelected && <div className="shrink-0 pb-2 text-center">
          {!!recorder.cameraError && <p role="alert" className="text-xs text-destructive">{recorder.cameraError}</p>}
          <button type="button" disabled={recorder.status === "requesting"} onClick={useVoiceOnly} className="min-h-8 text-xs text-[#806B57] underline underline-offset-4 disabled:opacity-50">Use voice only instead</button>
        </div>}
        <KeepTeleprompter key={groupPartIndex} text={project.messageParagraphs[groupPartIndex] ?? ""} label={"PART " + (groupPartIndex+1) + " OF " + project.messageParagraphs.length}
          speaker={speakerName(groupPartIndex)} cameraStream={selfieSelected?recorder.previewStream:null}
          isRecording={isRecording} isPaused={recorder.status === "paused"} elapsed={recorder.elapsed} countdown={recorder.countdown} preparing={recordingPreparing}
          onRestartRecording={restartCurrentRecording} restartNonce={recordRestartNonce} />
        <div className="keep-group-recording__actions shrink-0 space-y-2 pt-2.5">
          {!isRecording && !recordingPreparing && readyPart(groupPartIndex)?.audioUrl && <KeepRecordedAnswerPlayer
            key={groupPartIndex + ":" + readyPart(groupPartIndex)!.audioUrl}
            src={readyPart(groupPartIndex)!.audioUrl!}
            durationSec={readyPart(groupPartIndex)!.durationSec} savedBy={speakerName(groupPartIndex)} />}
          {micUnavailable && <p role="alert" className="text-center text-xs text-destructive">{micMessage} A real voice recording is needed for each part.</p>}
          {!isRecording ? (
            <Button variant={groupReady ? "quiet" : "keep"} size="touch" className={`keep-group-recording__action w-full ${groupReady ? "keep-group-recording__action--secondary" : "keep-group-recording__action--primary"}`} disabled={groupBusy || micUnavailable || recordingPreparing || recorder.supported !== true} onClick={() => void startFinal()}>
              {recordingPreparing ? <Loader2 className="size-4 animate-spin" /> : <Mic className="size-4" />}
              {recordingPreparing ? "Getting ready…" : selfieSelected ? "Record video + voice" : readyPart(groupPartIndex) ? "Re-record this part" : "Record " + speakerName(groupPartIndex) + "'s part"}
            </Button>
          ) : (
            <div className="flex gap-2">
              {recorder.canPause && <Button variant="quiet" size="touch" className="keep-group-recording__action keep-group-recording__action--secondary flex-1" onClick={() => recorder.status === "paused" ? recorder.resume() : recorder.pause()}>
                {recorder.status === "paused" ? <Play className="size-4" /> : <Pause className="size-4" />}
                {recorder.status === "paused" ? "Resume" : "Pause"}
              </Button>}
              <Button variant="keep" size="touch" className="keep-group-recording__action keep-group-recording__action--primary flex-1" disabled={groupBusy} onClick={() => void finishGroupPart()}>
                {groupBusy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                {groupBusy ? "Saving part…" : "Save this part"}
              </Button>
            </div>
          )}
          {groupReady && !isRecording && !recordingPreparing && <Button variant="keep" size="touch" className="keep-group-recording__action keep-group-recording__action--primary keep-group-recording__action--continue w-full" disabled={groupBusy} onClick={() => void combineGroupVoices()}>
            <span className="keep-group-recording__action-icon">{groupBusy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}</span>
            <span>{groupBusy ? "Preparing voices…" : "Bring all voices together"}</span>
            <ArrowRight aria-hidden="true" className="keep-group-recording__continue-arrow size-4" />
          </Button>}
          {!groupReady && !isRecording && !recordingPreparing && <p className="text-center text-[11px] text-muted-foreground">Record all {project.messageParagraphs.length} parts to combine your voices.</p>}
          {!isRecording && !recordingPreparing && <button type="button" disabled={groupBusy} className="keep-group-recording__edit" onClick={() => go("message")}><GripVertical aria-hidden="true" className="size-3.5" /> Edit who says what <ChevronRight aria-hidden="true" className="size-3.5" /></button>}
        </div>
      </div>
    </div>}
    {!upgrade&&(voiceFinalizing || screen === "recorded") && <KeepVoiceTransition
      isSaving={voiceFinalizing}
      isSyncing={captionSyncing}
      saveProgress={voiceSaveProgress}
      captionProgress={captionSyncProgress}
      recordingDurationSec={captionSyncing ? rec?.durationSec : voiceFinalizing ? voiceWorkDuration : rec?.durationSec}
      hasCaptions={project.captionCues.length > 0}
      syncError={captionSyncError}
      syncErrorMessage={captionSyncErrorMessage}
      isDemo={!!rec?.demo}
      isPersisted={!!rec?.audioId || !!rec?.demo}
      hasRecording={!!rec?.audioUrl || !!rec?.demo}
      returnToEditor={returnToEditorAfterRecording}
      continueLabel={usesRemoteRecording(project) ? "Continue to finishing touches" : undefined}
      onRetry={() => void retryCaptionSync(captionSyncError)}
      onContinueWithoutCaptions={sandboxFixtureAllowed && screen === "recorded" && !returnToEditorAfterRecording ? () => {
        if (voiceFinalizing || !rec?.audioId || !rec.audioUrl || rec.demo || blockTierViolation(project)) return;
        hideSandboxCaptions();
      } : undefined}
      onRecordAgain={() => {
        captionSyncToken.current++;
        setCaptionSyncing(false);
        setCaptionSyncError(false);
        setGroupPartIndex(0);
        go(isTogether ? "groupRecord" : "record");
      }}
      onContinue={() => {
        if(blockTierViolation(project))return;
        if (returnToEditorAfterRecording) {
          setReturnToEditorAfterRecording(false);
          setHistory([]);
          setScreen("editor");
          window.scrollTo(0, 0);
        } else {
          setStyleTouched(false);
          go(nextAfterVoice(project));
        }
      }}
    />}
    {screen === "memories" && <>{top()}<div className="px-7 pb-10 pt-9">
      {title("YOUR MOMENTS", "Add photos & videos.", "Let photos tell most of the story. Add up to five optional videos.")}
      <KeepPhoneTip variant="upload" />
      <div className="keep-editorial-surface mb-7 px-5 py-5" aria-live="polite">
        <div className="flex items-center justify-between gap-3"><p className="text-[11px] font-medium uppercase tracking-[.14em] text-[#6A5849]">Suggested moments</p>{guidanceSeconds > 0 && <span className="text-[11px] text-muted-foreground">{narrationLengthText}</span>}</div>
        {guidanceSeconds > 0 ? <>
          <p className="mt-3 font-display text-[33px] leading-none text-foreground">{minRecommendedMoments}–{maxRecommendedMoments} <span className="text-[23px]">moments</span></p>
          <p className="mt-2 text-[11px] font-semibold uppercase tracking-[.1em] text-[#79654F]">Mostly photos · up to five videos</p>
          <p className="mt-3 text-xs leading-6 text-muted-foreground">We recommend mostly <strong>photos</strong>, changing about every {KEEP_PHOTO_PACE} of narration so each memory has time to sink in. Add up to <strong>five optional videos</strong> when movement adds something special. You can upload longer videos now and trim them to your favorite 3–5 seconds later. Photos load faster and keep the viewing experience smooth. {recordedNarrationSec ? "This is based on your recording." : "This is estimated from your message length."} Around {idealRecommendedMoments} total moments is a great starting point.</p>
          <p className="mt-3 text-xs text-[#6A5849]">{photoCount} photos · {videoCount} videos · {personalMedia.length} total{personalMedia.length >= minRecommendedMoments && personalMedia.length <= maxRecommendedMoments ? " · In the suggested range" : personalMedia.length < minRecommendedMoments ? " · " + (minRecommendedMoments - personalMedia.length) + " more to reach the range" : " · More than suggested is okay"}</p>
          {videoCount > photoCount && videoCount >= 3 && <p className="mt-2 text-[11px] leading-5 text-[#806B57]">Tip: add more photos if you can. A photo-first Keep will usually upload and play more smoothly.</p>}
        </> : <p className="mt-3 text-sm leading-6 text-muted-foreground">Add a message or record your voice to see a personalized recommendation. For {isTogether ? `a Keep with ${momentContributorCount} contributors` : tier === "basic" ? "a Basic Keep (up to 1:00)" : `a ${KEEP_TARGET_LENGTH} Keep`}, start with about {minRecommendedMoments}–{maxRecommendedMoments} total moments — mostly photos, changing about every {KEEP_PHOTO_PACE} of narration, with up to five optional videos. You can upload longer videos now and trim them to your favorite 3–5 seconds later.</p>}
        {isTogether && <p className="mt-3 text-xs leading-5 text-[#6A5849]"><strong>About {recommendedPerContributor.min}–{recommendedPerContributor.max} moments per contributor</strong> when sharing evenly across {momentContributorCount} people. Choose what feels meaningful; each person can share more or fewer.</p>}
        <p className="mt-3 border-t border-border/50 pt-3 text-[11px] leading-5 text-muted-foreground">Just a guide — use as many or as few photos as you'd like. Videos are optional, with a maximum of five per Keep.</p>
      </div>
      <KeepMomentsUploader
        moments={personalMedia}
        busy={busy}
        onAdd={() => addInput.current?.click()}
        onRemove={(index) => { const target = personalMedia[index]; if (target) removeMomentById(target.id); }}
        onContinue={continueFromMedia}
        continueLabel={personalMedia.length ? "Review photo & video framing" : !project.finalVoiceRecording && !usesRemoteRecording(project) ? "Continue to recording" : "Continue"}
      />
    </div></>}
    {screen === "framing" && <>{top()}<KeepFramingReview
      moments={personalMedia}
      index={project.framingReviewIndex ?? 0}
      onIndex={index => patch({ framingReviewIndex: index })}
      onFocus={(id, focus) => setProject(previous => updateMomentFraming(previous, id, focus))}
      onTrim={(id, trim) => setProject(previous => updateMomentTrim(previous, id, trim))}
      contributors={isTogether ? project.contributors : undefined}
      onAssignContributor={isTogether ? (id, contributorId) => assignContributorPhotos([id], contributorId, false) : undefined}
      onRemove={removeMomentById}
      onComplete={completeFramingReview}
    /></>}
    {screen === "memories" && <KeepSelfieBackup open={selfieBackupOpen} momentCount={personalMedia.length}
      onClose={() => setSelfieBackupOpen(false)}
      onVoice={() => continueToRecording("photos")}
      onSelfie={() => continueToRecording("selfie")} />}
    {screen === "storyStyle" && <>{top()}<KeepFinishingChoices
      captionStyle={project.captionStyle}
      musicMood={project.musicMood === "Worth Keeping" ? "Intentional" : project.musicMood}
      visualStyle={project.visualStyle}
      voiceTone={mix.voiceTone ?? "natural"}
      tracks={tracks}
      looks={styles}
      previewMoments={finishingPreviewMoments}
      previewPending={sharedPreviewPending}
      hasMissingMoments={missingReviewedMoments(project, personalMedia).length > 0}
      sharedMomentsNotice={sharedPreviewNotice}
      sharedMomentsActionLabel={sharedPreviewResult?.error ? "Retry checking photos" : undefined}
      onReviewPersonalMoments={() => personalMedia.length ? beginFramingReview("memories") : go("memories")}
      onReviewSharedMoments={sharedPreviewResult?.error ? () => setSharedPreviewRetry(value => value + 1) : sharedPreviewItems.length ? () => { stopMusicSample(); stopVoiceSample(); setContributorMomentsOpen(true); } : undefined}
      onSkipSharedMoments={sharedPreviewItems.length && !missingReviewedMoments(project, personalMedia).length ? () => patch({ remoteMediaReviewConfirmed: true }) : undefined}
      musicSampling={musicSampling}
      musicSampleLoading={musicSampleLoading}
      voiceSampling={voiceSampling}
      hasVoice={!!rec?.audioUrl && !rec.demo}
      disabled={busy || !!project.restoreIncomplete || sharedPreviewPending || !!sharedPreviewNotice}
      onCaption={changeCaptionStyle}
      onMusic={(musicMood) => patch({ musicMood })}
      onSample={(track) => { void toggleMusicSample(track); }}
      onStyle={(visualStyle) => patch({ visualStyle })}
      onVoice={(voiceTone) => patchMix({ voiceTone })}
      onVoiceSample={(tone) => { void toggleVoiceSample(tone); }}
      onCreate={() => { stopVoiceSample(); stopMusicSample(); setMusicSampling(""); createStory(); }}
    />
      {contributorMomentsOpen && project.publicationId && <KeepContributorMoments key={project.publicationId} keepId={project.publicationId}
        moments={[...personalMedia,...(project.selfieVideos??[])]} selectAllOnOpen
        onImport={importContributorMoments} onClose={() => setContributorMomentsOpen(false)}
        onReview={() => { setContributorMomentsOpen(false); beginFramingReview("memories"); }} />}
    </>}
    {screen === "generating" && <div className="flex keep-h-screen flex-col items-center justify-center px-8 text-center"><div className="relative mb-14 flex size-30 items-center justify-center"><div className="pulse-ring absolute inset-0 rounded-full border border-accent" /><Sparkles className="size-8 text-accent" /></div><h1 key={generation} className="display min-h-32 text-5xl page-enter">{["Gathering your moments…", "Bringing your voice and music together…", "Building your Keep…", "Your film is almost ready…"][generation]}</h1><p className="mt-8 max-w-xs text-xs leading-6 text-muted-foreground">Your words and moments are coming together into one personal film.</p></div>}
    {screen === "editor" && selected && <div className={`keep-studio ${editorExpanded ? "keep-studio--expanded" : "keep-studio--immersive"}`} style={{ "--keep-studio-stage-size": `${studioPreviewSize}%` } as CSSProperties}>
      {project.restoreIncomplete && <div role="alert" className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#AD8F66] bg-[#30281F] px-3 py-3 text-white">
        <p className="text-xs leading-5">Your Keep is open. {project.restoreMissingCount ?? "Some"} files still need restoring. Your saved cloud copy is safe. Cloud saving is paused; tap Retry before making edits.</p>
        <Button type="button" variant="quiet" size="sm" disabled={restoreRetrying || repairRunning} onClick={() => void retryMissingRestore()}>
          <RotateCcw className={`size-3.5 ${restoreRetrying ? "animate-spin" : ""}`} /> {restoreRetrying ? "Restoring" : "Retry"}
        </Button>
      </div>}
      <div className="keep-studio-header flex items-center justify-between px-5 pt-[max(14px,env(safe-area-inset-top))]">
        <div className="keep-studio-header__leading flex items-center gap-1"><Button variant="bare" size="icon" aria-label="Back" onClick={back}><ArrowLeft /></Button>{creativeHelp()}{showCollaborationSpace&&<KeepOwnerCollaboration keepId={project.publicationId!} recipientName={project.recipientName} compact/>}</div>
        <div className="keep-studio-header__actions flex items-center gap-1">
          <Button variant="bare" size="icon" aria-label="Undo" disabled={!undoPast.current.length} onClick={() => stepHistory("undo")}><Undo2 className="size-4" /></Button>
          <Button variant="bare" size="icon" aria-label="Redo" disabled={!undoFuture.current.length} onClick={() => stepHistory("redo")}><Redo2 className="size-4" /></Button>
          <Button variant="bare" size="sm" className="keep-studio-header__preview" aria-label="Preview" disabled={busy || publishing} onClick={openCreatorPreview}>Preview</Button>
          <Button variant="keep" size="sm" className="keep-studio-header__done" disabled={restoreRetrying || publishing || busy || captionSyncing || redoImporting} onClick={toCard}>{publishing ? "Saving…" : busy ? "Adding…" : captionSyncing ? "Syncing…" : project.publicationToken ? "Final touches" : "Done"} {publishing || busy || captionSyncing ? <Loader2 className="size-4 animate-spin" /> : null}</Button>
        </div>
      </div>

      {(publishing || publishError) && <div className={`mx-4 mt-2 rounded-xl border px-4 py-3 text-xs leading-5 ${publishError ? "border-[#BE7363] bg-[#3B2826] text-[#FFE5DF]" : "border-[#927B61] bg-[#302922] text-[#F7EBDD]"}`} role={publishError ? "alert" : "status"}>{publishError || publishStatus || "Saving changes to your Keep…"}</div>}
      {rec?.audioUrl && !rec.demo && <audio key={rec.audioUrl} ref={editorAudioRef} src={rec.audioUrl} preload="auto" onLoadedMetadata={(event) => {
        const duration = event.currentTarget.duration;
        if (Number.isFinite(duration) && duration > 0) setEditorAudioMetadata({ url: rec.audioUrl!, duration });
      }} onWaiting={() => {if(editorPlaying && editorNarrationStartedRef.current && !editorPrimingRef.current)void editorMixRef.current?.pause();}} onStalled={(event) => {if(editorPlaying && editorNarrationStartedRef.current && !editorPrimingRef.current && event.currentTarget.readyState < 3)void editorMixRef.current?.pause();}} onPlaying={(event) => {if(editorPlaying && editorNarrationStartedRef.current && !editorPrimingRef.current && !editorDirectPlayRef.current){ const controller=editorMixRef.current; const time=event.currentTarget.currentTime; if(controller){const musicTime=controller.musicPosition?.(); if(typeof musicTime === "number" && Math.abs(musicTime-(time+KEEP_MUSIC_LEAD_SECONDS))>0.25)controller.seekNarration(time); void controller.play().catch(()=>undefined);}}}} onTimeUpdate={(e) => { if (!editorPlaying || editorPrimingRef.current || e.currentTarget.seeking) return; updateEditorPlaybackPosition(Math.min(editorDuration, e.currentTarget.currentTime)); }} onEnded={() => {
        if (!editorPlaying || editorPrimingRef.current || editorScrubRef.current) return;
        setEditorPosition(editorDuration);
        setFrame(editorSceneAt(editorDuration));
        clearEditorOutro();
        if (editorPlaying) {
          editorOutroTimerRef.current = window.setTimeout(() => {
            editorOutroTimerRef.current = null;
            setEditorPlaying(false);
          }, KEEP_MUSIC_TAIL_SECONDS * 1000);
        }
      }} />}
      <div className="keep-studio-stage">
        <div className={`keep-studio-canvas-wrap ${editorExpanded ? "gap-2" : ""}`}>
          {/* Equal gutters keep the portrait centered; reserve 44px per side
              plus the two gaps even when the preview is enlarged. */}
          {editorExpanded && <div aria-hidden="true" className="min-w-11 flex-1" />}
          <div className="keep-studio-canvas relative aspect-[9/16] overflow-hidden rounded-2xl bg-card shadow-lg"
            style={editorExpanded ? { maxWidth: "calc(100% - 6.5rem)" } : undefined}>
            <CinematicMedia item={selected} nextItem={shown[frame + 1]} sceneKey={frame} motionIndex={frame} playing={editorPlaying && (!rec?.audioUrl || rec.demo || editorNarrationStartedRef.current)} duration={sceneDuration(shown, frame, editorDuration)} sceneElapsed={sceneElapsed(shown, frame, editorTime, editorDuration)} smoothMotion seekRevision={editorSeekRevision} className="absolute inset-0" imageClassName={`editor-image-${styleSlug(compareOriginalStyle && editorPanel === "Style" ? "Natural" : project.visualStyle)}`} />
            {activeTransitionPreview && nextEditorMoment && <KeepPhotoTransitionPreview
              key={activeTransitionPreview.id} next={nextEditorMoment} index={frame % shown.length + 1}
              transition={activeTransitionPreview.transition} imageClassName={`editor-image-${styleSlug(project.visualStyle)}`}
              onFinish={(failed) => {
                setPhotoTransitionPreview(current => current?.id === activeTransitionPreview.id ? null : current);
                if (failed) toast.info("This moment couldn't load for the transition preview. Tap the transition to try again.");
              }} />}
            <div className="absolute inset-0 photo-shade" />
            {editorPanel === "Memories" && <div className="absolute inset-x-0 top-0 bottom-14 z-20 cursor-grab touch-none active:cursor-grabbing" aria-label="Drag photo or video to reposition" onPointerDown={(e) => { setPhotoTransitionPreview(null); e.currentTarget.setPointerCapture(e.pointerId); const r = e.currentTarget.getBoundingClientRect(); photoDrag.current = { x: e.clientX, y: e.clientY, focusX: selected.focusX ?? 50, focusY: selected.focusY ?? 50, width: r.width, height: r.height }; setEditorPlaying(false); }} onPointerMove={(e) => { const d = photoDrag.current; if (!d) return; updateSelectedMoment({ focusX: Math.max(0, Math.min(100, d.focusX - (e.clientX - d.x) / d.width * 100)), focusY: Math.max(0, Math.min(100, d.focusY - (e.clientY - d.y) / d.height * 100)) }); }} onPointerUp={() => { photoDrag.current = null; }} onPointerCancel={() => { photoDrag.current = null; }}><span className="absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/65 px-3 py-1 text-[10px] text-white" role={activeTransitionPreview ? "status" : undefined}>{activeTransitionPreview ? `Previewing ${activeTransitionPreview.transition[0]!.toUpperCase() + activeTransitionPreview.transition.slice(1)}` : "Drag to reposition"}</span></div>}

            {!activeTransitionPreview && <KeepFilmCaption text={editorCaption} style={project.captionStyle} position={project.captionPosition} lines={project.captionLines} captionSize={project.captionSize} />}

            {!editorExpanded && <>
              <button type="button" aria-label={editorPlaying ? "Pause video preview" : "Play video preview"} aria-pressed={editorPlaying}
                onClick={toggleEditorPreview}
                className={`keep-video-play absolute left-1/2 top-1/2 z-30 flex size-17 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white shadow-xl backdrop-blur-sm transition-opacity duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${editorPlaying ? "opacity-0 hover:opacity-100 focus-visible:opacity-100" : "opacity-100"}`}>
                {editorPlaying ? <Pause className="size-7" fill="currentColor" /> : <Play className="ml-1 size-8" fill="currentColor" />}
              </button>
              <button type="button" aria-label="Open editing tools" aria-expanded={false}
                onClick={toggleEditingTools}
                className="keep-studio-edit-toggle absolute bottom-2 left-1/2 z-40 flex -translate-x-1/2 flex-col items-center gap-0.5 rounded-xl bg-black/45 px-5 py-2 text-white backdrop-blur-sm">
                <ChevronRight className="size-5 -rotate-90" strokeWidth={3} />
                <span className="text-[11px] font-semibold">Edit</span>
              </button>
            </>}
          </div>
          {editorExpanded && <div role="group" aria-label="Editor preview controls" className="flex h-full max-h-24 min-w-11 flex-1 flex-col items-center justify-center"
            style={{ gap: "clamp(0px, calc(100cqh - 5.5rem), 0.5rem)" }}>
            <button type="button" aria-label={editorPlaying ? "Pause video preview" : "Play video preview"} aria-pressed={editorPlaying}
              onClick={toggleEditorPreview}
              className="flex size-11 min-h-0 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
              {editorPlaying ? <Pause className="size-4" fill="currentColor" /> : <Play className="ml-0.5 size-4" fill="currentColor" />}
            </button>
            <button type="button" aria-label="Hide editing tools" aria-expanded={true} title="Close editor"
              onClick={toggleEditingTools}
              className="keep-studio-edit-toggle flex size-11 min-h-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-xl border border-white/20 bg-white/5 text-white hover:bg-white/10">
              <X className="size-4" />
              <span className="text-[10px] leading-none [@container(max-height:64px)]:hidden">Close</span>
            </button>
          </div>}
        </div>
      </div>



      {!editorExpanded && <section className="keep-studio-preview-controls" aria-label="Preview playback">
        <button type="button" aria-label={editorPlaying ? "Pause preview" : "Play preview"}
          onClick={toggleEditorPreview}
          className="keep-studio-preview-play">
          {editorPlaying ? <Pause className="size-[18px]" fill="currentColor" /> : <Play className="ml-0.5 size-[18px]" fill="currentColor" />}
        </button>
        <input ref={editorSliderRef} type="range" aria-label="Seek through your Keep" min={0} max={Math.max(1,editorDuration)} step={0.01}
          defaultValue={Math.min(editorDuration,editorPositionRef.current)}
          onPointerDown={beginEditorScrub}
          onPointerMove={updateEditorScrub}
          onPointerUp={(event) => finishEditorScrub(event, true)}
          onPointerCancel={(event) => finishEditorScrub(event)}
          onLostPointerCapture={(event) => finishEditorScrub(event)}
          onChange={(e) => { if (!editorScrubRef.current) { setEditorPlaying(false); seekEditor(Number(e.target.value)); } }}
          className="keep-studio-preview-range" />
        <span className="keep-studio-preview-time"><span ref={editorElapsedRef}>{fmt(editorPositionRef.current)}</span> / {fmt(editorDuration)}</span>
      </section>}

      {editorExpanded && <KeepStudioResize size={studioPreviewSize} onSize={updateStudioPreviewSize} />}
      <div className="keep-studio-workspace" key={editorPanel ?? "preview"}>
      {(editorPanel === "Music" || editorPanel === "Captions" || editorPanel === "Style") && <div className={`border-t border-border/60 bg-card/55 backdrop-blur-md page-enter ${editorPanel === "Captions" || editorPanel === "Music" || editorPanel === "Style" ? "" : "px-5 py-3"}`}>
        {editorPanel === "Music" && <KeepMusicEditor
          advanced
          tracks={tracks}
          selected={project.musicMood === "Worth Keeping" ? "Intentional" : project.musicMood}
          sampling={musicSampling}
          sampleLoading={musicSampleLoading}
          voiceVolume={project.voiceVolume ?? 60}
          musicVolume={project.musicVolume ?? 60}
          mix={mix}
          onClose={() => { stopMusicSample(); setMusicSampling(""); setEditorExpanded(false); setEditorPanel(null); }}
          onSample={(track) => { void toggleMusicSample(track); }}
          onSelect={(track) => {
            stopMusicSample(); setMusicSampling("");
            // A different song is an intentional source change, not a mid-
            // phrase splice. Pause both tracks before replacing the soundtrack.
            if (track !== (project.musicMood === "Worth Keeping" ? "Intentional" : project.musicMood)) {
              setEditorPlaying(false);
              cancelEditorIntro();
              clearEditorOutro();
              editorAudioRef.current?.pause();
              void editorMixRef.current?.pause();
            }
            patch({musicMood:track});
          }}
          onSetVolume={(kind,value) => patch(kind === "voice" ? {voiceVolume:value} : {musicVolume:value})}
          onSetMix={patchMix}
          onHearWithVoice={() => {
            stopMusicSample(); setMusicSampling("");
            if (!editorPlaying) startEditorPreview();
          }}
        />}
        {editorPanel === "Captions" && <KeepCaptionEditor
          cues={project.captionCues}
          time={editorTime}
          playing={editorPlaying}
          onPause={() => { setEditorPlaying(false); editorAudioRef.current?.pause(); }}
          style={project.captionStyle}
          position={project.captionPosition ?? "bottom"}
          maxLines={project.captionLines ?? 2}
          captionSize={project.captionSize}
          wordsPerCue={project.captionWordsPerCue ?? 5}
          syncing={captionSyncing}
          syncError={captionSyncError}
          syncErrorMessage={captionSyncErrorMessage}
          syncProgress={captionSyncProgress}
          timingEstimated={!!project.captionTimingEstimated}
          hasSplitPhraseTiming={project.captionWords?.some(word => word.phrase && word.word.trim().split(/\s+/u).length > Math.max(5, project.captionWordsPerCue ?? 5))}
          hasVoice={!!rec && !rec.demo && (!!rec.audioId || !!rec.audioUrl)}
          canRestore={!!project.captionWords?.length}
          onClose={() => { setEditorExpanded(false); setEditorPanel(null); }}
          onSeek={(seconds) => { setEditorPlaying(false); seekEditor(seconds, true); }}
          onChangeCaption={(i,text) => { markEditorInspection(); patch({captionCues:project.captionCues.map((c,j)=>j===i?{...c,text}:c)}); }}
          onChangeCaptionTime={(i,startTime,endTime) => { markEditorInspection(); patch({captionCues:project.captionCues.map((c,j)=>j===i?{...c,...clampCaptionRange(startTime,endTime,editorDuration)}:c)}); }}
          onChangeStyle={(style) => { markEditorInspection(); changeCaptionStyle(style); }}
          onChangePosition={(position) => { markEditorInspection(); patch({captionPosition:position}); }}
          onChangeLines={(lines) => { markEditorInspection(); patch({captionLines:lines}); }}
          onChangeSize={(captionSize) => {
            markEditorInspection();
            patch({captionSize});
            // If paused between phrases, show a real caption immediately as the size changes.
            if (!editorPlaying && !editorCaption && project.captionCues.length) {
              const cue = project.captionCues.find(c => c.end >= editorTime) ?? project.captionCues.at(-1);
              if (cue) seekEditor(cue.start + .02, true);
            }
          }}
          onRegroup={(wordsPerCue) => { markEditorInspection(); patch({captionWordsPerCue:wordsPerCue,...(project.captionWords?.length ? {captionCues:groupTimedWords(project.captionWords,wordsPerCue)}:{})}); }}
          onRestore={() => { markEditorInspection(); patch({captionCues:groupTimedWords(project.captionWords ?? [],project.captionWordsPerCue ?? 5)}); }}
          onRetrySync={() => void retryCaptionSync()}
          onResync={() => void resyncCaptionsFromVoice()}
          onTroubleshoot={() => void resyncCaptionsFromVoice(true)}
          troubleshooting={captionTroubleshooting}
        />}
        {editorPanel === "Style" && <KeepStyleEditor
          looks={styles}
          currentLook={project.visualStyle}
          moment={selected}
          compareOriginal={compareOriginalStyle}
          onLook={(name) => patch({visualStyle:name})}
          onCompare={setCompareOriginalStyle}
          onClose={() => { setCompareOriginalStyle(false); setEditorExpanded(false); setEditorPanel(null); }}
        />}
      </div>}

      {editorPanel === "Memories" && <KeepPhotosEditor
        advanced
        timing={frames.length ? sceneDuration(shown, frame % shown.length, editorDuration) : undefined}
        timingBounds={frames.length ? photoTimingBounds(shown,frame % shown.length,editorDuration) : undefined}
        onTiming={(seconds) => {
          const index=frame % shown.length;
          const moments=resizePhotoTiming(shown,index,seconds,editorDuration);
          if(moments===shown)return;
          setEditorPlaying(false);
          const durations=new Map(moments.map(m=>[m.id,m.displayDurationSec]));
          setProject(previous=>({...previous,automaticContributorAlignment:false,memories:moments,selfieBaseMedia:(previous.selfieBaseMedia??[]).map(m=>durations.has(m.id)?{...m,displayDurationSec:durations.get(m.id)}:m)}));
          seekEditor(sceneSeekTime(moments,index,editorDuration), true);
          setFrame(index);
        }}
        moments={shown}
        selectedIndex={frame % shown.length}
        onClose={() => { setEditorExpanded(false); setEditorPanel(null); }}
        onSelect={(index) => {setPhotoTransitionPreview(null); setEditorPlaying(false); editorAudioRef.current?.pause(); seekEditor(sceneSeekTime(shown,index,editorDuration), true);setFrame(index);}}
        onAdd={() => addInput.current?.click()}
        onReplace={() => { if (busy) { toast.info("Finish adding your previous media first."); return; } replaceTargetId.current = selected?.id ?? null; replaceInput.current?.click(); }}
        onMove={moveMemory}
        unusedCount={personalMedia.filter(m=>m.excludedFromAutoFilm&&!m.stagedForFilm).length}
        stagedMoments={personalMedia.filter(m=>m.stagedForFilm&&m.excludedFromAutoFilm)}
        onReviewStaged={id=>{
          const at=personalMedia.findIndex(item=>item.id===id);
          if(at<0)return;
          setEditorPlaying(false); editorAudioRef.current?.pause();
          patch({framingReviewIndex:at,framingReviewOrigin:"editor"});
          go("framing");
        }}
        onPlaceStaged={id=>{
          if(busy||mediaImportLock.current||publishingLock.current)return;
          const latest=mediaProject.current;
          const item=personalStoryMoments(latest).find(moment=>moment.id===id);
          if(!item||needsKeepVideoTrim(item)){toast.info("Review the clip trim before placing this moment.");return;}
          const next=insertStagedMedia(latest,id,selected?.id);
          if(next===latest)return;
          setEditorPlaying(false); editorAudioRef.current?.pause(); seekEditor(0,true); setFrame(0);
          setProject(previous=>previous===latest?next:previous);
        }}
        contributors={isTogether ? project.contributors : undefined}
        allMoments={personalMedia}
        onAssignContributor={isTogether ? (ids, contributorId) => assignContributorPhotos(ids, contributorId, true) : undefined}
        onContributorMoments={isTogether && project.publicationId ? () => { setEditorPlaying(false); editorAudioRef.current?.pause(); setContributorMomentsOpen(true); } : undefined}
        onReviewFraming={frames.length ? (id, focus) => setProject(previous => updateMomentFraming(previous, id, focus)) : undefined}
        onOpenFraming={() => { setPhotoTransitionPreview(null); setEditorPlaying(false); editorAudioRef.current?.pause(); }}
        onTransition={previewPhotoTransition}
        onRemove={() => removeMemory(frame % shown.length)}
      />}

      {contributorMomentsOpen && project.publicationId && <KeepContributorMoments key={project.publicationId} keepId={project.publicationId} moments={[...personalMedia,...(project.selfieVideos??[])]} onImport={importContributorMoments} onClose={() => setContributorMomentsOpen(false)} onReview={() => { setContributorMomentsOpen(false); beginFramingReview("editor"); }} />}

      {editorPanel === "Voice" && <KeepVoiceEditor
        advanced
        hasVoice={!!rec?.audioUrl && !rec.demo}
        duration={rec?.durationSec}
        playing={editorPlaying}
        tone={mix.voiceTone ?? "natural"}
        voiceVolume={project.voiceVolume ?? 60}
        musicVolume={project.musicVolume ?? 60}
        mix={mix}
        onClose={() => { setEditorExpanded(false); setEditorPanel(null); }}
        onRerecord={rerecordFromEditor}
        onPlayPreview={toggleEditorPreview}
        onTone={(tone) => { patchMix({ voiceTone: tone }); if (!editorPlaying && !!rec?.audioUrl && !rec.demo) startEditorPreview(); }}
        onVolume={(kind,value) => patch(kind === "voice" ? {voiceVolume:value} : {musicVolume:value})}
        onMix={patchMix}
        individualVoices={isTogether && rec?.audioId && !rec.demo ? {
          contributors: (project.contributors ?? []).filter(c => (project.voiceParts ?? []).some(p => p.contributorId === c.id)).map(({ id, name }) => ({ id, name })),
          settings: rec.individualVoiceSettings ?? {},
          disabled: redoImporting || captionSyncing || project.restoreIncomplete || !groupReady || project.groupVoiceSignature !== groupSignature,
          onOpen: () => { setEditorPlaying(false); editorAudioRef.current?.pause(); void editorMixRef.current?.pause().catch(() => undefined); stopMusicSample(); stopVoiceSample(); setMusicSampling(""); },
          onPreview: async (id, settings) => { const { original, spans } = await prepareIndividualVoice(); return previewIndividualVoice(original, spans, id, settings); },
          onApply: applyIndividualVoice,
        } : undefined}
        onRemoteManage={isTogether && project.voiceRecordingLocation==="remote" && project.publicationId ? ()=>{
          setEditorPlaying(false);editorAudioRef.current?.pause();void editorMixRef.current?.pause().catch(()=>undefined);stopMusicSample();stopVoiceSample();setMusicSampling("");
          setRemoteRedoOpen(true);
        }:undefined}
      />}

      {remoteRedoOpen && project.publicationId && <KeepVoiceRedoDialog keepId={project.publicationId} recipient={project.recipientName} applied={project.appliedVoiceRedos??{}}
        onClose={()=>setRemoteRedoOpen(false)} onRequest={requestRedo} onRefresh={()=>checkVoiceRedos(true)}/>}
      {redoImporting&&<p role="status" className="px-4 py-2 text-xs text-[#D7C2A6]">Adding a replacement recording and rebuilding the voice timeline…</p>}

      </div>
      {editorQualityOpen && <KeepEditorQualityDialog getProject={() => mediaProject.current} captionFailed={captionSyncError} groupValid={!isTogether || (groupReady && project.groupVoiceSignature === groupSignature)}
        onFix={repairEditorIssue} onReview={reviewEditorIssue} onContinue={approveEditorQuality} onClose={() => setEditorQualityOpen(false)} />}
      <nav className="keep-studio-tools keep-studio-tools--full" aria-label="Editing tools">
        {([{ panel: "Memories", label: "Photos", Icon: Images }, { panel: "Captions", label: "Captions", Icon: MessageCircle }, { panel: "Music", label: "Music", Icon: Music2 }, { panel: "Voice", label: "Voice", Icon: Mic }, { panel: "Style", label: "Style", Icon: Sparkles }] as const).map(({ panel, label, Icon }) => <button key={label} type="button" aria-pressed={editorPanel === panel} onClick={() => {
          stopMusicSample(); setMusicSampling(""); setCompareOriginalStyle(false);
          // The caption and photo fields must not jump to another scene
          // mid-edit when the narration advances in the background.
          if (panel === "Captions" || panel === "Memories") {
            setEditorPlaying(false);
            editorAudioRef.current?.pause();
          }
          setEditorPanel(panel);
        }}><Icon /><span>{label}</span></button>)}
      </nav>

    </div>}
    {screen === "preview" && (viewingDemo
      ? <KeepPlayer name="HANNA" from="Alex" year="2026" onExit={back} onFinish={home} />
      : <KeepPlayer name={(name || "Your Keep").toUpperCase()} from={giverNames} year="2026" subtitle={project.occasion} onExit={back} onFinish={() => { setScreen("editor"); resetPageScroll(); }} closingLine={project.closingLine} style={project.visualStyle} captions={project.captionStyle} media={frames.length ? frames.map((m) => ({ url: m.url, kind: m.kind, isSelfie:m.isSelfie, videoStartSec:m.videoStartSec, videoEndSec:m.videoEndSec, displayDurationSec: m.displayDurationSec ?? 7, focusX: m.focusX, focusY: m.focusY, zoom: m.zoom, motion: m.motion, transition: m.transition })) : undefined} audioUrl={rec && !rec.demo ? rec.audioUrl : undefined} audioDuration={rec?.durationSec} lines={captionLines} captionCues={project.captionCues} musicMood={project.musicMood} voiceMusicBalance={project.voiceMusicBalance} voiceVolume={project.voiceVolume} musicVolume={project.musicVolume} captionPosition={project.captionPosition} captionLines={project.captionLines} captionSize={project.captionSize} audioMix={mix} />)}
    {screen === "recipientPreview" && <KeepRecipientExperience
      name={(name || engraving[0] || "You").trim()}
      from={isTogether ? giverNames : (engraving[1]?.replace(/^FROM\s+/i, "") || "Alex").trim()}
      year={(engraving[2] || "2026").trim()}
      subtitle={project.occasion}
      openingMessage={project.openingMessage}
      closingLine={project.closingLine}
      media={frames.length ? frames.map((m) => ({ url: m.url, kind: m.kind, isSelfie:m.isSelfie, videoStartSec:m.videoStartSec, videoEndSec:m.videoEndSec, displayDurationSec: m.displayDurationSec ?? 7, focusX: m.focusX, focusY: m.focusY, zoom: m.zoom, motion: m.motion, transition: m.transition })) : undefined}
      audioUrl={rec && !rec.demo ? rec.audioUrl : undefined}
      audioDuration={rec?.durationSec}
      messageParagraphs={project.messageParagraphs.length ? project.messageParagraphs : initialMessage.map((p) => withName(p, name))}
      speakerNames={isTogether ? project.messageParagraphs.map((_,i)=>speakerName(i)) : undefined}
      paragraphSpeakers={isTogether ? project.messageParagraphs.map((_,i)=>speakerFor(i)) : undefined}
      speakerHandoffs={isTogether ? rec?.speakerHandoffs : undefined}
      style={project.visualStyle}
      captions={project.captionStyle}
      lines={captionLines}
      captionCues={project.captionCues}
      musicMood={project.musicMood}
      voiceMusicBalance={project.voiceMusicBalance} voiceVolume={project.voiceVolume} musicVolume={project.musicVolume} captionPosition={project.captionPosition} captionLines={project.captionLines} captionSize={project.captionSize} audioMix={mix}
      persistVisit={false}
      creatorPreview
      initialExperience="watch"
      filmOnlyPreview
      onCreatorExit={closeCreatorPreview}
      onCreatorContinue={closeCreatorPreview}
    />}
    {screen === "recipientReveal" && <KeepRecipientExperience
      name={(name || engraving[0] || "You").trim()}
      from={isTogether ? giverNames : (engraving[1]?.replace(/^FROM\s+/i, "") || "").trim()}
      year={(engraving[2] || "").trim()}
      openingMessage={project.openingMessage}
      closingLine={project.closingLine}
      subtitle={project.occasion}
      media={frames.length ? frames.map((m) => ({ url: m.url, kind: m.kind, isSelfie:m.isSelfie, videoStartSec:m.videoStartSec, videoEndSec:m.videoEndSec, displayDurationSec: m.displayDurationSec ?? 7, focusX: m.focusX, focusY: m.focusY, zoom: m.zoom, motion: m.motion, transition: m.transition })) : undefined}
      audioUrl={rec && !rec.demo ? rec.audioUrl : undefined}
      audioDuration={rec?.durationSec}
      messageParagraphs={project.messageParagraphs}
      speakerNames={isTogether ? project.messageParagraphs.map((_,i)=>speakerName(i)) : undefined}
      paragraphSpeakers={isTogether ? project.messageParagraphs.map((_,i)=>speakerFor(i)) : undefined}
      speakerHandoffs={isTogether ? rec?.speakerHandoffs : undefined}
      style={project.visualStyle} captions={project.captionStyle} lines={captionLines} captionCues={project.captionCues}
      musicMood={project.musicMood} voiceMusicBalance={project.voiceMusicBalance} voiceVolume={project.voiceVolume} musicVolume={project.musicVolume}
      captionPosition={project.captionPosition} captionLines={project.captionLines} captionSize={project.captionSize} audioMix={mix}
      persistVisit={false} creatorPreview
      onCreatorExit={() => { setScreen("card"); resetPageScroll(); }}
      onCreatorContinue={() => { setScreen("card"); resetPageScroll(); }}
    />}
    {screen === "card" && <>{top()}<div className="keep-final-page mx-auto w-full max-w-xl px-5 pb-[max(32px,env(safe-area-inset-bottom))] pt-6 sm:px-8">
      {recipientEditUntil&&<p className="mb-4 rounded-xl border border-border p-3 text-xs leading-5">Recipient-approved editing until {editWindowTime(recipientEditUntil)}. Your physical card is unchanged. Save before the window closes.</p>}
      <header className="mb-3">
        <h1 className="font-display text-[clamp(34px,9vw,43px)] leading-[1.1] tracking-[-.035em] [text-wrap:balance]">Let’s add the final touches.</h1>
        <p className="mt-2 text-[13px] leading-5 text-muted-foreground">The details that matter.</p>
      </header>
      <Button variant="quiet" size="touch" className="mb-4 w-full" disabled={publishing} onClick={back}><ArrowLeft className="size-4" /> Back to film editor</Button>
      {!recipientEditUntil&&<KeepFinalTouchNavigation />}
      {tier !== "basic" && !project.publicationToken && <KeepFinalTouchGuide recipientName={project.recipientName} />}
      <KeepOpeningPersonalization project={project} onUpdate={patch} digitalOnly={!!recipientEditUntil} disabled={publishing} onUpgradeToSignature={() => offerUpgrade("signature", "Personalize the engraving on your physical Keep card.")} beforeUpgrade={async () => {
        const session = await activeKeepSession();
        if (!session || project.draftOwnerId !== session.user.id || !cloudSyncAllowed || project.restoreIncomplete) throw new Error("Restore and save your Keep before upgrading.");
        saveDraft(project);
        await saveCloudDraft(project, session);
      }} />
      {project.publicationId&&!publishing&&<div className="mt-5"><KeepNotificationSettingsPanel key={project.publicationId} keepId={project.publicationId} allowReadyNotifications={project.voiceMode==="together"}/></div>}
      <div className="keep-final-footer">
        <button type="button" className="keep-message-actions__primary w-full" disabled={publishing} aria-busy={publishing} onClick={() => void finishAndShare()}>
          <span>{publishing ? "Saving your Keep…" : recipientEditUntil ? "Save changes to Keep" : tier === "basic" ? "Save & continue with Basic" : project.publicationToken ? "Save changes & continue" : "Save my Keep"}</span>
          <span aria-hidden="true" className="keep-message-actions__arrow">{publishing ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}</span>
        </button>
        {publishError && <p role="alert" className="mt-3 text-sm leading-6 text-[#9B3529]">{publishError}</p>}
        <p className="mt-3 text-center text-[11px] leading-5 text-muted-foreground">Your Keep will be saved to your account.</p>
      </div>
    </div>
    </>}

    {screen === "success" && <div className="mx-auto flex keep-min-screen w-full max-w-xl flex-col px-7 pb-12 pt-10">
      <div className="flex items-center justify-between"><span className="keep-wordmark">Keep</span>{creativeHelp()}</div>
      <div className="pt-12">
        <div className="mb-7 flex size-12 items-center justify-center rounded-full border border-[#B8A89A] text-[#6A5849]"><Check className="size-5" /></div>
        <h1 className="keep-editorial-title">Your Keep is ready.</h1>
        <p className="mt-4 text-sm leading-6 text-muted-foreground">A message worth keeping. Ready to share whenever you are.</p>
        <p className="mt-6 text-sm leading-6 text-muted-foreground">You can review or share your digital Keep now.</p>
      </div>
      <div className="mt-11 space-y-3">
        {project.publicationId && <a className="keep-premium-action flex min-h-14 items-center justify-between px-5 text-sm" href={keepCheckoutPath(project.publicationId)}>Continue to your Keep <ArrowRight className="size-5" /></a>}
        {project.publicationId && <ViewingLink keepId={project.publicationId} />}
        <Button variant="quiet" size="touch" className="w-full" onClick={() => go("editor")}>Back to editor</Button>
        <Button asChild variant="quiet" size="touch" className="w-full"><Link to="/app">Back to Keeps</Link></Button>
        <p className="pt-2 text-center text-[11px] leading-5 text-muted-foreground">Your draft is saved as you edit. Tapping Done in the editor updates your Keep without changing its card.</p>
      </div>
    </div>}
  </div></main>;
}
