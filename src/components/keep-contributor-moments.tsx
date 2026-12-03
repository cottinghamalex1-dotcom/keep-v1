import { useEffect, useRef, useState } from "react";
import { Images, RefreshCw, X } from "lucide-react";
import { listRemoteMedia, type RemoteMediaItem } from "@/lib/keep-remote";
import type { MediaItem } from "@/lib/keep-project";

export function importedContributorMomentIds(moments: readonly MediaItem[]): Set<string> {
  return new Set(moments.flatMap(item => item.remoteMediaId ? [item.remoteMediaId] : []));
}

type Props = {
  keepId: string;
  moments: MediaItem[];
  onImport: (media: RemoteMediaItem[]) => Promise<number>;
  onClose: () => void;
  onReview: () => void;
  selectAllOnOpen?: boolean;
};

export function KeepContributorMoments({ keepId, moments, onImport, onClose, onReview, selectAllOnOpen = false }: Props) {
  const [media, setMedia] = useState<RemoteMediaItem[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const lock = useRef(false);
  const imported = importedContributorMomentIds(moments);
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    void listRemoteMedia(keepId).then(result => {
      if (!active) return;
      const shared = result.media.filter(item => item.purpose !== "selfie");
      setMedia(shared);
      setSelected(selectAllOnOpen ? shared.filter(item => !imported.has(item.id)).map(item => item.id) : []);
    }).catch(issue => {
      if (active) setError(issue instanceof Error ? issue.message : "Couldn't load shared photos. Try again.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [keepId, refresh, selectAllOnOpen]);
  const available = media.filter(item => !imported.has(item.id));
  const choices = available.filter(item => selected.includes(item.id));
  const people = Array.from(new Set(media.map(item => item.contributorId)));
  const restore = async () => {
    if (!choices.length || lock.current) return;
    lock.current = true; setImporting(true); setError("");
    try {
      const latest = await listRemoteMedia(keepId);
      const fresh = choices.map(choice => latest.media.find(item => item.id === choice.id && item.purpose !== "selfie"));
      if (fresh.some(item => !item)) throw new Error("A selected moment is no longer available. Refresh and try again.");
      const count = await onImport(fresh as RemoteMediaItem[]);
      setAdded(count); setSelected([]);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Couldn't restore these moments. Your current film is unchanged.");
    } finally { lock.current = false; setImporting(false); }
  };
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 px-4 py-[max(16px,env(safe-area-inset-top))] backdrop-blur-sm">
    <section role="dialog" aria-modal="true" aria-labelledby="contributor-moments-title" className="flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-[22px] bg-[#F7F5F2] text-[#30271F] shadow-2xl">
      <header className="shrink-0 border-b border-[#E6DED3] p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 id="contributor-moments-title" className="font-display text-[28px] leading-tight">Contributor photos &amp; videos</h2>
          <button type="button" autoFocus disabled={importing} onClick={onClose} aria-label="Close contributor photos" className="grid size-10 shrink-0 place-items-center rounded-full border border-[#D8CCBF] disabled:opacity-40"><X size={18}/></button>
        </div>
        <p className="mt-2 text-xs leading-5 text-[#746E67]">Revisit the original shared uploads anytime. Choose the moments to add back into your Keep.</p>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-xs text-[#746E67]">{loading ? "Loading shared moments…" : media.length + " shared moments"}</p>
          <button type="button" disabled={loading || importing} onClick={() => setRefresh(value => value + 1)} className="flex min-h-10 items-center gap-1 text-xs disabled:opacity-40"><RefreshCw size={14}/> Refresh</button>
        </div>
        {error && <p role="alert" className="mb-3 rounded-xl border border-[#D8CCBF] p-3 text-sm">{error}</p>}
        {!loading && !error && !media.length && <p className="py-8 text-center text-sm text-[#746E67]">No shared uploads are available for this Keep yet.</p>}
        {!!available.length && <button type="button" disabled={loading || importing} onClick={() => setSelected(choices.length === available.length ? [] : available.map(item => item.id))} className="mb-3 min-h-10 text-xs font-medium">{choices.length === available.length ? "Clear selection" : "Select all not in film"}</button>}
        {!loading && people.map(id => {
          const group = media.filter(item => item.contributorId === id);
          return <section key={id} className="mb-5">
            <h3 className="mb-2 font-display text-xl">{group[0]?.contributorName} <span className="font-sans text-xs text-[#746E67]">· {group.length}</span></h3>
            <div className="grid grid-cols-2 gap-2">{group.map(item => {
              const present = imported.has(item.id);
              return <label key={item.id} className="relative overflow-hidden rounded-xl border border-[#D8CCBF] bg-white">
                {item.kind === "image" ? <img src={item.signedUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full object-cover"/> : <video src={item.signedUrl} muted playsInline preload="metadata" className="aspect-square w-full object-cover"/>}
                <input type="checkbox" aria-label={"Select " + item.name + " from " + item.contributorName} checked={present || selected.includes(item.id)} disabled={present || importing} onChange={event => setSelected(old => event.target.checked ? [...old, item.id] : old.filter(value => value !== item.id))} className="absolute right-2 top-2 size-5 accent-[#81674D]"/>
                <div className="p-2"><p className="truncate text-xs font-medium">{item.name}</p><p className="mt-1 text-[10px] text-[#746E67]">{present ? "Already in your Keep" : item.kind === "image" ? "Photo · Available" : "Video · Available"}</p></div>
              </label>;
            })}</div>
          </section>;
        })}
        {!!added && <p role="status" className="text-sm">Added {added} shared {added === 1 ? "moment" : "moments"} to your Keep.</p>}
      </div>
      <footer className="shrink-0 space-y-2 border-t border-[#E6DED3] p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
        <button type="button" disabled={loading || importing || !choices.length} onClick={() => void restore()} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#211D19] px-4 text-sm font-medium text-white disabled:opacity-40"><Images size={16}/>{importing ? "Restoring shared moments…" : "Add " + choices.length + " selected " + (choices.length === 1 ? "moment" : "moments")}</button>
        {!!added && <button type="button" disabled={importing} onClick={onReview} className="min-h-11 w-full rounded-xl border border-[#D8CCBF] text-sm">Review photo &amp; video framing</button>}
      </footer>
    </section>
  </div>;
}
