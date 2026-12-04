import { useState } from "react";
import { Download, Eye } from "lucide-react";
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
import { loadOrderArtwork, sameOrderArtwork, type OrderArtwork } from "@/lib/keep-admin-engraving";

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
              ? "Download Basic test SVG"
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
      const assets = await loadEngravingAssets();
      setLoaded({
        order,
        prepared: order.designs.map((d) => ({
          ...d,
          artwork: buildEngravingSvg(d.design, assets),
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
        Generate the saved card design at physical size. This is a vector file, not a mockup or a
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
            : "View engraving artwork"}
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
