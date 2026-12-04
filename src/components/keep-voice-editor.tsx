import { useState } from "react";
import { KeepIndividualVoiceDialog, type IndividualVoiceControls } from "@/components/keep-individual-voice-dialog";
import { ArrowRight, Check, ChevronDown, Headphones, Mic2, SlidersHorizontal, Volume2, X } from "lucide-react";
import { KEEP_VOICE_GROUPS, isRetiredVoiceTone } from "@/lib/keep-voice-profiles";
import type { AudioMix, VoiceTone } from "@/lib/keep-project";

type Props = {
  advanced?: boolean;
  hasVoice: boolean; duration?: number | undefined; playing: boolean;
  tone: VoiceTone; voiceVolume: number; musicVolume: number; mix: AudioMix;
  onClose: () => void; onRerecord: () => void;
  onPlayPreview: () => void; onTone: (tone: VoiceTone) => void;
  onVolume: (track: "voice" | "music", value: number) => void;
  onMix: (change: Partial<AudioMix>) => void;
  onRemoteManage?: (() => void) | undefined;
  individualVoices?: IndividualVoiceControls | undefined;
};
const formatTime = (seconds: number) => {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

export function KeepVoiceEditor({ advanced, hasVoice, duration, tone, voiceVolume, musicVolume, mix,
  onClose, onRerecord, onTone, onVolume, onMix, onRemoteManage, individualVoices }: Props) {
  const [individualOpen, setIndividualOpen] = useState(false);
  const volumeSlider = (label: string, track: "voice" | "music", value: number) => <label className="block">
    <span className="mb-1 flex items-center justify-between text-[11px] text-[#D8CDC1]"><span>{label}</span><output className="tabular-nums">{value}%</output></span>
    <input aria-label={label} type="range" min={0} max={100} value={value}
      onChange={event => onVolume(track, Number(event.target.value))} className="w-full accent-[#D2BA99]" />
  </label>;
  return <section className="keep-studio-compact p-3.5 sm:p-4" aria-label="Voice editor">
    <div className="flex items-center justify-between gap-3">
      <div><h2 className="font-display text-[25px] leading-none">Voice</h2>
        <p className="mt-1.5 text-[11px] text-[#BDB3AA]">Professionally polished, still unmistakably you.</p></div>
      <button type="button" onClick={onClose} aria-label="Close voice" className="keep-studio-icon-button"><X className="size-4" /></button>
    </div>

    {isRetiredVoiceTone(tone) && <p className="mt-3 text-[11px] text-[#BDB3AA]">Your previous voice sound is preserved until you choose a new one.</p>}
    <div className="mt-3 space-y-3" aria-label="Voice sound options">
      {KEEP_VOICE_GROUPS.map(group => <div key={group.title} role="group" aria-label={group.title}>
        <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-[.13em] text-[#BFB4A9]">{group.title}</h3>
        <div className="grid grid-cols-3 gap-2">{group.choices.map(item => <button key={item.key} type="button" disabled={!hasVoice}
        onClick={() => onTone(item.key)} aria-pressed={tone === item.key}
        className={`keep-studio-choice relative min-h-[70px] min-w-0 px-2.5 py-2.5 text-left disabled:opacity-40 ${tone === item.key ? "keep-studio-choice--selected" : ""}`}>
        <span className="flex items-center justify-between gap-1 text-[12px] font-semibold text-[#F8F3EC]">{item.title}
          {tone === item.key && <Check className="size-3.5 shrink-0 text-[#E7D3B9]" />}</span>
        <span className="mt-1 block text-[10px] leading-[1.3] text-[#BFB4A9]">{item.description}</span>
      </button>)}</div></div>)}
    </div>

    <div className="mt-3 flex items-center gap-2 text-[11px] text-[#BDB3AA]" role="status">
      <Headphones className="size-4 shrink-0 text-[#D7C2A6]" />
      {hasVoice ? `${formatTime(duration ?? 0)} · Enhanced automatically` : "Record your voice to choose a sound"}
    </div>
    {(individualVoices || onRemoteManage) && <div className={`mt-3 grid gap-2 ${individualVoices && onRemoteManage ? "grid-cols-2" : "grid-cols-1"}`}>
      {individualVoices && <button type="button" disabled={individualVoices.disabled} onClick={() => { individualVoices.onOpen(); setIndividualOpen(true); }} className="keep-studio-secondary-action min-h-12 min-w-0 justify-center gap-2 px-2 text-center disabled:opacity-40">
        <SlidersHorizontal className="size-4 shrink-0"/> <span className="min-w-0">Individual voice adjustments</span>
      </button>}
      {onRemoteManage && <button type="button" onClick={onRemoteManage} className="keep-studio-secondary-action min-h-12 min-w-0 justify-center gap-2 px-2 text-center">
        <Mic2 className="size-4 shrink-0"/> <span className="min-w-0">Check remote recordings</span>
      </button>}
    </div>}
    {individualOpen && individualVoices && <KeepIndividualVoiceDialog controls={individualVoices} onClose={() => setIndividualOpen(false)} />}

    {advanced!==false && <details open={advanced || undefined} className="keep-studio-more mt-3">
      <summary className="flex min-h-10 cursor-pointer items-center justify-between text-[11px] font-medium text-[#D7C2A6]">
        <span className="flex items-center gap-2"><Volume2 className="size-4" /> More voice & music settings</span>
        <ChevronDown className="size-4 transition-transform" />
      </summary>
      <div className="space-y-3 border-t border-[#51463E] pb-1 pt-3">
        {volumeSlider("Voice volume", "voice", voiceVolume)}
        {volumeSlider("Music volume", "music", musicVolume)}
        <label className="flex items-center justify-between gap-3 rounded-lg border border-[#51463E] p-2.5 text-[11px] text-[#E8DCCF]">
          Lower the music beneath the voice
          <input type="checkbox" checked={mix.ducking} onChange={e => onMix({ ducking: e.target.checked })} className="size-4 accent-[#D2BA99]" />
        </label>
        <button type="button" onClick={onRerecord} className="keep-studio-secondary-action w-full justify-center"><Mic2 className="size-4" />Re-record<ArrowRight className="size-3" /></button>
        <p className="text-[10px] leading-4 text-[#BEB4A9]">Rumble reduction, gentle noise cleanup, EQ, compression and peak protection apply automatically. Quiet noise reduction depends on browser support.</p>
      </div>
    </details>}
  </section>;
}
