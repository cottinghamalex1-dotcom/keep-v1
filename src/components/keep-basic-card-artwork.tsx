import { BASIC_CARD_LAYOUT, BASIC_CARD_TAGLINE, BASIC_CARD_TAGLINE_SIZE } from "@/lib/keep-card-engraving";
import { KeepTapPhoneIcon } from "@/components/keep-tap-phone-icon";

/** Shared Basic card preview, measured against the approved physical-card reference. */
export function KeepBasicCardArtwork({ decorative = false }: { decorative?: boolean }) {
  const layout = BASIC_CARD_LAYOUT;
  return (
    <>
      <img
        src="/brand/keep-wordmark-ivory.svg"
        alt={decorative ? "" : "Keep"}
        aria-hidden={decorative || undefined}
        className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 object-contain"
        style={{ width: `${layout.logoWidthPercent}%`, top: `${layout.logoCenterYPercent}%` }}
      />
      <span
        aria-hidden={decorative || undefined}
        className="absolute left-[8%] right-[8%] -translate-y-1/2 text-center font-normal italic leading-none tracking-[.01em] text-[#F1EBE3]"
        style={{
          top: `${layout.taglineCenterYPercent}%`,
          fontFamily: '"Keep Film Playfair", Georgia, serif',
          fontSize: `${BASIC_CARD_TAGLINE_SIZE}cqw`,
        }}
      >
        {BASIC_CARD_TAGLINE}
      </span>
      <div
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 text-[#D9CFC2]"
        style={{ width: `${layout.tapCanvasWidthPercent}%`, top: `${layout.tapCenterYPercent}%` }}
      >
        <KeepTapPhoneIcon decorative={decorative} className="block w-full" />
      </div>
    </>
  );
}
