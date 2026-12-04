import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Play, Square } from "lucide-react";
import { acquirePlaybackSession, releasePlaybackSession } from "@/lib/keep-audio";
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
  { key:"noiseReduction", label:"Background noise reduction", hint:"Reduce steady background noise between words.", min:0, max:100, unit:"%" },
];
export function KeepIndividualVoiceDialog({ controls, onClose }: { controls: IndividualVoiceControls; onClose: () => void }) {
  const [id, setId] = useState(controls.contributors[0]?.id ?? "");
  const [settings, setSettings] = useState(() => normalizeIndividualVoice(controls.settings[id]));
  const [preview, setPreview] = useState<{ kind: "original" | "enhanced"; status: "loading" | "playing" } | null>(null);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const live = useRef(true);
  const audioContext = useRef<AudioContext | null>(null);
  const audioSource = useRef<AudioBufferSourceNode | null>(null);
  const sessionOwner = useRef({});
  // Invalidate asynchronous decoding if a setting or contributor changes.
  const previewRequest = useRef(0);
  const invalidatePlayback = useCallback(() => {
    ++previewRequest.current;
    const source = audioSource.current;
    audioSource.current = null;
    if (source) {
      source.onended = null;
      try { source.stop(); } catch { /* Already ended. */ }
      source.disconnect();
    }
    releasePlaybackSession(sessionOwner.current);
  }, []);
  const stopPreview = () => { invalidatePlayback(); setPreview(null); };
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      invalidatePlayback();
      const context = audioContext.current;
      audioContext.current = null;
      if (context && context.state !== "closed") void context.close().catch(() => undefined);
    };
  }, [invalidatePlayback]);
  const name = controls.contributors.find(c => c.id === id)?.name ?? "this contributor";
  const change = (next: IndividualVoiceSettings) => { stopPreview(); setSettings(next); setError(""); };
  const select = (next: string) => { setId(next); change(normalizeIndividualVoice(controls.settings[next])); };
  const audition = async (kind: "original" | "enhanced") => {
    if (preview?.kind === kind) { stopPreview(); return; }
    stopPreview();
    const request = previewRequest.current;
    const current = () => live.current && request === previewRequest.current;
    setError("");
    setPreview({ kind, status: "loading" });
    try {
      const AudioContextClass = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) throw new Error("Voice preview isn't supported in this browser.");
      acquirePlaybackSession(sessionOwner.current);
      const context = audioContext.current ?? new AudioContextClass({ latencyHint: "playback" });
      audioContext.current = context;
      // The audio context must be unlocked during the actual tap (especially
      // on iOS), before downloading/processing/decoding the selected sample.
      // Decoded audio can then start automatically without a second tap.
      const unlocked = context.resume();
      const [, blob] = await Promise.all([unlocked, controls.onPreview(id, kind === "original" ? DEFAULT_INDIVIDUAL_VOICE : settings)]);
      if (!current()) return;
      const clip = await context.decodeAudioData(await blob.arrayBuffer());
      if (!current()) return;
      const source = context.createBufferSource();
      source.buffer = clip;
      source.connect(context.destination);
      audioSource.current = source;
      source.onended = () => {
        if (audioSource.current !== source) return;
        audioSource.current = null;
        source.disconnect();
        releasePlaybackSession(sessionOwner.current);
        if (current()) setPreview(null);
      };
      source.start();
      setPreview({ kind, status: "playing" });
    } catch (e) {
      if (current()) {
        stopPreview();
        setError(e instanceof Error ? e.message : "Couldn't play the voice preview. Try again.");
      }
    }
  };
  const apply = async () => {
    stopPreview();
    setApplying(true); setError("");
    try { await controls.onApply(id, settings); if (live.current) onClose(); }
    catch (e) { if (live.current) setError(e instanceof Error ? e.message : "Couldn't save your changes. The original recordings are safe."); }
    finally { if (live.current) setApplying(false); }
  };
  const initial = normalizeIndividualVoice(controls.settings[id]);
  const changed = JSON.stringify(initial) !== JSON.stringify(settings);
  const enhancedActive = preview?.kind === "enhanced";
  const originalActive = preview?.kind === "original";
  return <Dialog open onOpenChange={open => { if (!open && !applying) onClose(); }}>
    <DialogContent className="flex max-h-[90dvh] w-[92vw] max-w-md flex-col gap-3 overflow-hidden rounded-2xl border-[#51463E] bg-[#26231F] p-5 text-[#F8F3EC]">
      <div className="shrink-0 space-y-3">
        <DialogTitle className="pr-6 font-display text-2xl font-normal">Individual voice adjustments</DialogTitle>
        <DialogDescription className="text-xs leading-relaxed text-[#C8BDB2]">Fine-tune one recording without changing anyone else's voice, music, or timing.</DialogDescription>
        <label className="block text-xs font-medium">
          Contributor
          <select aria-label="Contributor to enhance" disabled={applying} value={id} onChange={e=>select(e.target.value)} className="mt-1.5 w-full rounded-lg border border-[#66594E] bg-[#312B25] p-3 text-sm text-[#F8F3EC]">
            {controls.contributors.map(c => <option value={c.id} key={c.id}>{c.name}{hasIndividualVoiceSettings(controls.settings[c.id]) ? " · Adjusted" : ""}</option>)}
          </select>
        </label>
        <div className="space-y-1.5" role="group" aria-label="Voice preview controls">
          <div className="flex items-stretch gap-2">
            <button type="button" disabled={applying || !id} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#E8DFD2] px-3 py-2.5 text-sm font-semibold text-[#231D17] disabled:opacity-40" onClick={()=>void audition("enhanced")}>
              {enhancedActive ? (preview.status === "loading" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Square className="h-4 w-4" fill="currentColor" aria-hidden="true" />) : <Play className="h-4 w-4" fill="currentColor" aria-hidden="true" />}
              {enhancedActive ? (preview.status === "loading" ? "Cancel preview" : "Stop preview") : "Play preview"}
            </button>
            <button type="button" disabled={applying || !id} className="keep-studio-secondary-action min-h-11 justify-center px-3" onClick={()=>void audition("original")}>{originalActive ? (preview.status === "loading" ? "Cancel original" : "Stop original") : "Original"}</button>
          </div>
          <p role="status" aria-live="polite" className="text-[11px] text-[#BDB3AA]">{preview?.status === "loading" ? "Preparing voice preview…" : preview?.status === "playing" ? `Playing ${name}'s ${originalActive ? "original" : "adjusted"} voice` : "Hear all of this contributor’s sections with your current adjustments, without saving or music."}</p>
          {error && <p role="alert" className="text-xs text-[#F2B9A5]">{error}</p>}
        </div>
      </div>
      <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain pr-1">
        <fieldset disabled={applying} className="min-w-0 space-y-4 disabled:opacity-60">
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
        </fieldset>
        {applying && <p role="status" className="text-xs text-[#D7C2A6]">Saving your voice adjustments…</p>}
        <div className="flex gap-2">
          <button type="button" disabled={applying} className="keep-studio-secondary-action flex-1 justify-center" onClick={onClose}>Cancel</button>
          <button type="button" disabled={applying || !id || !changed} className="flex-1 rounded-lg bg-[#E8DFD2] px-3 py-3 text-xs font-semibold text-[#231D17] disabled:opacity-40" onClick={()=>void apply()}>Apply to {name}</button>
        </div>
        <p className="text-[10px] leading-4 text-[#BDB3AA]">Your original recording stays safe. Strong adjustments may also bring out noise; badly distorted recordings may need a new take.</p>
      </div>
    </DialogContent>
  </Dialog>;
}
