import { BookOpen, ChevronRight, Headphones, Images, Play } from "lucide-react";
import "./keep-return-cover.css";

type Props = {
  name: string;
  from: string;
  year: string;
  onWatch: () => void;
  onListen: () => void;
  onRead: () => void;
  onGallery?: (() => void) | undefined;
};

/** A personal letter cover, not a navigation menu. The film is always the
 * primary invitation, and the other ways to revisit it are one tap away. */
export function KeepReturnCover({ name, from, year, onWatch, onListen, onRead, onGallery }: Props) {
  const author = from.trim();
  const recipient = name.trim() || "You";
  return (
    <section className="keep-return-cover" aria-label={`Keep for ${recipient}`}>
      <header className="keep-return-cover__header"><span className="keep-wordmark">Keep</span></header>
      <div className="keep-return-cover__body">
        <div className="keep-return-cover__dedication">
          <h1>For <span>{recipient}.</span></h1>
          {author && <p>With love, {author}</p>}
          {!author && year && <p>{year}</p>}
        </div>
        <button type="button" className="keep-return-cover__watch" onClick={onWatch}
          aria-label="Experience your Keep — Watch, Listen & Read">
          <span className="keep-return-cover__play-mark" aria-hidden="true"><Play size={13} fill="currentColor" /></span>
          Experience your Keep
        </button>
        <div className="keep-return-cover__alternatives">
          <button type="button" onClick={onListen}><Headphones aria-hidden="true" size={20} strokeWidth={1.5} /><span>Listen &amp; Read</span><ChevronRight aria-hidden="true" size={16} strokeWidth={1.5} /></button>
          <button type="button" onClick={onRead}><BookOpen aria-hidden="true" size={20} strokeWidth={1.5} /><span>Read</span><ChevronRight aria-hidden="true" size={16} strokeWidth={1.5} /></button>
          {onGallery && <button type="button" onClick={onGallery}><Images aria-hidden="true" size={20} strokeWidth={1.5} /><span>Photos &amp; Videos</span><ChevronRight aria-hidden="true" size={16} strokeWidth={1.5} /></button>}
        </div>
      </div>
    </section>
  );
}
