import { KeepNfcAdminEntry } from "@/components/keep-nfc-admin-entry";
import { KeepRecipientEditControl } from "@/components/keep-recipient-edit";
import { KeepNotificationSettingsPanel } from "@/components/keep-notification-settings";
import { KeepCoverPhotoDialog } from "./keep-cover-photo-dialog";
import type { KeepCoverChoice } from "@/lib/keep-cover-photo";
import { KeepOwnerCollaboration } from "./keep-owner-collaboration";
import { useId, useState, type ReactNode } from "react";
import {
  Check,
  ChevronDown,
  Ellipsis,
  Link2,
  MessageCircle,
  PenLine,
  Play,
  Trash2,
} from "lucide-react";
import { KeepDetailsDialog } from "@/components/keep-details-dialog";
import { KeepShareWithContributors } from "@/components/keep-share-with-contributors";
import { KeepEditorCardPreview } from "@/components/keep-editor-card-preview";
import { KeepGiftSummary } from "@/components/keep-gift-activity";
import type { KeepLibraryItem } from "@/components/keep-library-card";
import type { GiftActivity } from "@/lib/keep-gift-activity";

type Props = {
  keep: KeepLibraryItem;
  published: boolean;
  copied: boolean;
  deleting: boolean;
  activity?: GiftActivity;
  activityFailed?: boolean;
  onCopy: () => void;
  onDelete: () => void;
  onCoverChange?: ((choice: KeepCoverChoice) => void) | undefined;
};

const actionClass =
  "keep-library-secondary-action flex min-h-12 flex-col items-center justify-center gap-1.5 rounded-lg px-1 py-2 text-[#594C40] transition-colors hover:bg-[#EEE7DD] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#776451]";

/** Match unfinished Keeps to the signature Preview Keep treatment without exposing sharing. */
export function KeepDraftActions({
  editHref,
  deleting,
  onDelete,
  discloseDelete = true,
  children,
  moreChildren,
}: {
  editHref: string;
  deleting: boolean;
  onDelete: () => void;
  discloseDelete?: boolean;
  children?: ReactNode;
  moreChildren?: ReactNode;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreId = useId();
  const showDelete = !discloseDelete || moreOpen;

  return (
    <div className="keep-draft-actions">
      <a
        href={editHref}
        className="keep-home-create-cta keep-library-view-button keep-library-edit-button"
      >
        <span className="keep-library-view-button__content">
          <span className="keep-library-edit-button__icon" aria-hidden="true">
            <PenLine className="size-3.5" strokeWidth={1.65} />
          </span>
          <span>Continue editing</span>
        </span>
      </a>
      {children}
      <div className="keep-draft-actions__management">
        {discloseDelete && (
          <button
            type="button"
            className="keep-draft-actions__more"
            aria-expanded={moreOpen}
            aria-controls={moreOpen ? moreId : undefined}
            onClick={() => setMoreOpen((value) => !value)}
          >
            <span className="keep-draft-actions__more-content">
              <Ellipsis className="size-4" strokeWidth={1.8} aria-hidden="true" />
              <span>More</span>
              <ChevronDown
                className={`size-3.5 transition-transform ${moreOpen ? "rotate-180" : ""}`}
                strokeWidth={1.7}
                aria-hidden="true"
              />
            </span>
          </button>
        )}
        {showDelete && (
          <div id={moreId} className={discloseDelete ? "keep-draft-actions__drawer" : undefined}>
            {moreChildren}
            <button
              type="button"
              disabled={deleting}
              onClick={onDelete}
              className="keep-draft-actions__delete"
            >
              <span className="keep-draft-actions__delete-icon" aria-hidden="true">
                <Trash2 className="size-3.5" strokeWidth={1.7} />
              </span>
              <span>
                {deleting ? "Deleting…" : discloseDelete ? "Delete this Keep" : "Delete draft"}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Same actions on the home gallery and the full creation archive. */
export function KeepLibraryActions({
  keep,
  published,
  copied,
  deleting,
  activity,
  activityFailed,
  onCopy,
  onDelete,
  onCoverChange,
}: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreId = useId();
  const editHref = `/?edit=${encodeURIComponent(keep.id)}`;

  const locked=keep.productionStatus==="approved"||keep.productionStatus==="shipped";
  const allowReadyNotifications=(keep.voice_mode ?? keep.published_project?.voiceMode)==="together";
  const collaboration=keep.collaborative&&keep.recording_location==="remote" ? <KeepOwnerCollaboration variant="library" keepId={keep.id} recipientName={keep.recipient_name||"someone special"}/> : null;
  const helpLink = <a href={"/support?keep="+encodeURIComponent(keep.id)} className="keep-library-more-option"><span className="keep-library-more-icon"><MessageCircle size={16}/></span><span className="keep-library-more-label">Get help with this Keep</span></a>;
  if (!published)
    return <KeepDraftActions editHref={editHref} deleting={deleting} onDelete={onDelete} moreChildren={<>{collaboration}{helpLink}</>}>
      <KeepNotificationSettingsPanel key={keep.id} keepId={keep.id} allowReadyNotifications={allowReadyNotifications}/>
    </KeepDraftActions>;

  return (
    <div className="space-y-2.5">
      <KeepGiftSummary activity={activity} failed={activityFailed} />
      {keep.productionStatus!=="awaiting"&&<a
        href={`/recipient?owner=${encodeURIComponent(keep.id)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="keep-home-create-cta keep-library-view-button"
      >
        <span className="keep-library-view-button__content">
          <span className="keep-library-view-button__play" aria-hidden="true">
            <Play className="size-3.5 translate-x-px fill-current" strokeWidth={1.5} />
          </span>
          <span>Preview Keep</span>
        </span>
      </a>}
      <KeepNfcAdminEntry keepId={keep.id} />
      {keep.productionStatus==="shipped"&&<KeepRecipientEditControl keepId={keep.id}/>}
      <div className={`grid ${locked?"grid-cols-2":"grid-cols-3"} gap-1`}>
        {!locked&&<a href={editHref} className={actionClass}>
          <PenLine className="size-[17px]" strokeWidth={1.7} aria-hidden="true" /> <span>Edit</span>
        </a>}
        <button type="button" onClick={onCopy} className={actionClass}>
          {copied ? (
            <Check className="size-[17px] text-[#526F54]" aria-hidden="true" />
          ) : (
            <Link2 className="size-[17px]" strokeWidth={1.7} aria-hidden="true" />
          )}
          <span aria-live="polite">{copied ? "Copied!" : "Share Keep"}</span>
        </button>
        <button
          type="button"
          aria-expanded={moreOpen}
          aria-controls={moreId}
          onClick={() => setMoreOpen((v) => !v)}
          className={`${actionClass} ${moreOpen ? "bg-[#EEE7DD]" : ""}`}
        >
          <Ellipsis className="size-[17px]" aria-hidden="true" /> <span>More</span>
        </button>
      </div>
      <p className="text-center text-[11px] leading-5 text-muted-foreground">Sharing links expire after 10 minutes. Do not write them to NFC cards.</p>
      {moreOpen && (
        <div id={moreId} className="keep-library-more-panel">
          {collaboration}
          {helpLink}
          <KeepShareWithContributors keepId={keep.id} recipient={keep.recipient_name??""} project={keep.published_project} variant="library" />
          <KeepEditorCardPreview variant="library" project={{ ...keep.published_project, publicationToken: keep.published_at ? keep.id : undefined }} />
          {!locked && onCoverChange && <KeepCoverPhotoDialog keep={keep} onChange={onCoverChange} />}
          <KeepDetailsDialog keep={keep} />
          <KeepNotificationSettingsPanel
            key={keep.id}
            keepId={keep.id}
            variant="library"
            allowReadyNotifications={allowReadyNotifications}
            activity={activity}
            activityFailed={activityFailed}
          />
          {!locked&&<button
            type="button"
            disabled={deleting}
            onClick={onDelete}
            className="keep-library-more-option keep-library-more-option--danger"
          >
            <span className="keep-library-more-icon" aria-hidden="true">
              <Trash2 className="size-4" strokeWidth={1.7} />
            </span>
            <span className="keep-library-more-label">
              {deleting ? "Deleting…" : "Delete this Keep"}
            </span>
          </button>}
        </div>
      )}
    </div>
  );
}
