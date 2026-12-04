import { useEffect, useId, useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowRight, ChevronDown } from "lucide-react";
import { KeepReadingMusic } from "@/components/keep-reading-music";
import { splitLetterSentences } from "@/lib/keep-immersive-reading";
import "./keep-read-letter.css";

const FONTS = ["Editorial", "Classic", "Sans serif"] as const;
const THEMES = ["Ivory", "Paper", "Sepia", "Night"] as const;
const SIZES = [18, 21, 24, 27, 30, 34, 38] as const;
const LETTER_SPACING = [-0.02, 0, 0.035, 0.065] as const;
const LINE_SPACING = [1.4, 1.55, 1.8, 2] as const;
const DEFAULT_PREFERENCES = { font: 0, theme: 0, size: 2, letters: 0, lines: 1 };
type ReadingPreferences = typeof DEFAULT_PREFERENCES;
const PREFERENCES_KEY = "keep.recipient.read.preferences.v1";

function readPreferences(): ReadingPreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? "{}") ?? {};
    const index = (value: unknown, count: number, fallback: number) =>
      typeof value === "number" && Number.isInteger(value) && value >= 0 && value < count ? value : fallback;
    return {
      font: index(saved.font, FONTS.length, DEFAULT_PREFERENCES.font),
      theme: index(saved.theme, THEMES.length, DEFAULT_PREFERENCES.theme),
      size: index(saved.size, SIZES.length, DEFAULT_PREFERENCES.size),
      letters: index(saved.letters, LETTER_SPACING.length, DEFAULT_PREFERENCES.letters),
      lines: index(saved.lines, LINE_SPACING.length, DEFAULT_PREFERENCES.lines),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function Stepper({ label, value, min, max, display, onChange }: {
  label: string; value: number; min: number; max: number; display: string;
  onChange: (value: number) => void;
}) {
  return <div className="keep-read__setting-row">
    <span>{label}</span>
    <div className="keep-read__stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Decrease ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output aria-live="polite">{display}</output>
      <button type="button" aria-label={`Increase ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  </div>;
}

type Props = {
  name: string; from: string; year: string; paragraphs: string[];
  speakerNames?: string[] | undefined; speakerIds?: string[] | undefined; musicMood: string;
  creatorPreview?: boolean; onBack: () => void; onFinish: () => void;
};

export function KeepReadLetter({ name, from, year, paragraphs, speakerNames, speakerIds, musicMood, creatorPreview = false, onBack, onFinish }: Props) {
  const signature = from.trim();
  // A saved paragraph (or legacy caption) can end partway through a
  // sentence. Join adjacent text within the same contributor's turn first.
  const turns: { text: string; speaker: string; identity: string }[] = [];
  paragraphs.forEach((paragraph, i) => {
    const text = paragraph.trim();
    if (!text) return;
    const speaker = speakerNames?.[i]?.trim() ?? "";
    const identity = speakerIds?.[i] || speaker;
    const previous = turns[turns.length - 1];
    if (previous && previous.identity === identity && previous.speaker === speaker) {
      previous.text += " " + text;
    } else {
      turns.push({ text, speaker, identity });
    }
  });
  const passages = turns.map(({ text, speaker }) => ({ sentences: splitLetterSentences(text), speaker }));
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [panel, setPanel] = useState<"music" | "settings" | null>(null);
  const settingsId = useId();
  useEffect(() => {
    if (!creatorPreview) setPreferences(readPreferences());
  }, [creatorPreview]);

  const updatePreferences = (next: ReadingPreferences) => {
    setPreferences(next);
    // These are private reading preferences, never part of the authored Keep.
    if (!creatorPreview) {
      try { localStorage.setItem(PREFERENCES_KEY, JSON.stringify(next)); } catch { /* Still works for this visit. */ }
    }
  };

  const readingStyle = {
    "--read-font-size": `${SIZES[preferences.size]}px`,
    "--read-letter-spacing": `${LETTER_SPACING[preferences.letters]}em`,
    "--read-line-height": LINE_SPACING[preferences.lines],
  } as CSSProperties;

  return <main className="app-shell">
    <section className="keep-read" data-theme={THEMES[preferences.theme]} data-font={FONTS[preferences.font]} style={readingStyle} aria-label={`Read the Keep for ${name}`}>
      <header className="keep-read__header">
        <button type="button" aria-label="Back to experiences" onClick={onBack} className="keep-read__back"><ArrowLeft size={20} strokeWidth={1.6} /></button>
        <img src="/brand/keep-wordmark.svg" alt="Keep" className="keep-read__wordmark" />
        <span className="size-11" aria-hidden="true" />
      </header>
      <article className="keep-read__article">
        <div className="keep-read__toolbar" onKeyDown={event => {
          if (event.key === "Escape") {
            const trigger = event.currentTarget.querySelector<HTMLButtonElement>('button[aria-expanded="true"]');
            setPanel(null);
            trigger?.focus();
          }
        }}>
          <KeepReadingMusic musicMood={musicMood} expanded={panel === "music"} onExpandedChange={open => setPanel(open ? "music" : null)} />
          <button type="button" className="keep-read__tool keep-read__settings-trigger" aria-expanded={panel === "settings"} aria-controls={settingsId} onClick={() => setPanel(panel === "settings" ? null : "settings")}>
            Reading settings <ChevronDown size={13} aria-hidden="true" />
          </button>
          <div id={settingsId} hidden={panel !== "settings"} className="keep-read__panel keep-read__settings">
            <div className="keep-read__panel-heading">
              <h2>Reading settings</h2>
              <button type="button" className="keep-read__reset" onClick={() => updatePreferences(DEFAULT_PREFERENCES)}>Reset</button>
            </div>
            <Stepper label="Text size" value={preferences.size} min={0} max={SIZES.length - 1} display={String(SIZES[preferences.size])} onChange={size => updatePreferences({ ...preferences, size })} />
            <div className="keep-read__setting">
              <span id={`${settingsId}-font`}>Font</span>
              <div className="keep-read__font-options" role="group" aria-labelledby={`${settingsId}-font`}>
                {FONTS.map((font, i) => <button key={font} type="button" data-font={font} aria-pressed={preferences.font === i} onClick={() => updatePreferences({ ...preferences, font: i })}>{font}</button>)}
              </div>
            </div>
            <Stepper label="Letter spacing" value={preferences.letters} min={0} max={LETTER_SPACING.length - 1} display={["Classic", "Normal", "Wide", "Wider"][preferences.letters] ?? "Normal"} onChange={letters => updatePreferences({ ...preferences, letters })} />
            <Stepper label="Line spacing" value={preferences.lines} min={0} max={LINE_SPACING.length - 1} display={["Close", "Normal", "Relaxed", "Open"][preferences.lines] ?? "Normal"} onChange={lines => updatePreferences({ ...preferences, lines })} />
            <div className="keep-read__setting">
              <span id={`${settingsId}-theme`}>Background</span>
              <div className="keep-read__theme-options" role="group" aria-labelledby={`${settingsId}-theme`}>
                {THEMES.map((theme, i) => <button key={theme} type="button" data-swatch={theme} aria-pressed={preferences.theme === i} onClick={() => updatePreferences({ ...preferences, theme: i })}><span aria-hidden="true">Aa</span>{theme}</button>)}
              </div>
            </div>
          </div>
        </div>
        <div className="keep-read__opening">
          <h1 className="keep-read__name">{name}</h1>
          <p className="keep-read__byline">{[signature ? `from ${signature}` : "", year].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="keep-read__story">{passages.map(({ sentences, speaker }, i) => (
          <section key={i} className="keep-read__passage">
            {speaker && <p className="keep-read__speaker">{speaker}</p>}
            {sentences.map((sentence, j) => (
              <p key={j} className={i === 0 && j === 0 ? "keep-read__paragraph keep-read__paragraph--opening" : "keep-read__paragraph"}>{sentence}</p>
            ))}
          </section>
        ))}</div>
        <footer className="keep-read__closing">
          <p className="keep-read__signoff">{signature ? "With love," : "With love"}</p>
          {signature && <p className="keep-read__signature">{signature}</p>}
          <button type="button" className="keep-read__finish" onClick={onFinish}>
            <span>Finish reading</span><span className="keep-read__finish-arrow" aria-hidden="true"><ArrowRight size={18} strokeWidth={1.5} /></span>
          </button>
        </footer>
      </article>
    </section>
  </main>;
}
