import { useState } from "react";
import { Copy } from "lucide-react";
import { viewingLink } from "@/lib/keep-publish";
import { validatePermanentNfcLink } from "@/lib/keep-nfc-validation";

export const adminNfcUrl = viewingLink;
export const checkAdminNfcLink = (url: string) => validatePermanentNfcLink(url, new URL(viewingLink("")).origin);

export function KeepAdminNfcLink({token}: { token?: string | null | undefined }) {
  const [copyStatus, setCopyStatus] = useState("");
  if (!token) return <p>Not ready for NFC programming. Publish the Keep and confirm it has a permanent credential.</p>;
  const url = adminNfcUrl(token);
  const check = checkAdminNfcLink(url);
  if (!check.ok) return <p role="alert">Not ready for NFC programming. {check.reason} Do not program this card.</p>;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("NFC link copied.");
    } catch {
      setCopyStatus("Unable to copy automatically. Select the NFC link and copy it manually.");
    }
  };
  return <div className="mt-2">
    {new URL(url).hostname.endsWith(".vercel.app") && <p role="status"><strong>Sandbox only.</strong> Program only a designated test card. Never use this link on a production card.</p>}
    <p>NTAG213 compatible · {check.tagBytes}/{check.capacityBytes} bytes</p>
    <input className="keep-admin-field keep-admin-record-url" aria-label="Permanent NFC Link" value={url} readOnly onFocus={event => event.currentTarget.select()}/>
    <div className="keep-admin-record-actions">
      <button className="keep-admin-button" type="button" onClick={() => void copy()}><Copy size={15} aria-hidden="true"/>Copy NFC Link</button>
    </div>
    {copyStatus && <p role="status">{copyStatus}</p>}
    <p>For programming physical Keep cards only. Do not send this link. Use Share Keep for temporary viewing.</p>
  </div>;
}
