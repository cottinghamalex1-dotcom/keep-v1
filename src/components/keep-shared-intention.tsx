import "./keep-shared-intention.css";

export function KeepSharedIntention({ message, feelings, note }: {
  message?: string;
  feelings?: readonly string[];
  note: string;
}) {
  if (!message && !feelings?.length) return null;

  return (
    <section className="keep-shared-intention" aria-label="Our shared intention">
      <h2 className="keep-shared-intention__eyebrow">Our shared intention</h2>
      {message && <p className="keep-shared-intention__message">{message}</p>}
      {!!feelings?.length && (
        <ul className="keep-shared-intention__feelings" aria-label="Recipient feelings">
          {feelings.map((feeling, index) => <li key={`${feeling}-${index}`}>{feeling}</li>)}
        </ul>
      )}
      <p className="keep-shared-intention__note">{note}</p>
    </section>
  );
}
