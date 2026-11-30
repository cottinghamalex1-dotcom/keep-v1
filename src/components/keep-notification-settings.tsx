import { useEffect, useId, useState } from "react";
import { Bell, Check, ChevronDown, Loader2 } from "lucide-react";
import { loadKeepNotificationSettings, saveKeepNotificationSettings, type KeepNotificationSettings, type GiftActivity } from "@/lib/keep-gift-activity";
import { KeepGiftTimeline } from "@/components/keep-gift-activity";
import { readKeepSession } from "@/lib/keep-cloud";
import { parseReadyEmails } from "../../supabase/functions/keep-gift-events/notifications";

type Props = {
  keepId: string;
  variant?: "library";
  allowReadyNotifications: boolean;
  activity?: GiftActivity;
  activityFailed?: boolean;
};

export function KeepNotificationSettingsPanel({
  keepId, variant, allowReadyNotifications, activity, activityFailed,
}: Props) {
  const library = variant === "library";
  const panelId = useId();
  const [settings, setSettings] = useState<KeepNotificationSettings|null>(null);
  const [open, setOpen] = useState(false);
  const [emails, setEmails] = useState("");
  const [firstOpen, setFirstOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const apply = (next:KeepNotificationSettings) => {
    setSettings(next);setEmails(next.readyEmails.join(", "));setFirstOpen(next.firstOpen);
  };
  useEffect(()=>{
    if(!open)return;
    let cancelled=false;
    setSettings(null);setError("");setSaved(false);
    void loadKeepNotificationSettings(keepId).then(next=>{if(!cancelled)apply(next);}).catch(e=>{
      if(!cancelled)setError(e instanceof Error?e.message:"Couldn't load your notification preferences.");
    });
    return ()=>{cancelled=true;};
  },[keepId,open,attempt]);
  const locked = !!settings && !["pending","unconfigured"].includes(settings.readyState);
  const firstLocked = !!settings && (!!settings.firstExperiencedAt || ["sent","sending","unknown"].includes(settings.firstOpenState));
  const save = async () => {
    if(!settings||busy)return;
    const list=allowReadyNotifications ? parseReadyEmails(emails.split(/[,;\n]+/).map(e=>e.trim()).filter(Boolean)) : [];
    if(!list){setError("Enter up to 10 valid email addresses, separated by commas.");return;}
    setBusy(true);setSaved(false);setError("");
    try{apply(await saveKeepNotificationSettings(keepId,list,firstOpen));setSaved(true);}
    catch(e){setError(e instanceof Error?e.message:"Couldn't save your preferences. Please retry.");}
    finally{setBusy(false);}
  };
  const myEmail = open ? readKeepSession()?.user.email : undefined;
  return <section className={library ? "keep-library-more-details" : "rounded-xl border border-[#E3D8CB] bg-[#FFFCF8] text-[#403328]"}>
    <button type="button" className={library ? "keep-library-more-option" : "flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left"} aria-expanded={open} aria-controls={open ? panelId : undefined} disabled={busy} onClick={()=>setOpen(v=>!v)}>
      {library ? <>
        <span className="keep-library-more-icon" aria-hidden="true"><Bell className="size-4" strokeWidth={1.7}/></span>
        <span className="keep-library-more-label">Notifications</span>
        <ChevronDown className="keep-library-more-arrow" aria-hidden="true"/>
      </> : <>
        <Bell className="size-4 shrink-0 text-[#887461]" strokeWidth={1.6} aria-hidden="true"/>
        <span className="flex-1 text-sm font-medium">Notifications <span className="ml-1 text-[10px] font-normal text-[#8D7A68]">Optional</span></span>
        <ChevronDown className={`size-4 transition-transform ${open?"rotate-180":""}`} aria-hidden="true"/>
      </>}
    </button>
    {open&&<div id={panelId} className={library ? "keep-library-more-details__body" : "border-t border-[#EAE1D7] px-4 pt-4"}>
      <div className="space-y-4 pb-4 text-[#403328]">
      {!settings&&!error&&<p role="status" className="flex items-center gap-2 text-xs text-[#766451]"><Loader2 className="size-4 animate-spin"/> Loading preferences…</p>}
      {settings&&<>
        {!settings.emailConfigured&&<p role="status" className="rounded-lg bg-[#F3EADF] p-3 text-xs leading-5 text-[#796957]">Email delivery is not configured yet. Your preferences can still be saved.</p>}
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={firstOpen} disabled={firstLocked||busy} onChange={e=>{setFirstOpen(e.target.checked);setSaved(false);}} className="mt-1 size-5 shrink-0 accent-[#403328]"/>
          <span><span className="block text-sm font-medium">Tell me when my Keep is first experienced</span><span className="mt-1 block text-xs leading-5 text-[#796957]">Receive one email when someone experiences your Keep for the first time. Your own signed-in previews don’t count.</span>
          {settings.firstExperiencedAt&&<span className="mt-1 block text-xs text-[#796957]">{settings.firstOpenState==="sent"?"First-open notification sent.":"This Keep has already been experienced."}</span>}</span>
        </label>
        {allowReadyNotifications&&<div className="space-y-2 border-t border-[#EAE1D7] pt-4">
          <label className="block text-sm font-medium" htmlFor={`ready-emails-${keepId}`}>Let everyone know when it’s ready</label>
          <p className="text-xs leading-5 text-[#796957]">Add the email addresses of the people who helped create this Keep. They’ll receive one note when the Keep is saved and ready to experience. The viewing link isn’t included, so the gift can remain a surprise.</p>
          <textarea id={`ready-emails-${keepId}`} rows={2} value={emails} onChange={e=>{setEmails(e.target.value);setSaved(false);}} disabled={locked||busy} placeholder="Email addresses, separated by commas" autoComplete="off" className="w-full resize-y rounded-lg border border-[#DCD2C6] bg-white p-3 text-[16px] leading-6 disabled:bg-[#F3EDE5]"/>
          {myEmail&&!locked&&!emails.split(/[,;\n]+/).some(e=>e.trim().toLowerCase()===myEmail.toLowerCase())&&<button type="button" disabled={busy} className="text-xs underline underline-offset-4 text-[#755A43]" onClick={()=>{setEmails(v=>[v.trim(),myEmail].filter(Boolean).join(", "));setSaved(false);}}>Include me</button>}
          {locked&&<p className="text-xs text-[#796957]">{settings.readyState==="sent"?"Ready notifications sent.":settings.readyState==="sending"?"Sending ready notifications…":"Delivery could not be confirmed. No duplicate emails will be sent."}</p>}
          {!locked&&<p className="text-[11px] leading-5 text-[#796957]">Leave blank to send no ready notifications. Only add people you have permission to email.</p>}
        </div>}
        <button type="button" disabled={busy} onClick={()=>void save()} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#2B241D] px-4 py-3 text-xs font-medium text-[#FFFCF8] disabled:opacity-60">{busy?<><Loader2 className="size-4 animate-spin"/> Saving…</>:saved?<><Check className="size-4"/> Preferences saved</>:"Save notification preferences"}</button>
      </>}
      {error&&<p role="alert" className="text-xs leading-5 text-[#9B3529]">{error}{!settings&&<button type="button" className="ml-2 underline" onClick={()=>setAttempt(v=>v+1)}>Retry</button>}</p>}
      <p className="text-[10px] leading-4 text-[#8D7A68]">Private to your account. No viewing identities or tracking details are included.</p>
      </div>
      {library&&(activity||activityFailed)&&<div className="border-t border-[#EAE1D7] pt-3">
        <KeepGiftTimeline activity={activity} failed={activityFailed}/>
      </div>}
    </div>}
  </section>;
}
