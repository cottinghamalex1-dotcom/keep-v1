import { useState } from "react";
import { ArrowRight, Check, PenLine, Sparkles, RotateCcw, Loader2 } from "lucide-react";
import "./keep-interview-summary.css";

const FALLBACK = "You've shared what matters. Let's put it into words.";
const MAX_SUMMARY_LENGTH = 5000;

type Props = {
  summary: string;
  originalSummary?: string | undefined;
  aiReady: boolean;
  onChange: (summary: string) => void;
  onRefine: (summary: string, instruction: string) => Promise<string>;
  onCreate: (approvedSummary: string) => void;
  onWrite: () => void;
};

/** Review the heart of the story before turning it into the spoken message. */
export function KeepInterviewSummary({ summary, originalSummary, aiReady, onChange, onRefine, onCreate, onWrite }: Props) {
  const [mode, setMode] = useState<"review" | "edit" | "refine">("review");
  const [instruction, setInstruction] = useState("");
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changed = originalSummary !== undefined && summary.trim() !== originalSummary.trim();
  // A legacy interview may have completed without producing a summary.
  // Don't block that existing path, but never approve a user's empty edit.
  const canApprove = aiReady && mode === "review" && (!!summary.trim() || originalSummary === undefined);
  const closeRefine = () => { setMode("review"); setSuggestion(null); setInstruction(""); setError(""); };
  const refine = async () => {
    if (!instruction.trim() || !summary.trim() || busy) return;
    setBusy(true); setError(""); setSuggestion(null);
    try {
      const next = (await onRefine(summary.trim(), instruction.trim())).trim();
      if (!next || next.length > MAX_SUMMARY_LENGTH) throw new Error("Invalid revision");
      setSuggestion(next);
    } catch {
      setError("We couldn't make that adjustment just now. Your original words are safe. Try again or edit them directly.");
    } finally { setBusy(false); }
  };

  return (
    <section className="keep-interview-summary" aria-labelledby="keep-interview-summary-title">
      <div className="keep-interview-summary__heading">
        <div className="keep-interview-summary__eyebrow">
          <span aria-hidden="true"><Check size={14} strokeWidth={1.8} /></span>
          Story gathered
        </div>
        <h1 id="keep-interview-summary-title">I think we have it.</h1>
        <p className="keep-interview-summary__intro">Does this capture what you want them to know? Make any small changes before we put it into words.</p>
      </div>

      <div className="keep-interview-summary__paper">
        <h2 className="keep-interview-summary__paper-label">The heart of your Keep</h2>
        {mode === "edit" ? (
          <>
            <textarea autoFocus className="keep-interview-summary__story keep-interview-summary__editor" aria-label="Edit the heart of your Keep" value={summary} onChange={event => onChange(event.target.value)} maxLength={MAX_SUMMARY_LENGTH} rows={9} placeholder="What do you most want them to know?" />
            <p className="keep-interview-summary__hint">Change, add, or remove anything you like. Your interview answers are kept safe.</p>
            <button type="button" className="keep-interview-summary__small-button" disabled={!summary.trim()} onClick={() => setMode("review")}><Check size={16} aria-hidden="true" /> Done editing</button>
          </>
        ) : (
          <p className="keep-interview-summary__story">{summary.trim() || FALLBACK}</p>
        )}

        {mode === "review" && (
          <div className="keep-interview-summary__tools">
            <button type="button" className="keep-interview-summary__tool" onClick={() => setMode("edit")}><PenLine size={16} aria-hidden="true" /> Edit wording</button>
            {aiReady && !!summary.trim() && <button type="button" className="keep-interview-summary__tool" onClick={() => setMode("refine")}><Sparkles size={16} aria-hidden="true" /> Ask Keep to adjust</button>}
          </div>
        )}
        {mode === "refine" && (
          <div className="keep-interview-summary__refine">
            <label htmlFor="keep-summary-adjustment">What would you like to change?</label>
            <textarea id="keep-summary-adjustment" autoFocus value={instruction} onChange={event => { setInstruction(event.target.value); setSuggestion(null); }} disabled={busy} maxLength={1200} rows={3} placeholder="e.g. Take out the part about work, or focus more on how much I appreciate them." />
            {error && <p role="alert" className="keep-interview-summary__hint">{error}</p>}
            {suggestion !== null && (
              <div className="keep-interview-summary__suggestion" aria-live="polite">
                <span className="keep-interview-summary__paper-label">Suggested adjustment</span>
                <p className="keep-interview-summary__story">{suggestion}</p>
              </div>
            )}
            <div className="keep-interview-summary__refine-actions">
              <button type="button" className="keep-interview-summary__tool" onClick={closeRefine} disabled={busy}>Cancel</button>
              {suggestion !== null ? <button type="button" className="keep-interview-summary__small-button" onClick={() => { onChange(suggestion); closeRefine(); }}><Check size={16} aria-hidden="true" /> Use this version</button>
                : <button type="button" className="keep-interview-summary__small-button" disabled={busy || !instruction.trim()} onClick={() => void refine()}>{busy ? <><Loader2 size={16} className="keep-interview-summary__spin" aria-hidden="true" /> Adjusting…</> : <><Sparkles size={16} aria-hidden="true" /> Suggest adjustment</>}</button>}
            </div>
          </div>
        )}
        {changed && mode !== "refine" && (
          <button type="button" className="keep-interview-summary__restore" onClick={() => { onChange(originalSummary!); setMode("review"); }}><RotateCcw size={13} aria-hidden="true" /> Restore original</button>
        )}
      </div>

      <div className="keep-interview-summary__actions">
        {!aiReady && <p className="keep-interview-summary__note">You can still write your message in your own words.</p>}
        <button type="button" className="keep-interview-summary__primary" onClick={() => onCreate(summary.trim())} disabled={!canApprove}>
          <span>Approve &amp; Create My Message</span>
          <span className="keep-interview-summary__primary-icon" aria-hidden="true"><ArrowRight size={18} strokeWidth={1.6} /></span>
        </button>
        <button type="button" className="keep-interview-summary__secondary" onClick={onWrite} disabled={mode !== "review"}>
          <PenLine size={17} strokeWidth={1.6} aria-hidden="true" />
          <span>Write it myself</span>
        </button>
      </div>
    </section>
  );
}
