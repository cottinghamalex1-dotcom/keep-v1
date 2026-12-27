import { useId, useState, type ReactNode } from "react";
import { ArrowRight, AudioLines, Feather, Images, Play } from "lucide-react";
import { KeepCoverDetails, type KeepCoverDetails as CoverDetails } from "./keep-cover-details";
import "./keep-return-cover.css";
import { KeepThankYou } from "./keep-thank-you";

type Props = {
  name: string;
  details: CoverDetails;
  onWatch: () => void;
  onListen: () => void;
  onRead: () => void;
  onGallery?: (() => void) | undefined;
  galleryPhotoUrl?: string | undefined;
  onSavedFilm?: (() => void) | undefined;
  playbackIssue?: string | undefined;
  onRefreshMedia?: (() => void) | undefined;
  allowThankYou?: boolean | undefined;
  recipientVault?: ReactNode;
};

/** A personal letter cover, not a navigation menu. The film is always the
 * primary invitation, with quieter, editorial ways to revisit the gift. */
export function KeepReturnCover({ name, details, onWatch, onListen, onRead, onGallery, galleryPhotoUrl, onSavedFilm, playbackIssue, onRefreshMedia, allowThankYou, recipientVault }: Props) {
  const recipient = name.trim() || "You";
  const id = useId();
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const hasGalleryPhoto = !!galleryPhotoUrl && failedPhoto !== galleryPhotoUrl;
  return (
    <section className={`keep-return-cover${allowThankYou ? " keep-return-cover--with-thanks" : ""}`} aria-label={`Keep for ${recipient}`}>
      <header className="keep-return-cover__header"><span className="keep-wordmark">Keep</span></header>
      <div className="keep-return-cover__body">
        <div className="keep-return-cover__dedication">
          <h1>For <span>{recipient}.</span></h1>
          <KeepCoverDetails {...details} />
        </div>
        <button type="button" className="keep-home-create-cta keep-return-cover__watch" onClick={onWatch}
          aria-label="Experience your Keep — Watch, Listen & Read">
          <span className="keep-return-cover__watch-copy">
            <span className="keep-return-cover__watch-eyebrow">Made just for you</span>
            <span className="keep-return-cover__watch-title">Experience your Keep</span>
          </span>
          <span className="keep-return-cover__play-mark" aria-hidden="true"><Play size={22} strokeWidth={1.5} fill="currentColor" /></span>
        </button>
        {playbackIssue && <p role="alert" className="mt-3 text-center text-xs leading-5 text-muted-foreground">{playbackIssue}</p>}
        {playbackIssue && onRefreshMedia && <button type="button" className="mx-auto mt-2 block min-h-11 text-xs text-muted-foreground underline" onClick={onRefreshMedia}>Reload your Keep</button>}
        <section className="keep-return-cover__alternatives" aria-labelledby={`${id}-more`}>
          <h2 id={`${id}-more`}>Other ways to experience</h2>
          <div className="keep-return-cover__collection">
            <button type="button" className="keep-return-cover__tile keep-return-cover__tile--voice" onClick={onListen}
              aria-labelledby={`${id}-voice-title`} aria-describedby={`${id}-voice-description`}>
              <span className="keep-return-cover__tile-top" aria-hidden="true">
                <AudioLines size={23} strokeWidth={1.35} />
                <ArrowRight size={15} strokeWidth={1.35} />
              </span>
              <span className="keep-return-cover__tile-title" id={`${id}-voice-title`}>Hear their words</span>
              <span className="keep-return-cover__tile-description" id={`${id}-voice-description`}>Listen &amp; read along</span>
            </button>
            <button type="button" className="keep-return-cover__tile keep-return-cover__tile--letter" onClick={onRead}
              aria-labelledby={`${id}-letter-title`} aria-describedby={`${id}-letter-description`}>
              <span className="keep-return-cover__tile-top" aria-hidden="true">
                <Feather size={22} strokeWidth={1.35} />
                <ArrowRight size={15} strokeWidth={1.35} />
              </span>
              <span className="keep-return-cover__tile-title" id={`${id}-letter-title`}>Read their letter</span>
              <span className="keep-return-cover__tile-description" id={`${id}-letter-description`}>The words, at your pace</span>
            </button>
            {onGallery && <button type="button" className="keep-return-cover__tile keep-return-cover__tile--gallery" onClick={onGallery}
              aria-labelledby={`${id}-gallery-title`} aria-describedby={`${id}-gallery-description`}>
              <span className="keep-return-cover__gallery-preview" aria-hidden="true">
                <span className="keep-return-cover__gallery-frame">
                  {hasGalleryPhoto
                    ? <img src={galleryPhotoUrl} alt="" loading="lazy" onError={() => setFailedPhoto(galleryPhotoUrl)} />
                    : <Images size={23} strokeWidth={1.3} />}
                </span>
              </span>
              <span className="keep-return-cover__gallery-copy">
                <span className="keep-return-cover__tile-title" id={`${id}-gallery-title`}>Revisit the moments</span>
                <span className="keep-return-cover__tile-description" id={`${id}-gallery-description`}>Explore photos &amp; videos</span>
              </span>
              <ArrowRight className="keep-return-cover__gallery-arrow" size={16} strokeWidth={1.35} aria-hidden="true" />
            </button>}
          </div>
          {onSavedFilm && <button type="button" className="mt-4 min-h-11 w-full text-center text-xs text-muted-foreground underline underline-offset-4" onClick={onSavedFilm}>Watch previously saved film</button>}
        </section>
        {allowThankYou && <footer className="keep-return-cover__thanks"><KeepThankYou />{recipientVault}</footer>}
      </div>
    </section>
  );
}
