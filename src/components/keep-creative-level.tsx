import { ArrowRight, Check, ChevronDown, Heart, SlidersHorizontal, Sparkles } from "lucide-react";
import type { CreativeContext, CreativeLevel } from "@/lib/keep-creative-level";
import "./keep-creative-level.css";

const levels = [
  {
    id: "beautiful",
    name: "Make it beautiful for me",
    label: "RECOMMENDED",
    description: "Let Keep bring everything together beautifully. No editing needed.",
    detail: "Thoughtful music · gentle motion · clear voices · elegant captions",
    icon: Sparkles,
  },
  {
    id: "personal",
    name: "Make it my own",
    label: "PERSONAL TOUCH",
    description: "Start with a beautiful film and add your personal touch.",
    detail: "Music · photo styles · captions · voice effects",
    icon: Heart,
  },
  {
    id: "detail",
    name: "Fine-tune the details",
    label: "CREATIVE CONTROL",
    description: "Shape every moment, just the way you want it.",
    detail: "Photo framing & timing · transitions · caption timing · sound mixing",
    icon: SlidersHorizontal,
  },
] as const;
const contextText: Record<CreativeContext, string> = {
  solo: "Your words, your voice, your moments.",
  together: "Every voice and every moment, beautifully brought together.",
  remote: "Everyone’s contributions, brought together in one beautiful Keep.",
};

export function KeepCreativeChoices({
  level,
  context,
  onChange,
  onCreate,
  disabled = false,
}: {
  level: CreativeLevel;
  context: CreativeContext;
  onChange: (level: CreativeLevel) => void;
  onCreate: () => void;
  disabled?: boolean;
}) {
  return (
    <section className="keep-creative-choice-page">
      <header className="keep-creative-intro">
        <span className="keep-creative-seal">
          <Sparkles size={23} strokeWidth={1.5} />
        </span>
        <p className="keep-creative-overline">THE ART OF MAKING IT YOURS</p>
        <h1>
          Make something <em>meaningful.</em>
        </h1>
        <p>{contextText[context]} How involved would you like to be?</p>
      </header>
      <div
        className="keep-creative-options"
        role="group"
        aria-label="Choose your creative involvement"
      >
        {levels.map(({ id, name, label, description, detail, icon: Icon }) => (
          <button
            type="button"
            key={id}
            aria-pressed={level === id}
            className="keep-creative-option"
            onClick={() => onChange(id)}
            disabled={disabled}
          >
            <span className="keep-creative-option-icon">
              <Icon size={21} strokeWidth={1.6} />
            </span>
            <span className="keep-creative-option-copy">
              <span className="keep-creative-option-meta">{label}</span>
              <strong>{name}</strong>
              <span className="keep-creative-description">{description}</span>
              {level === id && <span className="keep-creative-detail">{detail}</span>}
            </span>
            <span className="keep-creative-check" aria-hidden="true">
              {level === id && <Check size={15} strokeWidth={2.3} />}
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="keep-creative-primary"
        onClick={onCreate}
        disabled={disabled}
      >
        <span>Bring my Keep to life</span>
        <span className="keep-creative-arrow">
          <ArrowRight size={20} strokeWidth={1.7} />
        </span>
      </button>
      <p className="keep-creative-footnote">
        A beautiful starting point for everyone. Change your level anytime.
      </p>
    </section>
  );
}

export function KeepCreativeLevelSelector({
  level,
  onChange,
}: {
  level: CreativeLevel;
  onChange: (level: CreativeLevel) => void;
}) {
  return (
    <div className="keep-creative-level-selector">
      <label htmlFor="keep-creative-level">Creative involvement</label>
      <div className="keep-creative-select">
        <select
          id="keep-creative-level"
          value={level}
          onChange={(e) => onChange(e.target.value as CreativeLevel)}
        >
          {levels.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </div>
      <p>Change your level anytime. Your choices stay exactly as they are.</p>
    </div>
  );
}

export function KeepCreativeReady({
  context,
  onPersonalize,
  onDetail,
}: {
  context: CreativeContext;
  onPersonalize: () => void;
  onDetail: () => void;
}) {
  return (
    <div className="keep-creative-ready">
      <span className="keep-creative-ready-icon">
        <Check size={16} />
      </span>
      <div className="min-w-0">
        <strong>
          {context === "solo"
            ? "Your Keep is beautifully assembled."
            : "Your voices, beautifully together."}
        </strong>
        <p>
          Music, gentle transitions, voice enhancements and caption styling are already taken care
          of.
        </p>
        <div className="keep-creative-ready-actions">
          <button type="button" onClick={onPersonalize}>
            Make it my own <ArrowRight size={13} />
          </button>
          <button type="button" onClick={onDetail}>
            Fine-tune the details
          </button>
        </div>
      </div>
    </div>
  );
}
