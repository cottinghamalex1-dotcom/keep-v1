import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Download, Eye, X } from "lucide-react";
import type { KeepSession } from "@/lib/keep-cloud";
import {
  buildEngravingSvg,
  CARD_WIDTH_MM,
  CARD_HEIGHT_MM,
  downloadEngravingSvg,
  engravingFileName,
  loadEngravingAssets,
  savedEngravingDesign,
  type Artwork,
  type EngravingDesign,
} from "@/lib/keep-engraving-svg";
import { loadOrderArtwork, sameOrderArtwork, loadPracticeArtwork, samePracticeArtwork, type OrderArtwork, type PracticeArtwork } from "@/lib/keep-admin-engraving";

type Prepared = { design: EngravingDesign; quantity: number; artwork: Artwork };

function ArtworkPreview({
  prepared,
  onDownload,
  busy,
  sample,
}: {
  prepared: Prepared;
  onDownload: () => void;
  busy: boolean;
  sample?: boolean;
}) {
  const { artwork, design, quantity } = prepared;
  const { width, height, x, y } = artwork.bounds;
  // Identical path geometry to the downloaded file, with preview styling only.
  const preview = artwork.svg.replace('fill="#000000"', 'fill="#e8e2d8"');
  return (
    <div className="keep-admin-artwork-preview">
      <img
        className="keep-admin-artwork-card"
        src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(preview)}
        alt={
          design.variant === "signature"
            ? "Signature engraving artwork preview"
            : "Basic artwork preview with Keep tagline"
        }
      />
      <div className="min-w-0">
        <p className="font-semibold text-sm">
          {design.variant === "signature"
            ? "Signature · Personalized"
            : "Basic · Logo, tagline and tap mark"}{" "}
          {sample ? "· TEST ONLY" : "· " + quantity + " card(s)"}
        </p>
        <p className="mt-1 text-xs leading-5">
          Card canvas: {CARD_WIDTH_MM} × {CARD_HEIGHT_MM} mm. Artwork: {width.toFixed(2)} ×{" "}
          {height.toFixed(2)} mm.
        </p>
        <p className="text-xs leading-5">
          Artwork offset from card top-left: {x.toFixed(2)} mm right, {y.toFixed(2)} mm down.
        </p>
        {artwork.warnings.map((w) => (
          <p key={w} className="mt-2 text-xs text-[#8c443a]" role="status">
            {w}
          </p>
        ))}
        <button
          type="button"
          disabled={busy}
          className="keep-admin-button keep-admin-button--primary mt-3"
          onClick={onDownload}
        >
          <Download size={16} aria-hidden="true" />
          {busy
            ? "Checking…"
            : sample
              ? "Download " + (design.variant === "signature" ? "Signature" : "Basic") + " test SVG"
              : "Download " + (design.variant === "signature" ? "Signature" : "Basic") + " SVG"}
        </button>
      </div>
    </div>
  );
}

export function KeepAdminEngraving({
  purchaseId,
  enabled,
  verifiedSession,
  onReview,
  reviewed,
}: {
  purchaseId: string;
  enabled: boolean;
  verifiedSession: () => Promise<KeepSession>;
  onReview?: ((revision: string) => Promise<void>) | undefined;
  reviewed?: boolean;
}) {
  const [loaded, setLoaded] = useState<{ order: OrderArtwork; prepared: Prepared[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const prepare = async () => {
    setBusy(true);
    setError("");
    setLoaded(null);
    try {
      const order = await loadOrderArtwork(purchaseId, await verifiedSession());
      const assets = order.designs.some(d=>!d.artwork) ? await loadEngravingAssets() : null;
      setLoaded({
        order,
        prepared: order.designs.map((d) => ({
          ...d,
          artwork: d.artwork ?? buildEngravingSvg(d.design, assets!),
        })),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to prepare engraving artwork.");
    } finally {
      setBusy(false);
    }
  };
  const download = async (prepared: Prepared) => {
    if (!enabled || !loaded) return;
    setBusy(true);
    setError("");
    try {
      const fresh = await loadOrderArtwork(purchaseId, await verifiedSession());
      if (!sameOrderArtwork(loaded.order, fresh)) {
        setLoaded(null);
        throw new Error(
          "The order or published design changed. Load and review the latest artwork before downloading.",
        );
      }
      downloadEngravingSvg(
        prepared.artwork,
        engravingFileName(fresh.orderReference, prepared.design.variant, fresh.revision),
      );
    } catch (e) {
      setLoaded(null);
      setError(e instanceof Error ? e.message : "Unable to download artwork.");
    } finally {
      setBusy(false);
    }
  };
  const review = async () => {
    if (!enabled || !loaded || !onReview) return;
    setBusy(true); setError("");
    try {
      const fresh = await loadOrderArtwork(purchaseId, await verifiedSession());
      if (!sameOrderArtwork(loaded.order, fresh)) {
        setLoaded(null);
        throw new Error("The published design or order changed. Reload the latest artwork before approving.");
      }
      await onReview(fresh.revision);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to record artwork review.");
    } finally { setBusy(false); }
  };
  return (
    <section className="keep-admin-artwork" aria-label="Engraving artwork">
      <h4 className="font-semibold text-sm">Engraving artwork</h4>
      <p className="mt-1 text-xs leading-5">
        Retrieve the exact customer-approved card design at physical size. This is a vector file, not a mockup or a
        cutting job. Review the text, layout and quantities before engraving.
      </p>
      <button
        type="button"
        className="keep-admin-button mt-3"
        disabled={!enabled || busy}
        onClick={() => void prepare()}
      >
        <Eye size={16} aria-hidden="true" />
        {busy && !loaded
          ? "Preparing artwork…"
          : loaded
            ? "Reload latest artwork"
            : "View approved SVG"}
      </button>
      {error && (
        <p role="alert" className="keep-admin-error mt-3">
          {error}
        </p>
      )}
      {enabled && loaded && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-[#655749]">
            Published design: {new Date(loaded.order.revision).toLocaleString()}. One SVG per card
            style; engrave the indicated quantity. No private film content is engraved.
          </p>
          {loaded.prepared.map((p) => (
            <ArtworkPreview
              key={p.design.variant}
              prepared={p}
              busy={busy}
              onDownload={() => void download(p)}
            />
          ))}
          <p className="text-xs leading-5">
            Import into xTool Studio, select fill engraving (not Cut or Score), check the artwork
            dimensions and offset (do not resize cropped artwork to the card size), confirm your
            supplier’s actual blank and NFC keep-out area, and align with a jig. Downloading does
            not approve the artwork or change fulfillment status.
          </p>
          {onReview && !reviewed && <button type="button" className="keep-admin-button keep-admin-button--primary" disabled={busy} onClick={() => void review()}>
            {busy ? "Checking…" : "Approve reviewed artwork"}
          </button>}
          {reviewed && <p className="text-xs font-semibold text-[#34643D]">Artwork review recorded.</p>}
        </div>
      )}
    </section>
  );
}

export function KeepAdminEngravingTest() {
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const prepare = async () => {
    setBusy(true);
    setError("");
    try {
      const design = savedEngravingDesign(undefined, "basic");
      setPrepared({
        design,
        quantity: 1,
        artwork: buildEngravingSvg(design, await loadEngravingAssets()),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to prepare test artwork.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="keep-admin-panel" aria-label="Engraver test">
      <h3 className="font-display text-xl">Test your engraver</h3>
      <p className="mt-1 text-xs leading-5">
        Download the exact Basic Keep card artwork (logo, tagline and tap symbol). No customer
        order, payment or production status is affected.
      </p>
      {!prepared && (
        <button
          className="keep-admin-button mt-3"
          type="button"
          disabled={busy}
          onClick={() => void prepare()}
        >
          <Eye size={16} aria-hidden="true" />
          {busy ? "Preparing…" : "Prepare Basic test SVG"}
        </button>
      )}
      {error && (
        <p role="alert" className="keep-admin-error mt-3">
          {error}
        </p>
      )}
      {prepared && (
        <ArtworkPreview
          sample
          prepared={prepared}
          busy={busy}
          onDownload={() =>
            downloadEngravingSvg(prepared.artwork, engravingFileName("TEST-ONLY", prepared.design.variant))
          }
        />
      )}
      <p className="mt-3 text-xs leading-5 text-[#655749]">
        For the M2 10W diode: confirm the supplier's engraving-safe coating, card dimensions and NFC
        keep-out region first. Use the enclosure, ventilation and supplier-approved test settings.
        Verify NFC before and after. Never engrave the chip or antenna area.
      </p>
    </section>
  );
}

/** Preview and download a single published Keep without creating a customer order.
 * The commissioning output is visibly identified as TEST-ONLY (including its
 * filename), while the engraved geometry stays identical to production. */
export function KeepAdminPublishedEngraving({
  keepId,
  recipient,
  verifiedSession,
}: {
  keepId: string;
  recipient: string;
  verifiedSession: () => Promise<KeepSession>;
}) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button type="button" className="keep-admin-button" aria-label={"Download engraving SVG for " + recipient}>
          <Download size={16} aria-hidden="true" /> Download engraving SVG
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[200] bg-[#171311]/60 backdrop-blur-[5px]" />
        <Dialog.Content className="keep-admin keep-admin-engraving-dialog" aria-describedby={undefined}>
          <Dialog.Close aria-label="Close engraving preview" className="keep-admin-button keep-admin-engraving-close">
            <X size={18} aria-hidden="true" />
          </Dialog.Close>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8a7055]">Practice engraving · Test only</p>
          <Dialog.Title className="font-display mt-2 text-2xl">Card artwork for {recipient}</Dialog.Title>
          <PracticeEngravingBody keepId={keepId} recipient={recipient} verifiedSession={verifiedSession} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PracticeEngravingBody({ keepId, recipient, verifiedSession }: {
  keepId: string;
  recipient: string;
  verifiedSession: () => Promise<KeepSession>;
}) {
  const [loaded, setLoaded] = useState<{ record: PracticeArtwork; prepared: Prepared } | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoaded(null); setBusy(true); setError("");
    void (async () => {
      try {
        const record = await loadPracticeArtwork(keepId, await verifiedSession());
        const artwork = buildEngravingSvg(record.design, await loadEngravingAssets());
        if (active) setLoaded({ record, prepared: { design: record.design, artwork, quantity: 1 } });
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Unable to prepare test artwork.");
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => { active = false; };
    // The verifiedSession callback captures the current admin session; reload
    // only on a new Keep or an explicit retry, not when a session refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keepId, revision]);
  const download = async () => {
    if (!loaded || busy) return;
    setBusy(true); setError("");
    try {
      const fresh = await loadPracticeArtwork(keepId, await verifiedSession());
      if (!samePracticeArtwork(loaded.record, fresh))
        throw new Error("The published card design changed. Reload and review the latest artwork before downloading.");
      downloadEngravingSvg(
        loaded.prepared.artwork,
        engravingFileName("TEST-ONLY-" + recipient.slice(0, 25) + "-" + fresh.keepId.slice(0, 8), fresh.design.variant, fresh.revision),
      );
    } catch (e) {
      setLoaded(null);
      setError(e instanceof Error ? e.message : "Unable to download test artwork.");
    } finally { setBusy(false); }
  };
  return (
    <div className="mt-3 space-y-3">
      <p className="text-sm leading-6">This is the saved published card design, at actual physical size, for engraving practice. No payment, order, approval or fulfillment status is changed.</p>
      {busy && !loaded && <p role="status" className="text-sm">Preparing artwork…</p>}
      {error && <p role="alert" className="keep-admin-error">{error}</p>}
      {error && !busy && <button type="button" className="keep-admin-button" onClick={() => setRevision(n => n + 1)}>Reload artwork</button>}
      {loaded && <>
        <p className="text-xs text-[#655749]">Published: {new Date(loaded.record.revision).toLocaleString()}.</p>
        <ArtworkPreview sample prepared={loaded.prepared} busy={busy} onDownload={() => void download()} />
        <p className="text-xs leading-5 text-[#655749]">Import the SVG at its original size into xTool Studio. Use fill engraving, not Cut or Score. Verify the dimensions, alignment, actual blank, and NFC keep-out area before engraving.</p>
      </>}
    </div>
  );
}
