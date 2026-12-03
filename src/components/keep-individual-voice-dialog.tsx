import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { CLEARER_VOICE, DEFAULT_INDIVIDUAL_VOICE, normalizeIndividualVoice, hasIndividualVoiceSettings, type IndividualVoiceSettings } from "@/lib/keep-individual-voice";

export type IndividualVoiceControls = {
  contributors: { id: string; name: string }[];
  settings: Record<string, IndividualVoiceSettings>;
  disabled?: boolean;
  onOpen: () => void;
  onPreview: (id: string, settings: IndividualVoiceSettings) => Promise<Blob>;
  onApply: (id: string, settings: IndividualVoiceSettings) => Promise<void>;
};
const sliders: { key: Exclude<keyof IndividualVoiceSettings, "hum">; label: string; hint: string; min: number; max: number; unit: string }[] = [
  { key:"gainDb", label:"Voice volume", hint:"Make quiet voices easier to hear.", min:-12, max:18, unit:" dB" },
  { key:"clarityDb", label:"Speech clarity (EQ)", hint:"Bring words forward if they sound distant or muffled.", min:0, max:9, unit:" dB" },
  { key:"warmthDb", label:"Body & warmth (EQ)", hint:"Reduce muddiness or restore fullness.", min:-8, max:6, unit:" dB" },
  { key:"compression", label:"Even out volume", hint:"Compression balances quieter and louder words.", min:0, max:100, unit:"%" },
  { key:"noiseReduction", label:"Background noise reduction", hint:"Gently reduce quiet background noise between words.", min:0, max:100, unit:"%" },
];
export function KeepIndividualVoiceDialog({ controls, onClose }: { controls: IndividualVoiceControls; onClose: () => void }) {
  const [id, setId] = useState(controls.contributors[0]?.id ?? "");
  const [settings, setSettings] = useState(() => normalizeIndividualVoice(controls.settings[id]));
  const [previewURL, setPreviewURL] = useState("");
  const [previewKind, setPreviewKind] = useState<"original"|"enhanced">("enhanced");
  const [pending, setPending] = useState<"preview"|"apply"|null>(null);
  const [error, setError] = useState("");
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => () => { if (previewURL) URL.revokeObjectURL(previewURL); }, [previewURL]);
  const name = controls.contributors.find(c => c.id === id)?.name ?? "this contributor";
  const change = (next: IndividualVoiceSettings) => { setSettings(next); setPreviewURL(""); setError(""); };
  const select = (next: string) => { setId(next); change(normalizeIndividualVoice(controls.settings[next])); };
  const audition = async (kind: "original"|"enhanced") => {
    setPending("preview"); setError(""); setPreviewURL("");
    try {
      const blob = await controls.onPreview(id, kind === "original" ? DEFAULT_INDIVIDUAL_VOICE : settings);
      if (live.current) { setPreviewKind(kind); setPreviewURL(URL.createObjectURL(blob)); }
    } catch (e) { if (live.current) setError(e instanceof Error ? e.message : "Couldn't prepare the voice preview. Try again."); }
    finally { if (live.current) setPending(null); }
  };
  const apply = async () => {
    setPending("apply"); setError(""); setPreviewURL("");
    try { await controls.onApply(id, settings); if (live.current) onClose(); }
    catch (e) { if (live.current) setError(e instanceof Error ? e.message : "Couldn't save your changes. The original recordings are safe."); }
    finally { if (live.current) setPending(null); }
  };
  const initial = normalizeIndividualVoice(controls.settings[id]);
  const changed = JSON.stringify(initial) !== JSON.stringify(settings);
  return <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
    <DialogContent className="max-h-[90dvh] w-[92vw] max-w-md overflow-y-auto rounded-2xl border-[#51463E] bg-[#26231F] p-5 text-[#F8F3EC]">
      <DialogTitle className="pr-6 font-display text-2xl font-normal">Individual voice adjustments</DialogTitle>
      <DialogDescription className="text-xs leading-relaxed text-[#C8BDB2]">Fine-tune one recording without changing anyone else's voice, music, or timing.</DialogDescription>
      <fieldset disabled={!!pending} className="min-w-0 space-y-4 disabled:opacity-60">
        <label className="block text-xs font-medium">
          Contributor
          <select aria-label="Contributor to enhance" value={id} onChange={e=>select(e.target.value)} className="mt-1.5 w-full rounded-lg border border-[#66594E] bg-[#312B25] p-3 text-sm text-[#F8F3EC]">
            {controls.contributors.map(c => <option value={c.id} key={c.id}>{c.name}{hasIndividualVoiceSettings(controls.settings[c.id]) ? " · Adjusted" : ""}</option>)}
          </select>
        </label>
        <div className="flex gap-2">
          <button type="button" className="keep-studio-secondary-action flex-1 justify-center" onClick={()=>change({...CLEARER_VOICE})}>Clearer voice preset</button>
          <button type="button" className="keep-studio-secondary-action flex-1 justify-center" onClick={()=>change({...DEFAULT_INDIVIDUAL_VOICE})}>Reset to original</button>
        </div>
        {sliders.map(s=><label key={s.key} className="block">
          <span className="flex justify-between gap-2 text-xs font-medium"><span>{s.label}</span><output className="tabular-nums text-[#D7C2A6]">{settings[s.key]}{s.unit}</output></span>
          <input type="range" aria-label={s.label} min={s.min} max={s.max} step={1} value={settings[s.key]} onChange={e=>change({...settings,[s.key]:Number(e.target.value)})} className="mt-1.5 w-full accent-[#D2BA99]" />
          <span className="block text-[11px] leading-4 text-[#BDB3AA]">{s.hint}</span>
        </label>)}
        <label className="block text-xs font-medium">
          Electrical hum / buzz removal
          <select aria-label="Electrical hum removal" value={settings.hum} onChange={e=>change({...settings,hum:e.target.value as IndividualVoiceSettings["hum"]})} className="mt-1.5 w-full rounded-lg border border-[#66594E] bg-[#312B25] p-2.5 text-xs">
            <option value="off">Off</option><option value="60">60 Hz (US & Canada)</option><option value="50">50 Hz</option>
          </select>
          <span className="mt-1 block text-[11px] text-[#BDB3AA]">Try this for a steady electrical buzzing sound.</span>
        </label>
        <div className="rounded-xl border border-[#51463E] p-3">
          <h3 className="text-xs font-medium">Compare {name}'s voice</h3>
          <p className="mt-1 text-[11px] text-[#BDB3AA]">Listen to a short sample without music before saving.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className="keep-studio-secondary-action flex-1 justify-center" onClick={()=>void audition("original")}>Original</button>
            <button type="button" className="keep-studio-secondary-action flex-1 justify-center" onClick={()=>void audition("enhanced")}>Enhanced</button>
          </div>
          {previewURL && <div className="mt-2 text-[11px]">{previewKind === "original" ? "Original" : "Enhanced"} sample · Press play
            <audio key={previewURL} aria-label={previewKind + " voice sample"} controls src={previewURL} className="mt-1 w-full" />
          </div>}
        </div>
      </fieldset>
      {pending && <p role="status" className="text-xs text-[#D7C2A6]">{pending === "apply" ? "Saving your voice adjustments…" : "Preparing the voice sample…"}</p>}
      {error && <p role="alert" className="text-xs text-[#F2B9A5]">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={!!pending} className="keep-studio-secondary-action flex-1 justify-center" onClick={onClose}>Cancel</button>
        <button type="button" disabled={!!pending || !id || !changed} className="flex-1 rounded-lg bg-[#E8DFD2] px-3 py-3 text-xs font-semibold text-[#231D17] disabled:opacity-40" onClick={()=>void apply()}>Apply to {name}</button>
      </div>
      <p className="text-[10px] leading-4 text-[#BDB3AA]">Your original recording stays safe. Strong adjustments may also bring out noise; badly distorted recordings may need a new take.</p>
    </DialogContent>
  </Dialog>;
}
