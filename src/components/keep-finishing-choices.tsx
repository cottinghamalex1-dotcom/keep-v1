import { useState } from "react";
import examplePhoto from "@/assets/memory-travel.jpg";
import { ArrowRight, Check, ChevronDown, Loader2, Pause, Play, Sparkles } from "lucide-react";
import { KEEP_VOICE_CHOICES, KEEP_VOICE_GROUPS, isRetiredVoiceTone } from "@/lib/keep-voice-profiles";
import type { MediaItem, VoiceTone } from "@/lib/keep-project";
import { captionLayout, visibleCaptionChoices, isRetiredVisualStyle } from "../../supabase/functions/keep-render/composition";

type Track = { name: string; note: string; group: string };
type Look = { name: string; note: string };
type Props = {
  captionStyle: string;
  musicMood: string;
  visualStyle: string;
  voiceTone: VoiceTone;
  tracks: Track[];
  looks: Look[];
  previewMedia?: MediaItem | undefined;
  previewMoments?: readonly MediaItem[];
  previewPending?: boolean;
  hasMissingMoments?: boolean;
  sharedMomentsNotice?: string | undefined;
  onReviewSharedMoments?: (() => void) | undefined;
  onReviewPersonalMoments?: () => void;
  sharedMomentsActionLabel?: string | undefined;
  onSkipSharedMoments?: (() => void) | undefined;
  musicSampling: string;
  musicSampleLoading?: string;
  voiceSampling: VoiceTone | null;
  hasVoice: boolean;
  disabled?: boolean | undefined;
  onCaption: (value: string) => void;
  onMusic: (value: string) => void;
  onSample: (value: string) => void;
  onStyle: (value: string) => void;
  onVoice: (value: VoiceTone) => void;
  onVoiceSample: (tone: VoiceTone) => void;
  onCreate: () => void;
};

// These previews mirror the typography used for each style in the finished Keep film.
const captionTitleStyles: Record<string, string> = {
  Reel: "font-sans text-[22px] font-semibold tracking-[-.025em]",
  Clean: "font-sans text-[21px] font-medium tracking-[-.015em]",
  Film: "font-display text-[27px] font-normal tracking-[-.025em]",
  Minimal: "font-sans text-[18px] font-normal tracking-[.015em]",
  Story: "font-display text-[26px] font-normal italic tracking-[-.025em]",
  Editorial: "font-display text-[23px] font-semibold tracking-[-.02em]",
  Bold: "font-sans text-[24px] font-extrabold tracking-[-.025em]",
  Heirloom: "font-display text-[23px] font-medium text-[#77573D]",
  Whisper: "font-sans text-[18px] font-light tracking-[.045em]",
  Letter: "font-display text-[23px] italic text-[#77573D]",
  Golden: "font-sans text-[22px] font-semibold text-[#846033]",
  "Classic Caps": "font-sans text-[15px] font-semibold uppercase tracking-[.045em]",
  None: "font-sans text-[18px] font-normal text-muted-foreground",
};
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function CaptionChoice({ name, note, chosen, onSelect }: { name: string; note: string; chosen: boolean; onSelect: () => void }) {
  const layout = captionLayout(name);
  return <button type="button" aria-pressed={chosen} aria-label={`Caption style: ${name}. ${note}`} onClick={onSelect}
    className={`keep-choice-bubble keep-finish-choice relative min-h-[90px] flex-col !items-start !justify-center gap-1.5 ${chosen ? "keep-choice-bubble--selected" : ""}`}>
    <span className={`block w-full pr-6 text-left leading-tight ${captionTitleStyles[name] ?? "font-sans text-xl"}`} style={{fontFamily:layout.fontFace,fontWeight:layout.weight,fontStyle:layout.italic?"italic":"normal",fontSynthesis:"none",textTransform:layout.textTransform}}>{name}</span>
    {chosen && <span className="keep-choice-check absolute right-3 top-3 !size-5"><Check className="!size-3" strokeWidth={2.7} /></span>}
    <span className="block text-left text-[11px] leading-4 text-muted-foreground">{note}</span>
  </button>;
}

export function KeepFinishingChoices({ captionStyle, musicMood, visualStyle, voiceTone, tracks, looks, previewMedia, previewMoments, previewPending, hasMissingMoments, sharedMomentsNotice, onReviewSharedMoments, onReviewPersonalMoments, sharedMomentsActionLabel, onSkipSharedMoments, musicSampling, musicSampleLoading, voiceSampling, hasVoice, disabled, onCaption, onMusic, onSample, onStyle, onVoice, onVoiceSample, onCreate }: Props) {
  const [moreCaptions, setMoreCaptions] = useState(false);
  const [moreTracks, setMoreTracks] = useState(false);
  const [moreLooks, setMoreLooks] = useState(false);
  const [failedPreviewUrls, setFailedPreviewUrls] = useState<ReadonlySet<string>>(() => new Set());
  const moments = (previewMoments ?? (previewMedia ? [previewMedia] : [])).filter(item => item.source === "upload");
  // Compare every look against the same real image; if one URL cannot decode,
  // try another personal moment before considering the deliberately photo-free case.
  const usable = moments.filter(item => item.url && !failedPreviewUrls.has(item.url));
  const personalPreview = usable.find(item => item.kind === "image") ?? usable[0];
  const showExample = !moments.length && !previewPending && !hasMissingMoments && !sharedMomentsNotice;
  const failPreview = (url: string) => setFailedPreviewUrls(previous =>
    previous.has(url) ? previous : new Set([...previous, url]));
  const featuredTracks = tracks.slice(0, 4);
  const extraTracks = tracks.slice(4);
  const featuredLooks = looks.slice(0, 4);
  const extraLooks = looks.slice(4);
  const visibleTracks = moreTracks || extraTracks.some((t) => t.name === musicMood) ? tracks : featuredTracks;
  const visibleLooks = moreLooks || extraLooks.some((l) => l.name === visualStyle) ? looks : featuredLooks;
  return <div className="mx-auto max-w-xl px-7 pb-[max(45px,env(safe-area-inset-bottom))] pt-9">
    <div className="mb-9">
      <div className="mb-4 inline-flex size-11 items-center justify-center rounded-full border border-[#D8C5AC] bg-[#EAE1D7]"><Sparkles className="size-5 text-[#6A5849]" /></div>
      <h1 className="keep-editorial-title">The finishing touches.</h1>
      <p className="keep-page-description mt-4">Tell Keep how you want it to feel. We'll bring everything together for you.</p>
    </div>

    <section className="keep-finish-section" aria-labelledby="finish-captions">
      <div className="mb-3"><h2 id="finish-captions" className="font-display text-[29px]">Captions</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">How would you like your words to appear?</p></div>
      <div id="finish-caption-options" className="grid grid-cols-2 gap-2.5">{visibleCaptionChoices(captionStyle, moreCaptions).map((c) => <CaptionChoice key={c.name} name={c.name} note={c.note} chosen={captionStyle === c.name} onSelect={() => onCaption(c.name)} />)}</div>
      <button type="button" aria-expanded={moreCaptions} aria-controls="finish-caption-options" onClick={() => setMoreCaptions(open => !open)} className="mt-3 flex min-h-11 items-center gap-2 text-xs font-medium text-[#6A5849]">{moreCaptions ? "Show fewer caption options" : "Explore more captions"} <ChevronDown className={`size-4 transition-transform ${moreCaptions ? "rotate-180" : ""}`} /></button>
    </section>

    <section className="keep-finish-section" aria-labelledby="finish-music">
      <div className="mb-3"><h2 id="finish-music" className="font-display text-[29px]">Music</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">Choose a feeling. Tap play to hear a sample.</p></div>
      <div className="grid grid-cols-2 gap-2.5">{visibleTracks.map((track) => {
        const chosen = track.name === musicMood;
        const sampling = musicSampling === track.name;
        const loading = musicSampleLoading === track.name;
        return <div key={track.name} className={`keep-choice-bubble keep-finish-music min-w-0 !p-0 ${chosen ? "keep-choice-bubble--selected" : ""}`}>
          <button type="button" className="flex min-h-[92px] min-w-0 flex-1 flex-col items-start justify-center px-3 py-3 text-left" aria-pressed={chosen} onClick={() => onMusic(track.name)}>
            <span className="flex w-full items-start justify-between gap-1"><span className="text-[13px] font-medium leading-5">{track.name}</span>{chosen && <span className="keep-choice-check !size-5 shrink-0"><Check className="!size-3" /></span>}</span>
            <span className="mt-1 text-[11px] leading-4 text-muted-foreground">{track.note.split(" · ").at(-1)}</span>
          </button>
          <button type="button" aria-label={`${loading ? "Cancel loading" : sampling ? "Stop" : "Play"} sample of ${track.name}`} aria-pressed={sampling} aria-busy={loading} onClick={() => onSample(track.name)} className={`mr-3 flex size-10 shrink-0 self-center items-center justify-center rounded-full border ${sampling ? "border-[#6A5849] bg-[#E6DED3]" : "border-border bg-white/60"}`}>
            {loading ? <Loader2 className="size-4 animate-spin" /> : sampling ? <Pause className="size-4" fill="currentColor" /> : <Play className="ml-0.5 size-4" fill="currentColor" />}
          </button>
        </div>;
      })}</div>
      {!!extraTracks.length && <button type="button" onClick={() => setMoreTracks(!moreTracks)} className="mt-3 flex min-h-11 items-center gap-2 text-xs font-medium text-[#6A5849]">{moreTracks ? "Show fewer music options" : "Explore more music"} <ChevronDown className={`size-4 transition-transform ${moreTracks ? "rotate-180" : ""}`} /></button>}
    </section>

    <section className="keep-finish-section" aria-labelledby="finish-look">
      <div className="mb-3"><h2 id="finish-look" className="font-display text-[29px]">Film style</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">See how your moments will look.</p></div>
      {isRetiredVisualStyle(visualStyle) && <p className="mb-3 text-xs leading-5 text-muted-foreground">Your saved {visualStyle} look stays applied until you select a new one.</p>}
      <div className="grid grid-cols-2 gap-2.5">{visibleLooks.map((look) => {
        const chosen = look.name === visualStyle;
        return <button type="button" key={look.name} aria-pressed={chosen} onClick={() => onStyle(look.name)} className={`keep-finish-style flex flex-col items-stretch justify-start overflow-hidden rounded-xl border text-left ${chosen ? "border-[#95775F] bg-[#EAE1D7] ring-1 ring-[#95775F]" : "border-border bg-white/65"}`}>
          <div aria-hidden="true" className="h-2 shrink-0 bg-white" />
          <div className="relative h-24 shrink-0 overflow-hidden bg-gradient-to-br from-[#867769] to-[#DAC8AE]">
            {personalPreview?.kind === "video"
              ? <video key={personalPreview.url} src={personalPreview.url} muted playsInline preload="metadata" onError={() => failPreview(personalPreview.url)} className={`h-full w-full object-cover editor-image-${slug(look.name)}`} />
              : personalPreview || showExample
                ? <img key={personalPreview?.url ?? examplePhoto} src={personalPreview?.url ?? examplePhoto} alt="" onError={personalPreview ? () => failPreview(personalPreview.url) : undefined} referrerPolicy="no-referrer" className={`h-full w-full object-cover editor-image-${slug(look.name)}`} />
                : <div className="flex h-full items-center justify-center px-4 text-center text-xs text-[#F8F3EC]">{previewPending ? "Loading your moments…" : "Preview unavailable"}</div>}
            {chosen && <span className="keep-choice-check absolute right-2 top-2"><Check className="!size-3.5" /></span>}
          </div>
          <div className="px-3 py-3"><span className="block text-[13px] font-medium">{look.name}</span><span className="mt-1 block text-[11px] leading-4 text-muted-foreground">{look.note}</span></div>
        </button>;
      })}</div>
      {showExample && <p className="mt-2 text-xs text-muted-foreground">Showing an example photo because this Keep has no personal moments.</p>}
      {previewPending && <p role="status" className="mt-2 text-xs text-muted-foreground">Checking your shared photos and videos…</p>}
      {!personalPreview && !showExample && !previewPending && !sharedMomentsNotice && <p role="status" className="mt-2 text-xs text-muted-foreground">Your saved moments could not be previewed. Your original uploads have not been replaced. {onReviewPersonalMoments && <button type="button" className="min-h-10 font-semibold underline" onClick={onReviewPersonalMoments}>Review your photos &amp; videos</button>}</p>}
      {sharedMomentsNotice && <div role="status" className="mt-3 space-y-2 rounded-xl border border-[#D8C5AC] bg-[#FFF9F1] p-3 text-xs leading-5">
        <p>{sharedMomentsNotice}</p>
        {onReviewSharedMoments && <button type="button" onClick={onReviewSharedMoments} className="min-h-10 font-semibold underline">{sharedMomentsActionLabel ?? "Review shared moments"}</button>}
        {onSkipSharedMoments && <button type="button" onClick={onSkipSharedMoments} className="block min-h-10 text-muted-foreground underline">Continue without shared moments</button>}
      </div>}
      {!!extraLooks.length && <button type="button" onClick={() => setMoreLooks(!moreLooks)} className="mt-3 flex min-h-11 items-center gap-2 text-xs font-medium text-[#6A5849]">{moreLooks ? "Show fewer styles" : "Explore more styles"} <ChevronDown className={`size-4 transition-transform ${moreLooks ? "rotate-180" : ""}`} /></button>}
    </section>

    <section className="keep-finish-section" aria-labelledby="finish-voice">
      <div className="mb-3"><h2 id="finish-voice" className="font-display text-[29px]">Your voice</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">{hasVoice ? "Tap play to compare each effect using your own voice. Choose the sound you love." : "Record your voice to hear and compare these effects."}</p></div>
      {isRetiredVoiceTone(voiceTone) && <p className="mb-3 text-xs leading-5 text-muted-foreground">Your previous voice sound is preserved until you choose a new one.</p>}
      <div className="grid grid-cols-1 gap-4 min-[375px]:grid-cols-2">{KEEP_VOICE_GROUPS.map(group => <div key={group.title} className="min-w-0 space-y-2.5" role="group" aria-label={group.title}>
        <h3 className="text-[11px] font-semibold uppercase tracking-[.13em] text-[#766E66]">{group.title}</h3>
        {group.choices.map((c) => {
        const chosen = voiceTone === c.key;
        const sampling = voiceSampling === c.key;
        return <div key={c.key} className={`keep-choice-bubble keep-finish-voice min-w-0 !p-0 ${chosen ? "keep-choice-bubble--selected" : ""}`}>
          <button type="button" aria-pressed={chosen} onClick={() => onVoice(c.key)} className="flex min-h-[93px] min-w-0 flex-1 flex-col items-start justify-center px-3 py-3 text-left">
            <span className="flex w-full items-center gap-1.5">
              <span className="text-[13px] font-semibold">{c.title}</span>
              {chosen && <span className="keep-choice-check !size-4 shrink-0"><Check className="!size-2.5" /></span>}
            </span>
            <span className="mt-1 text-left text-[11px] leading-4 text-[#766E66]">{c.description}</span>
          </button>
          <button type="button" aria-label={`${sampling ? "Stop" : "Play"} ${c.title} voice sample`}
            aria-pressed={sampling} disabled={!hasVoice} onClick={() => onVoiceSample(c.key)}
            className={`mr-2.5 flex size-10 shrink-0 self-center items-center justify-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${sampling ? "border-[#6A5849] bg-[#6A5849] text-white" : "border-[#BBAE9E] bg-white/70 text-[#342C24]"}`}>
            {sampling ? <Pause className="size-4" fill="currentColor" /> : <Play className="ml-0.5 size-4" fill="currentColor" />}
          </button>
        </div>;
        })}
      </div>)}</div>
      {voiceSampling && <p role="status" className="mt-3 text-xs text-[#6A5849]">Playing your voice with the {KEEP_VOICE_CHOICES.find(c => c.key === voiceSampling)?.title} effect…</p>}
    </section>

    <div className="mt-9 border-t border-border pt-7">
      <button type="button" className="keep-home-create-cta keep-build-action group relative flex min-h-[68px] w-full items-center justify-center overflow-hidden rounded-[18px] px-4 py-3 text-[#FFFAF3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#AD9275] disabled:cursor-not-allowed disabled:opacity-50" onClick={onCreate} disabled={disabled}>
        <span className="relative z-10 flex items-center justify-center gap-3">
          <span className="font-display text-[22px] font-normal tracking-[-.025em]">Build My Keep</span>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#B9A58B] bg-white/[.06] transition-colors group-hover:bg-white/[.13]" aria-hidden="true"><ArrowRight className="size-[18px]" strokeWidth={1.6} /></span>
        </span>
      </button>
      <p className="mt-3 text-center text-[11px] leading-5 text-muted-foreground">You can change every choice later in the editor.</p>
    </div>
  </div>;
}
