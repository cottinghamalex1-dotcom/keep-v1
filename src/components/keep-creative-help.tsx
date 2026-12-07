import * as Dialog from "@radix-ui/react-dialog";
import { createPortal } from "react-dom";
import { KeepAppMenu } from "@/components/keep-app-menu";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleHelp,
  HeartHandshake,
  Lightbulb,
  Loader2,
  MessageCircle,
  Mic,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  helpStageLabels,
  interviewInspiration,
  supportDescription,
  type HelpStage,
} from "@/lib/keep-creative-help";
import { currentKeepUser, keepCommerceRequest } from "@/lib/keep-commerce-client";

import { REPAIR_CATEGORIES, type RepairCategory, type RepairOutcome } from "@/lib/keep-ai-repair";

type Action = { label: string; run: () => void };
type HelpMode = "Solo" | "Together" | "Remote creator" | "Remote contributor";
type Issue =
  "Microphone" | "Upload" | "AI question" | "Saving" | "Rendering" | "Collaboration" | "Recording";
type Props = {
  stage: HelpStage;
  mode?: HelpMode | undefined;
  /** Optional header slot for a child step whose help is owned by that step. */
  menuTarget?: HTMLElement | null | undefined;
  /** The video editor uses an explicit Help button instead of app navigation. */
  trigger?: "menu" | "button";
  disabled?: boolean | undefined;
  idle?: boolean | undefined;
  issue?: Issue | undefined;
  question?: string | undefined;
  occasion?: string | undefined;
  stepKey?: string | number | undefined;
  onAlternate?: (() => void) | undefined;
  onSkip?: (() => void) | undefined;
  onWrite?: (() => void) | undefined;
  onAi?: (() => void) | undefined;
  onBeautiful?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
  onOpen?: (() => void) | undefined;
  onVoiceOnly?: (() => void) | undefined;
  onPhotos?: (() => void) | undefined;
  keepId?: string | undefined;
  repairUnavailableReason?: string | undefined;
  onRepair?: ((category: RepairCategory, progress: (label: string) => void) => Promise<RepairOutcome>) | undefined;
};
type Topic = {
  title: string;
  subtitle: string;
  detail: string;
  icon: typeof Lightbulb;
  action?: Action | undefined;
};
const topics: Record<HelpStage, [string, string, string][]> = {
  "getting-started": [
    [
      "Where do I start?",
      "A little direction",
      "Choose who this Keep is for and the occasion. Then tell us how you want them to feel. You can speak or type your words, and change your mind as you go.",
    ],
  ],
  interview: [],
  writing: [
    [
      "I’m not sure what to say",
      "Find a starting point",
      "Try three thoughts: what they mean to you, something you appreciate about them, and what you hope they always know. Write as if you were talking directly to them.",
    ],
  ],
  message: [
    [
      "Make these words feel more like me",
      "A message in your own voice",
      "Read the message aloud. Change anything that feels unnatural. Keep can offer suggestions, but you always decide which words to keep.",
    ],
  ],
  recording: [
    [
      "I’m having trouble recording",
      "Microphone and permissions",
      "Allow microphone access in your browser settings, close other apps using the microphone, and try again. If you chose video, you can use voice only where available.",
    ],
    [
      "How do I sound natural?",
      "A few recording tips",
      "Find a quiet spot, speak to the person rather than the screen, and pause whenever you need to. Adjust the teleprompter speed before starting. You can review a saved take before continuing.",
    ],
  ],
  photos: [
    [
      "Which photos should I choose?",
      "Choose moments that feel like them",
      "Mix favorite portraits, ordinary moments, and pictures that reflect what you are saying. A few meaningful photos are better than dozens of similar ones.",
    ],
    [
      "A photo or video won't upload",
      "Get your moments added",
      "Try a smaller batch, an image saved on your device, or a short MP4/MOV clip. Keep this page open during upload. Do not clear browser data—previously saved work should remain available.",
    ],
  ],
  framing: [
    [
      "How should I position my photos?",
      "Keep the people in focus",
      "Drag each photo to keep important faces in the frame. Zoom out if someone is cropped. Review one moment at a time, and continue when you're happy.",
    ],
  ],
  editing: [
    [
      "How do I make it look right?",
      "Keep editing simple",
      "Tap Edit to open the Photos, Captions, Music, Voice and Style tools. Start with a natural photo style, readable captions and music that feels right. Your voice should remain the focus. Use Undo if you change your mind, and Preview before finalizing.",
    ],
    [
      "Something sounds or looks wrong",
      "Check the film",
      "Use Preview to check the voice, caption timing and photo framing. Open the corresponding editing tool to adjust it, or contact Keep if it doesn't match what you expected.",
    ],
  ],
  collaboration: [
    [
      "How do we create together?",
      "Everyone has their own part",
      "Together on one device, take turns sharing your words and recording. Remotely, share each person's private invitation. Contributors review their own words and record after approval. The creator brings the final Keep together.",
    ],
    [
      "Someone hasn’t finished yet",
      "Check contributor progress",
      "Open the collaboration space and check each person’s status. If needed, use Share or Copy invitation to resend the same private invitation. Contributors can return using their original link.",
    ],
  ],
  preview: [
    [
      "How do I make a change?",
      "Nothing is final until you're happy",
      "Exit the preview to return to the editor. You can check Watch, Listen & Read, or Read, and adjust your photos, captions, music or words before saving.",
    ],
  ],
  "final-touches": [
    [
      "What should I put on the card?",
      "Make it personal",
      "Keep the title and names simple. Choose an opening or closing line that feels like something you would say. Signature and Deluxe include engraving; Basic has the Keep logo only.",
    ],
    [
      "What happens when I save?",
      "Review before moving on",
      "Keep securely saves and checks your online experience. Once it's ready, you can choose your card and delivery options.",
    ],
  ],
  saving: [
    [
      "My Keep is taking a while",
      "Saving and quality checks",
      "Keep is preserving your work and preparing the final film. Keep the page open while it is saving. If a retry appears, try that first; avoid clearing browser data.",
    ],
  ],
  checkout: [
    [
      "Can I upgrade my card?",
      "The card options",
      "Basic includes one voice and a finished film up to 1:00. Signature includes engraving, two voices and up to 3:00. Deluxe includes engraving and no film or contributor package limit. Upgrade when your Keep needs more.",
    ],
    [
      "What about delivery?",
      "Your physical gift",
      "Check your existing order in your account. If you purchased Signature or Deluxe, review your engraving in final touches.",
    ],
  ],
};

export function KeepCreativeHelp({
  stage,
  mode = "Solo",
  menuTarget,
  trigger = "menu",
  disabled,
  idle,
  issue,
  question,
  occasion,
  stepKey,
  onAlternate,
  onSkip,
  onWrite,
  onAi,
  onBeautiful,
  onRetry,
  onOpen,
  onVoiceOnly,
  onPhotos,
  keepId,
  onRepair,
  repairUnavailableReason,
}: Props) {
  const [open, setOpen] = useState(false);
  const [repair, setRepair] = useState(false);
  const [repairCategory, setRepairCategory] = useState<RepairCategory>("all");
  const [repairWorking, setRepairWorking] = useState(false);
  const [repairProgress, setRepairProgress] = useState("");
  const [repairResult, setRepairResult] = useState<RepairOutcome | null>(null);
  const [repairError, setRepairError] = useState("");
  const repairLock = useRef(false);
  const startRepair = async () => {
    if (!onRepair || repairLock.current) return;
    repairLock.current = true;
    setRepairWorking(true);
    setRepairError("");
    setRepairResult(null);
    setRepairProgress("Opening a private repair session…");
    try {
      setRepairResult(await onRepair(repairCategory, setRepairProgress));
    } catch {
      setRepairError("We couldn't complete the repair session. Your original recordings and memories are safe. Try again or contact Keep support.");
    } finally {
      setRepairWorking(false);
      repairLock.current = false;
    }
  };
  const [selectedTitle, setSelectedTitle] = useState<string | null>(null);
  const [support, setSupport] = useState(false);
  const [prompt, setPrompt] = useState(false);
  const [description, setDescription] = useState("");
  const [includeContext, setIncludeContext] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [supportError, setSupportError] = useState("");
  const [needsAccount, setNeedsAccount] = useState(false);
  const shown = useRef(false);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const idleTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    shown.current = false;
  }, [stage]);
  useEffect(() => {
    setPrompt(false);
    setSelectedTitle(null);
    setSupport(false);
    setRepair(false);
    setOpen(false);
  }, [stage, stepKey]);
  useEffect(() => {
    if (disabled || open || (!idle && !issue) || shown.current) {
      setPrompt(false);
      return;
    }
    idleTimer.current = window.setTimeout(
      () => {
        shown.current = true;
        setPrompt(true);
      },
      issue ? 1200 : 75000,
    );
    return () => window.clearTimeout(idleTimer.current);
  }, [idle, disabled, open, stage, stepKey, issue]);
  useEffect(() => {
    if (disabled && !sending && !repair) setOpen(false);
  }, [disabled, sending, repair]);
  const show = () => {
    if (disabled) return;
    shown.current = true;
    setPrompt(false);
    onOpen?.();
    setOpen(true);
  };
  const close = () => {
    if (!sending && !repairLock.current) {
      setOpen(false);
      setRepair(false);
      setSelectedTitle(null);
      setSupport(false);
    }
  };
  const action = (label: string, run?: () => void): Action | undefined =>
    run ? { label, run } : undefined;
  const inspiration = interviewInspiration(question, occasion);
  const list: Topic[] =
    stage === "interview"
      ? [
          {
            title: "I’m not sure what to say",
            subtitle: "A simpler way to think about it",
            detail:
              inspiration.simpler + " Start with a sentence or two. There is no right answer.",
            icon: HeartHandshake,
          },
          {
            title: "Show me an example",
            subtitle: "A little inspiration",
            detail:
              "For example: “" +
              inspiration.example +
              "” This is only inspiration—use your own experiences and words.",
            icon: Lightbulb,
          },
          {
            title: "Ask me a different question",
            subtitle: "Find another way in",
            detail: onAlternate
              ? "Try a different prompt. Your earlier saved answers stay exactly as they are."
              : inspiration.alternate +
                " You can answer this in your own words without replacing anything you have already written.",
            icon: RefreshCw,
            action: action("Try another question", onAlternate),
          },
          ...(onSkip
            ? [
                {
                  title: "Skip this question",
                  subtitle: "Keep going at your own pace",
                  detail:
                    "You don’t need to answer every question. Earlier answers will stay saved.",
                  icon: ArrowRight,
                  action: action("Skip question", onSkip),
                },
              ]
            : []),
          {
            title: "I’m having trouble recording",
            subtitle: "Speak or type your response",
            detail:
              "Allow microphone access in your browser settings or type your answer instead. You do not need to record the interview to create a Keep.",
            icon: Mic,
          },
          ...(onWrite
            ? [
                {
                  title: "Write my own message",
                  subtitle: "Use your own words",
                  detail:
                    "You can switch to writing instead. Your earlier interview answers are not removed.",
                  icon: MessageCircle,
                  action: action("Switch to writing", onWrite),
                },
              ]
            : []),
        ]
      : topics[stage].map(([title, subtitle, detail], i) => ({
          title,
          subtitle,
          detail,
          icon: i === 0 ? Lightbulb : CircleHelp,
        }));
  if (onAi)
    list.unshift({
      title: "Help me express this better",
      subtitle: "Ask Keep AI for a suggestion",
      detail:
        "Keep AI can suggest a more personal or natural phrasing. You'll review the suggestion before applying it.",
      icon: Sparkles,
      action: action("Ask Keep AI", onAi),
    });
  if (onBeautiful)
    list.unshift({
      title: "Make it beautiful for me",
      subtitle: "Let Keep choose a polished look",
      detail:
        "Keep will recommend music for the occasion, a photo style, clear captions, natural voice treatment and missing transitions. Your own words, recordings, images, existing framing, timing and contributor approvals stay intact. This changes presentation settings only; you can review and adjust them afterward.",
      icon: Sparkles,
      action: action("Apply recommended settings", onBeautiful),
    });
  if (onVoiceOnly)
    list.push({
      title: "Continue with voice only",
      subtitle: "You don’t need a camera",
      detail:
        "You can record just your voice with photos and videos. This won’t remove your saved recordings.",
      icon: Mic,
      action: action("Use voice only", onVoiceOnly),
    });
  if (onPhotos)
    list.push({
      title: "Choose my photos",
      subtitle: "Add a few meaningful moments",
      detail:
        "Choose your favorite images or short clips. You'll review their framing before continuing.",
      icon: ArrowRight,
      action: action("Choose photos", onPhotos),
    });
  if (onRetry)
    list.unshift({
      title: "Try again",
      subtitle: "Get back on track",
      detail: "Retry the current operation without starting your Keep over.",
      icon: RefreshCw,
      action: action("Retry", onRetry),
    });
  const selected = list.find((item) => item.title === selectedTitle);
  const submitSupport = async () => {
    if (description.trim().length < 10 || sending) return;
    setSending(true);
    setSupportError("");
    setNeedsAccount(false);
    try {
      const account = await currentKeepUser();
      if (!account) {
        setNeedsAccount(true);
        return;
      }
      await keepCommerceRequest("/rest/v1/keep_support_tickets", account, {
        method: "POST",
        body: JSON.stringify({
          owner_id: account.user.id,
          ...(keepId ? { keep_id: keepId } : {}),
          subject: includeContext ? "Creative help: " + helpStageLabels[stage] : "Creative help",
          description: supportDescription(description, stage, mode, issue ?? "", includeContext),
        }),
      });
      setSent(true);
      setDescription("");
    } catch {
      setSupportError(
        "We couldn't send your request. Your message is still here; please try again.",
      );
    } finally {
      setSending(false);
    }
  };
  const menu = (
      <span ref={anchorRef} className="keep-creative-help-anchor">
        {trigger === "button" ? (
          <button
            type="button"
            aria-label="Help"
            aria-haspopup="dialog"
            aria-expanded={open}
            disabled={disabled}
            onClick={show}
            className="keep-creative-help-direct"
          >
            <CircleHelp size={19} aria-hidden="true" />
            <span>Help</span>
          </button>
        ) : <KeepAppMenu onCreativeHelp={disabled ? undefined : show} />}
        {prompt && !disabled && (
          <span className="keep-creative-help-nudge" role="status">
            <strong>
              {issue ? "Need a little help?" : "Finding the right words can take time."}
            </strong>
            <span>
              {issue
                ? "We can help you get back on track."
                : "Would you like a little inspiration?"}
            </span>
            <span className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setPrompt(false)}
                className="min-h-9 text-xs underline underline-offset-4"
              >
                I’m okay
              </button>
              <button
                type="button"
                onClick={show}
                className="min-h-9 rounded-lg bg-[#28231f] px-3 text-xs text-white"
              >
                Help me
              </button>
            </span>
          </span>
        )}
      </span>
  );
  return (
    <Dialog.Root open={open} onOpenChange={(value) => (value ? show() : close())}>
      {menuTarget === undefined ? menu : menuTarget ? createPortal(menu, menuTarget) : null}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[250] bg-[#1b1611]/45 backdrop-blur-[3px]" />
        <Dialog.Content
          className="keep-creative-help-dialog fixed bottom-0 left-1/2 z-[251] w-full max-w-[480px] -translate-x-1/2 rounded-t-[26px] border border-[#dfd5cb] bg-[#fbf8f3] text-[#28231f] shadow-2xl sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-[26px]"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            anchorRef.current
              ?.querySelector<HTMLButtonElement>(trigger === "button" ? 'button[aria-label="Help"]' : 'button[aria-label="Open navigation menu"]')
              ?.focus();
          }}
          onEscapeKeyDown={(e) => {
            if (sending || repairWorking) e.preventDefault();
          }}
          onPointerDownOutside={(e) => {
            if (sending || repairWorking) e.preventDefault();
          }}
        >
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-semibold uppercase tracking-[.19em] text-[#826e5a]">
              Keep · a little guidance
            </p>
            <Dialog.Close asChild>
              <button
                type="button"
                disabled={sending || repairWorking}
                aria-label="Close help"
                className="grid size-10 place-items-center rounded-full border border-[#ded3c8]"
              >
                <X size={17} />
              </button>
            </Dialog.Close>
          </div>
          <Dialog.Title className="mt-3 font-display text-[34px] leading-tight tracking-[-.035em]">
            {repair ? "Let Keep AI help." : support ? "Talk to Keep." : selected ? selected.title : "Need a hand?"}
          </Dialog.Title>
          <Dialog.Description className="mt-2 text-sm leading-6 text-[#73675c]">
            {repair ? "We’ll check your film, repair what we can, and verify the result." : support
              ? "We're here to help you finish your Keep."
              : selected
                ? selected.subtitle
                : "Take your time. We're here to help you create something meaningful."}
          </Dialog.Description>
          {repair ? (
            <div className="mt-5 space-y-4">
              {repairWorking ? <div role="status" className="rounded-2xl border border-[#ded3c8] bg-[#f2ebe2] p-5">
                <Loader2 className="mb-3 size-6 animate-spin text-[#826e5a]" />
                <strong className="text-sm">{repairProgress}</strong>
                <p className="mt-2 text-xs leading-5">Keep this page open while we work. Caption alignment may take a few minutes.</p>
              </div> : repairResult ? <div role="status" className="rounded-2xl border border-[#ded3c8] bg-[#f2ebe2] p-4">
                <strong className="block text-lg font-display">{repairResult.status === "escalated" ? "We've sent this to Keep support." : repairResult.status === "repaired" ? "Your repairs are saved." : "Your Keep has been checked."}</strong>
                <p className="mt-2 text-xs leading-5">{repairResult.status === "escalated" ? "We couldn't verify a complete fix. The team has a private case with our diagnostic history, so you won't need to explain it again." : repairResult.status === "repaired" ? "The repaired draft passed the relevant checks. Preview your Keep before saving or publishing." : "No automatic repair was applied. Preview your Keep and tell us if something still seems wrong."}</p>
                {repairResult.applied.length > 0 && <ul className="mt-3 space-y-1 text-xs">{repairResult.applied.map(title => <li key={title} className="flex gap-2"><Check size={14} className="shrink-0"/>{title}</li>)}</ul>}
                {repairResult.remaining.length > 0 && <div className="mt-3 border-t border-[#ded3c8] pt-3 text-xs"><strong>Still worth reviewing</strong><ul className="mt-1 space-y-1">{repairResult.remaining.map(i => <li key={i.id} className="mt-2"><strong>{i.title}</strong><p className="mt-0.5 text-[#73675c]">{i.detail}</p></li>)}</ul></div>}
                {repairResult.status === "escalated" && <a className="mt-3 block text-xs underline" href="/support" target="_blank" rel="noopener noreferrer">View your support case</a>}
                {repairResult.ticketId && <p className="mt-1 break-all text-[10px] text-[#73675c]">Case reference: {repairResult.ticketId}</p>}
                {repairResult.status !== "escalated" && <button type="button" className="mt-3 text-xs underline" onClick={() => {setRepair(false); setSupport(true);}}>Still having trouble? Contact Keep support</button>}
                <button type="button" className="keep-creative-help-primary mt-4" onClick={close}>Back to my Keep<ArrowRight size={16}/></button>
              </div> : !onRepair ? <div role="status" className="rounded-2xl border border-[#ded3c8] bg-[#f2ebe2] p-4">
                <strong className="block text-sm">Keep AI needs your saved Keep.</strong>
                <p className="mt-2 text-xs leading-5">{repairUnavailableReason ?? "Save your Keep to your account, then reopen editor Help to run a private repair."}</p>
                <button type="button" className="mt-3 text-xs underline" onClick={() => {setRepair(false); setSupport(true);}}>Contact Keep support</button>
              </div> : <>
                <label className="block text-sm font-medium">What needs attention?
                  <select className="mt-2 block w-full rounded-xl border border-[#d8cbbd] bg-white p-3 text-sm" value={repairCategory} onChange={e => setRepairCategory(e.target.value as RepairCategory)}>
                    {REPAIR_CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </label>
                <p className="text-xs leading-5 text-[#73675c]">Checks include missing or unreadable files, video clip bounds, actual recording length, caption alignment and layout, voice clarity, music balance, and film framing.</p>
                <p className="text-xs leading-5 text-[#73675c]">Your original voice, photos, videos and message stay intact. If captions need rebuilding, custom caption edits may be replaced. We save a private repair history and send a case to support only if we cannot resolve the issue.</p>
                <button type="button" className="keep-creative-help-primary" onClick={() => void startRepair()}><Sparkles size={17}/> Diagnose &amp; fix my Keep<ArrowRight size={16}/></button>
                {repairError && <p role="alert" className="text-xs leading-5 text-red-800">{repairError}</p>}
              </>}
            </div>
          ) : support ? (
            <div className="mt-5 space-y-4">
              {sent ? (
                <div
                  role="status"
                  className="rounded-xl border border-[#b6c4af] bg-[#eff3eb] p-4 text-sm"
                >
                  <Check size={18} className="mb-2" />
                  Your request has been sent privately to Keep support. You can track it in your
                  account.
                </div>
              ) : (
                <>
                  <label className="block text-sm font-medium">
                    Tell us where you’re stuck
                    <textarea
                      rows={4}
                      maxLength={4500}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="mt-2 block w-full rounded-xl border border-[#d8cbbd] bg-white p-3 text-base font-normal"
                      placeholder="What happened? What were you trying to do?"
                    />
                  </label>
                  <label className="flex items-start gap-3 text-xs leading-5">
                    <input
                      type="checkbox"
                      checked={includeContext}
                      onChange={(e) => setIncludeContext(e.target.checked)}
                      className="mt-0.5 size-4 accent-[#28231f]"
                    />
                    <span>
                      Include this creative step, creation mode and issue category. No recordings,
                      photos, transcript, private link or account token are included.
                    </span>
                  </label>
                  <button
                    type="button"
                    disabled={sending || description.trim().length < 10}
                    onClick={() => void submitSupport()}
                    className="keep-creative-help-primary"
                  >
                    {sending ? "Sending…" : "Send private request"}
                    <ArrowRight size={16} />
                  </button>
                  {supportError && (
                    <p role="alert" className="text-sm text-red-800">
                      {supportError}
                    </p>
                  )}
                  {needsAccount && (
                    <p role="status" className="rounded-xl border border-[#ded3c8] p-3 text-sm">
                      Sign in to submit to Keep support. Open support in a new tab so you can return
                      to this exact step.{" "}
                      <a
                        href="/support"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                      >
                        Open support
                      </a>
                      . If you’re an invited contributor, you can also ask the creator for help.
                    </p>
                  )}
                </>
              )}
              <a
                href="/support"
                target="_blank"
                rel="noopener noreferrer"
                className="block text-center text-xs underline underline-offset-4"
              >
                Open support in a new tab
              </a>
            </div>
          ) : selected ? (
            <div className="mt-5">
              <p className="rounded-2xl border border-[#e2d6c8] bg-[#f2ebe2] p-4 text-sm leading-7">
                {selected.detail}
              </p>
              {selected.action && (
                <button
                  type="button"
                  className="keep-creative-help-primary mt-4"
                  onClick={() => {
                    const run = selected.action!.run;
                    close();
                    run();
                  }}
                >
                  {selected.action.label}
                  <ArrowRight size={17} />
                </button>
              )}
            </div>
          ) : (
            <div className="mt-5 divide-y divide-[#e4dbd0]">
              {(onRepair || stage === "editing" || repairUnavailableReason) && <button type="button" onClick={() => {setRepair(true); setRepairResult(null); setRepairError(""); setRepairCategory("all");}} className="mb-3 flex w-full items-center gap-3 rounded-2xl bg-[#28231f] px-4 py-4 text-left text-[#fbf8f3]">
                <span className="grid size-10 shrink-0 place-items-center rounded-full border border-[#8b7967]"><Sparkles size={19}/></span>
                <span className="flex-1"><strong className="block text-sm font-medium">Let Keep AI fix my Keep</strong><small className="mt-1 block text-xs leading-4 text-[#e0d4c5]">Diagnose, repair and check it again — no need to wait for support.</small></span>
                <ArrowRight size={16} className="shrink-0"/>
              </button>}
              {list.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => setSelectedTitle(item.title)}
                  className="flex min-h-[66px] w-full items-center gap-3 py-2 text-left"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-full border border-[#e1d5c8] bg-[#f0e9df] text-[#78624d]">
                    <item.icon size={17} strokeWidth={1.6} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block text-[13px] font-medium">{item.title}</strong>
                    <small className="mt-1 block text-[11px] leading-4 text-[#75695c]">
                      {item.subtitle}
                    </small>
                  </span>
                  <ArrowRight size={15} className="shrink-0 text-[#897560]" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setSupport(true);
                  setSent(false);
                  setSupportError("");
                }}
                className="flex min-h-[66px] w-full items-center gap-3 py-2 text-left"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full border border-[#e1d5c8] bg-[#f0e9df] text-[#78624d]">
                  <MessageCircle size={17} />
                </span>
                <span className="flex-1">
                  <strong className="block text-[13px] font-medium">Still need a hand?</strong>
                  <small className="mt-1 block text-[11px] text-[#75695c]">
                    Talk to a real person at Keep
                  </small>
                </span>
                <ArrowRight size={15} />
              </button>
            </div>
          )}
          {(selected || support || repair) && !repairWorking && (
            <button
              type="button"
              disabled={sending}
              className="mt-4 flex min-h-10 items-center gap-2 text-xs font-medium text-[#756453]"
              onClick={() => {
                setSelectedTitle(null);
                setSupport(false);
                setRepair(false);
              }}
            >
              <ArrowLeft size={15} /> All help options
            </button>
          )}
          <p className="mt-4 border-t border-[#e4dbd0] pt-3 text-center text-[11px] leading-5 text-[#817366]">
            You’re in control. Opening help never changes your work.
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
