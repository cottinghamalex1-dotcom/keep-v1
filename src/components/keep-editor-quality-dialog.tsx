import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertCircle, Check, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "./ui/button";
import { checkEditorQuality, QUALITY_STEPS, type QualityIssue } from "@/lib/keep-editor-quality";
import type { KeepProject } from "@/lib/keep-project";

type Props = {
  getProject: () => KeepProject;
  captionFailed: boolean;
  groupValid: boolean;
  onFix: (issue: QualityIssue) => Promise<boolean>;
  onReview: (issue: QualityIssue) => void;
  onContinue: () => void;
  onClose: () => void;
};

export function KeepEditorQualityDialog(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const controller = useRef<AbortController | null>(null);
  const [step, setStep] = useState(0);
  const [state, setState] = useState<"checking" | "issues" | "ready" | "fixing" | "error">(
    "checking",
  );
  const [issues, setIssues] = useState<QualityIssue[]>([]);
  const [fixing, setFixing] = useState("");
  const [message, setMessage] = useState("");
  const [repaired, setRepaired] = useState(false);
  const [heardVoice, setHeardVoice] = useState("");
  const [confirmedVoice, setConfirmedVoice] = useState("");
  const recording = props.getProject().finalVoiceRecording;
  const voiceKey =
    recording?.audioId && recording.audioUrl
      ? JSON.stringify([recording.audioId, recording.audioUrl, recording.durationSec])
      : "";
  const isVoicePlaybackIssue = (issue: QualityIssue) =>
    issue.id === "voice-read" || issue.id === "voice-analysis";
  // A clean initial scan continues automatically. After a repair or retry,
  // let the creator explicitly approve the newly checked edits.
  const run = async (autoContinue: boolean) => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setState("checking");
    setStep(0);
    setMessage("");
    try {
      const result = await checkEditorQuality(latest.current.getProject(), {
        signal: request.signal,
        captionFailed: latest.current.captionFailed,
        groupValid: latest.current.groupValid,
        onStep: (value) => {
          if (!request.signal.aborted) setStep(value);
        },
      });
      if (request.signal.aborted) return;
      setIssues(result);
      setState(result.length ? "issues" : "ready");
      if (!result.length && autoContinue) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        if (!request.signal.aborted) latest.current.onContinue();
      }
      return result;
    } catch {
      if (!request.signal.aborted) {
        setMessage("We couldn't complete the check. Your edits are safe; please try again.");
        setState("error");
      }
      return undefined;
    }
  };
  useEffect(() => {
    void run(true);
    return () => {
      controller.current?.abort();
    };
  }, []);
  const fix = async (issue: QualityIssue) => {
    setState("fixing");
    setFixing(issue.title);
    setMessage("");
    const request = controller.current;
    try {
      if (!(await latest.current.onFix(issue)))
        throw new Error("That repair couldn't complete. Your original is safe.");
      if (request?.signal.aborted) return;
      setRepaired(true);
      // Allow the editor's committed recording/caption state to reach the next scan.
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!request?.signal.aborted) {
        const result = await run(false);
        if (issue.id === "voice-read" && result?.some((item) => item.id === "voice-read"))
          setMessage(
            "Automatic verification is still unavailable. Listen to your recording below; if it plays clearly, confirm it and continue. Your recording has not been replaced.",
          );
      }
    } catch (error) {
      if (!request?.signal.aborted) {
        setMessage(
          error instanceof Error
            ? error.message
            : "We couldn't complete that repair. You can retry or review it yourself.",
        );
        setState("issues");
      }
    }
  };
  const working = state === "checking" || state === "fixing";
  const isResolved = (issue: QualityIssue) =>
    issue.id === "voice-read" && !!voiceKey && confirmedVoice === voiceKey;
  const blocked = issues.some((issue) => issue.blocking && !isResolved(issue));
  const percent = Math.round((step / QUALITY_STEPS.length) * 100);
  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[210] bg-[#171311]/60 backdrop-blur-sm" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-[211] max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[430px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] border border-[#D8CCBE] bg-[#F8F3EC] p-6 text-[#211C18] shadow-2xl"
          onEscapeKeyDown={(event) => {
            event.preventDefault();
            if (state !== "fixing") props.onClose();
          }}
          onPointerDownOutside={(event) => event.preventDefault()}
        >
          <div className="text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-full border border-[#D8CCBE] bg-white/60 text-[#80694F]">
              {state === "ready" ? (
                <Check className="size-6" />
              ) : (
                <ShieldCheck className="size-6" />
              )}
            </div>
            <p className="mt-3 text-[10px] font-semibold uppercase tracking-[.18em] text-[#8B725A]">
              Final quality check
            </p>
            <Dialog.Title className="mt-2 font-display text-[28px] leading-tight tracking-tight">
              {state === "ready"
                ? "You're ready for final touches."
                : state === "issues"
                  ? "A few things to review."
                  : state === "error"
                    ? "Let's try that again."
                    : "Making sure your Keep is just right."}
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm leading-5 text-[#6C5B4B]">
              {state === "ready"
                ? "Your photos, captions, voice, music and style passed the checks."
                : state === "issues"
                  ? "We found a few things that could affect the viewing experience. You choose what changes."
                  : "Checking your film before the final touches. Your edits and original memories are safe."}
            </Dialog.Description>
          </div>
          {working && (
            <div className="mt-6">
              <div
                role="status"
                className="flex items-center gap-2 text-xs font-medium text-[#6C5B4B]"
              >
                <Loader2 className="size-4 shrink-0 animate-spin" />
                {state === "fixing"
                  ? "Applying your selected repair…"
                  : QUALITY_STEPS[Math.min(step, QUALITY_STEPS.length - 1)]!.label}
              </div>
              <div
                role="progressbar"
                aria-label={state === "fixing" ? "Repairing your Keep" : "Checking your Keep"}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={state === "checking" ? percent : undefined}
                className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#E5DACD]"
              >
                <div
                  className={`h-full rounded-full bg-[#8B725A] transition-[width] duration-300 ${state === "fixing" ? "w-full animate-pulse" : ""}`}
                  style={state === "checking" ? { width: percent + "%" } : undefined}
                />
              </div>
              {state === "fixing" && (
                <p className="mt-3 text-xs leading-5 text-[#6C5B4B]">
                  {fixing}. We’ll check your Keep again once it’s repaired.
                </p>
              )}
              {state === "checking" && (
                <button
                  type="button"
                  className="mt-5 w-full text-xs underline underline-offset-4 text-[#6C5B4B]"
                  onClick={props.onClose}
                >
                  Back to editor
                </button>
              )}
            </div>
          )}
          {message && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-[#C69A6F] bg-white/60 p-3 text-xs leading-5 text-[#6C4930]"
            >
              {message}
            </p>
          )}
          {state === "issues" && (
            <div className="mt-5 space-y-3">
              {issues.map((issue) => (
                <section
                  key={issue.id}
                  className="rounded-xl border border-[#E5DACD] bg-white/65 p-3.5"
                >
                  <div className="flex gap-2">
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#8B725A]" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider text-[#8B725A]">
                        {issue.category === "Memories" ? "Photos" : issue.category} ·{" "}
                        {isResolved(issue)
                          ? "Reviewed"
                          : issue.blocking
                            ? "Needs attention"
                            : "Suggestion"}
                      </p>
                      <h3 className="mt-1 text-sm font-semibold">{issue.title}</h3>
                      <p className="mt-1 text-xs leading-5 text-[#6C5B4B]">{issue.detail}</p>
                    </div>
                  </div>
                  {isVoicePlaybackIssue(issue) && voiceKey && (
                    <div className="mt-3 space-y-2">
                      <audio
                        key={voiceKey}
                        aria-label="Listen to your saved voice"
                        className="w-full"
                        src={recording?.audioUrl}
                        controls
                        preload="metadata"
                        onTimeUpdate={(event) => {
                          const audio = event.currentTarget;
                          if (
                            audio.paused ||
                            audio.seeking ||
                            audio.currentTime <= 0 ||
                            audio.error
                          )
                            return;
                          const duration = recording?.durationSec ?? 0;
                          if (
                            !Number.isFinite(duration) ||
                            duration <= 0 ||
                            (Number.isFinite(audio.duration) && audio.duration <= 0)
                          )
                            return;
                          if (
                            Number.isFinite(audio.duration) &&
                            Math.abs(audio.duration - duration) > Math.max(0.35, duration * 0.005)
                          ) {
                            setMessage(
                              "The recording length differs from the film timeline. Check again to repair the timing before continuing.",
                            );
                            setHeardVoice("");
                            setConfirmedVoice("");
                            return;
                          }
                          setHeardVoice(voiceKey);
                        }}
                        onError={() => {
                          setHeardVoice("");
                          setConfirmedVoice("");
                          setMessage(
                            "Your voice could not play here. Try recovering your saved recording or return to recording. Your original is safe.",
                          );
                        }}
                      />
                      {issue.id === "voice-read" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="keep"
                          disabled={heardVoice !== voiceKey || isResolved(issue)}
                          onClick={() => setConfirmedVoice(voiceKey)}
                        >
                          {isResolved(issue)
                            ? "Voice reviewed"
                            : "I listened — my voice sounds good"}
                        </Button>
                      )}
                    </div>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2 pl-6">
                    {issue.fix && (
                      <Button
                        type="button"
                        size="sm"
                        variant="keep"
                        onClick={() => void fix(issue)}
                      >
                        {issue.id === "voice-read" || issue.id === "voice-missing"
                          ? "Recover my recording"
                          : "Fix this for me"}
                      </Button>
                    )}
                    {issue.id !== "voice-analysis" && (
                      <button
                        type="button"
                        className="rounded-md px-2 py-2 text-xs font-medium text-[#6C5B4B] underline underline-offset-4"
                        onClick={() => props.onReview(issue)}
                      >
                        {issue.id === "voice-missing" || issue.id === "voice-read" ? (
                          "Return to recording"
                        ) : (
                          <>
                            Review{" "}
                            {issue.category === "Memories"
                              ? "photos"
                              : issue.category.toLowerCase()}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </section>
              ))}
              <Button
                className="w-full"
                variant="keep"
                disabled={blocked}
                onClick={props.onContinue}
              >
                {repaired ? "Save & approve" : "Keep my choices & continue"}
              </Button>
              {blocked && (
                <p className="text-center text-xs text-[#6C5B4B]">
                  Resolve the items marked Needs attention before continuing.
                </p>
              )}
              <Button variant="quiet" className="w-full" onClick={() => void run(false)}>
                Check again
              </Button>
              <button
                className="w-full py-2 text-center text-xs text-[#6C5B4B] underline underline-offset-4"
                onClick={props.onClose}
              >
                Back to editor
              </button>
            </div>
          )}
          {state === "ready" && (
            <Button variant="keep" className="mt-6 w-full" onClick={props.onContinue}>
              {repaired ? "Save & approve" : "Continue to final touches"}
            </Button>
          )}
          {state === "error" && (
            <div className="mt-5 space-y-2">
              <Button variant="keep" className="w-full" onClick={() => void run(false)}>
                Try again
              </Button>
              <Button variant="quiet" className="w-full" onClick={props.onClose}>
                Back to editor
              </Button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
