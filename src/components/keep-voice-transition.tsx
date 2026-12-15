import { KeepCreativeHelp } from "@/components/keep-creative-help";
import { ArrowRight, Check, Mic2, RotateCcw, Sparkles } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { voiceProgressDisplay, voiceTimeEstimate, voiceElapsedLabel, type VoiceSaveProgress, type VoiceSectionProgress } from "@/lib/keep-voice-progress";
import "./keep-voice-transition.css";

type Props = {
  isSaving: boolean;
  isSyncing: boolean;
  saveProgress?: VoiceSaveProgress | undefined;
  captionProgress?: VoiceSectionProgress | null | undefined;
  recordingDurationSec?: number | undefined;
  hasCaptions: boolean;
  syncError: boolean;
  syncErrorMessage?: string | undefined;
  isDemo: boolean;
  isPersisted: boolean;
  hasRecording: boolean;
  returnToEditor: boolean;
  continueLabel?: string | undefined;
  onContinue: () => void;
  onContinueWithoutCaptions?: (() => void) | undefined;
  onRetry: () => void;
  onRecordAgain: () => void;
};

/**
 * A short, intentional handoff after voice recording. Progress follows real
 * preparation milestones, and the time estimate adapts to completed sections.
 * Confirmation never appears before the audio is usable.
 */
export function KeepVoiceTransition({
  isSaving, isSyncing, hasCaptions, syncError, syncErrorMessage, isDemo, isPersisted, hasRecording, returnToEditor,
  saveProgress, captionProgress, recordingDurationSec, continueLabel, onContinue, onContinueWithoutCaptions, onRetry, onRecordAgain,
}: Props) {
  // Keep the whole preparation in one handoff. Audio is saved first, then
  // caption alignment finishes before the normal Continue action appears.
  // A failed alignment still offers recovery without discarding the voice.
  const processing = isSaving || isSyncing;
  const progress = voiceProgressDisplay(saveProgress, isSyncing, captionProgress, recordingDurationSec);
  const [clock, setClock] = useState(() => Date.now());
  const [timing, setTiming] = useState(() => ({
    startedAt: clock, phaseStartedAt: clock, alignmentStartedAt: clock,
    key: progress.key, aligning: progress.aligning,
  }));
  useEffect(() => {
    const now = Date.now();
    if (!processing) {
      setTiming({ startedAt: now, phaseStartedAt: now, alignmentStartedAt: now, key: "", aligning: false });
      return;
    }
    setClock(now);
    setTiming(previous => ({
      startedAt: previous.key ? previous.startedAt : now,
      phaseStartedAt: previous.key === progress.key ? previous.phaseStartedAt : now,
      alignmentStartedAt: progress.aligning && previous.aligning ? previous.alignmentStartedAt : now,
      key: progress.key,
      aligning: progress.aligning,
    }));
  }, [processing, progress.key, progress.aligning]);
  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    const onReturn = () => setClock(Date.now());
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [processing]);
  const elapsed = Math.max(0, (clock - timing.startedAt) / 1000);
  const phaseElapsed = timing.key === progress.key ? Math.max(0, (clock - timing.phaseStartedAt) / 1000) : 0;
  const alignmentElapsed = timing.aligning ? Math.max(0, (clock - timing.alignmentStartedAt) / 1000) : 0;
  const timeRemaining = voiceTimeEstimate(progress, phaseElapsed, alignmentElapsed);
  const missingRecording = !processing && !hasRecording;
  const needsCaptionReview = !processing && !isSyncing && hasRecording && !isDemo && (syncError || !hasCaptions);
  const notStored = !processing && hasRecording && !isDemo && !isPersisted;
  const needsAttention = needsCaptionReview || notStored;
  const percent = processing ? progress.percent : missingRecording ? 0 : 100;
  const progressLabel = processing ? progress.label : missingRecording ? "RECORDING NOT FOUND" : isDemo ? "DEMO · NO VOICE ATTACHED" : needsCaptionReview ? "VOICE READY · CAPTIONS TO REVIEW" : notStored ? "VOICE AVAILABLE IN THIS SESSION" : "READY FOR THE NEXT MOMENT";
  const title = processing
    ? "Holding onto your words."
    : missingRecording ? "Your recording needs another try." : isDemo ? "Ready for a preview." : "Your voice is kept.";
  const message = processing
    ? "Preserving your recording and the moments that make it yours."
    : missingRecording
        ? "We couldn't restore that recording. Please record it again so your Keep has your voice."
        : isDemo
          ? "This is a demo without recorded audio. You can keep creating and add your real voice later."
          : needsCaptionReview
            ? "Your recording is ready. Captions need another look before you share your Keep."
            : "Not polished. Not performed. Just you, exactly as they should hear you.";

  // Render outside the animated screen. iOS Safari otherwise positions fixed overlays
  // against a transformed ancestor and scrolls the focused button offscreen.
  if (typeof document === "undefined") return null;
  return createPortal(<div className="keep-voice-transition fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-[#211A14]/75 px-4 py-[max(18px,env(safe-area-inset-top))] sm:px-6">
    <section role="dialog" aria-modal="true" aria-labelledby="keep-voice-transition-title"
      className="keep-voice-transition-card relative my-auto w-full max-w-[460px] overflow-hidden rounded-[28px] border border-[#E6D9C9] bg-[#FBF8F3] px-6 pb-7 pt-7 text-center text-[#211A16] shadow-[0_30px_100px_rgba(24,17,10,.34)] sm:px-10 sm:pb-9 sm:pt-9">
      <div className="keep-voice-transition-glow pointer-events-none absolute left-1/2 top-16 size-64 -translate-x-1/2 rounded-full" aria-hidden="true"/>
      <div className="relative">
        <div className="flex items-center justify-between"><span className="w-11"/><p className="font-['Cormorant_Garamond',Georgia,serif] text-[40px] font-medium leading-none tracking-[-.065em]">Keep</p>{!processing?<KeepCreativeHelp stage="recording" issue={missingRecording?"Recording":needsCaptionReview?"Rendering":undefined} onRetry={needsCaptionReview?onRetry:undefined}/>:<span className="w-11"/>}</div>
        <div className="mx-auto mt-4 h-px w-14 bg-gradient-to-r from-transparent via-[#B5966F] to-transparent"/>
        <p className="mt-4 text-[9px] font-semibold uppercase tracking-[.24em] text-[#91765B]">Some things are worth keeping.</p>

        <div className="keep-voice-transition-orb relative mx-auto mt-8 flex size-[118px] items-center justify-center rounded-full border border-[#D8C4AC] bg-gradient-to-br from-[#FAF3E9] via-[#F2E5D4] to-[#E5D4BE]">
          <div className="keep-voice-transition-halo absolute -inset-3 rounded-full border border-[#D7BD9B]/40" aria-hidden="true"/>
          {processing || missingRecording
            ? <Mic2 aria-hidden="true" className="relative size-9 text-[#876849]" strokeWidth={1.3}/>
            : <Check aria-hidden="true" className="keep-voice-transition-check relative size-10 text-[#846644]" strokeWidth={1.55}/>}
          <Sparkles aria-hidden="true" className="absolute -right-4 top-0 size-5 text-[#C8A571]" strokeWidth={1.45}/>
          <span aria-hidden="true" className="absolute -left-2 bottom-2 size-1.5 rounded-full bg-[#BA996E]"/>
        </div>

        <h1 id="keep-voice-transition-title" className="mx-auto mt-8 max-w-[360px] font-display text-[clamp(33px,9vw,43px)] leading-[1.1] tracking-[-.035em]">{title}</h1>
        <p className="mx-auto mt-3 max-w-[310px] text-[13px] leading-[1.7] text-[#726559]">{message}</p>

        <div className="mx-auto mt-7 max-w-[335px]">
          <div className="mb-2 flex items-end justify-between gap-3 text-left">
            <p role="status" className="text-[11px] font-semibold leading-4 tracking-[.04em] text-[#8D755D]">{progressLabel}</p>
            {(processing || !needsAttention && !missingRecording) && <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[#5F4934]">{processing ? "Est. " : ""}{percent}%</span>}
          </div>
          {!needsAttention && <div role="progressbar" aria-label="Preparing your recording" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={processing ? `${percent}% complete (estimated) · ${progress.label}` : progressLabel}
            className="relative h-1.5 overflow-hidden rounded-full bg-[#E8DDD0]">
            <div className="keep-voice-transition-progress absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#B99C78] via-[#816346] to-[#CBB392]"
              style={{ width: `${percent}%` }} />
          </div>}
          {processing && <>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-left text-[11px] leading-4 text-[#726559]">
              <span className="font-medium" aria-label="Estimated time remaining">{timeRemaining}</span>
              <span className="tabular-nums text-[#8D755D]">{voiceElapsedLabel(elapsed)}</span>
            </div>
            {progress.detail && <p className="mt-2 text-left text-[10px] leading-4 text-[#8D755D]">{progress.detail}</p>}
          </>}
        </div>

        {onContinueWithoutCaptions && !isSaving && !isDemo && isPersisted && hasRecording && (isSyncing || needsCaptionReview) && (
          <button type="button" onClick={onContinueWithoutCaptions}
            className="mx-auto mt-4 block min-h-11 text-center text-xs font-medium text-[#66503A] underline underline-offset-4">
            Continue without captions
          </button>
        )}

        {!processing && <>
          {!missingRecording && <button type="button" onClick={onContinue}
            className="mt-7 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#1D1A17] px-5 text-[13px] font-medium text-[#FCF8F2] shadow-[0_12px_25px_rgba(29,26,23,.16)] transition-transform hover:bg-[#342B24] active:scale-[.99]">
            {returnToEditor ? "Back to my Keep" : continueLabel ?? "Continue my Keep"} <ArrowRight aria-hidden="true" className="size-4"/>
          </button>}
          <button type="button" onClick={onRecordAgain}
            className="mt-2 inline-flex min-h-11 items-center justify-center gap-2 px-4 text-[11px] text-[#806A55] underline-offset-4 hover:underline">
            <RotateCcw aria-hidden="true" className="size-3.5" /> Record again
          </button>
          {needsCaptionReview && syncErrorMessage && <p role="alert" className="mx-auto mt-2 max-w-[310px] text-xs leading-5 text-[#975B43]">{syncErrorMessage}</p>}
          {needsCaptionReview && <button type="button" onClick={onRetry}
            className="block min-h-10 w-full text-center text-[11px] font-medium text-[#66503A] underline underline-offset-4">
            Retry caption sync
          </button>}
          {notStored && <p role="alert" className="mt-2 text-[11px] leading-5 text-[#975B43]">
            This recording is available in this session, but couldn't be saved to device storage. Please avoid refreshing until you finish.
          </p>}
        </>}
      </div>
    </section>
  </div>, document.body);
}
