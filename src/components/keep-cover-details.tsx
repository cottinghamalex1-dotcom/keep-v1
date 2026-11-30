import "./keep-cover-details.css";

export type KeepCoverDetails = {
  /** Optional card addressee, independent of the film's recipient name. */
  recipient?: string | undefined;
  title?: string | undefined;
  occasion?: string | undefined;
  from?: string | undefined;
  date?: string | undefined;
};

/** The visible identity of a Keep, independent of the film's opening message. */
export function KeepCoverDetails({ title, occasion, from, date }: KeepCoverDetails) {
  const cardTitle = title?.trim();
  const category = occasion?.trim();
  const sender = from?.trim().replace(/^FROM\s+/i, "").trim();
  const savedDate = date?.trim();
  const distinctOccasion = category && category.toLowerCase() !== "other" &&
    (!cardTitle || !cardTitle.toLowerCase().includes(category.toLowerCase())) ? category : undefined;
  if (!cardTitle && !distinctOccasion && !sender && !savedDate) return null;
  return <div className="keep-cover-details" role="group" aria-label="Keep details">
    {(cardTitle || distinctOccasion) && <p className="keep-cover-details__title">{cardTitle || distinctOccasion}</p>}
    {cardTitle && distinctOccasion && <p className="keep-cover-details__occasion">{distinctOccasion}</p>}
    {(sender || savedDate) && <p className="keep-cover-details__metadata">
      {sender && <span>From {sender}</span>}
      {sender && savedDate && <span aria-hidden="true" className="keep-cover-details__separator">·</span>}
      {savedDate && <span>{savedDate}</span>}
    </p>}
  </div>;
}
