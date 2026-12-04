import { KeepBasicCardArtwork } from "@/components/keep-basic-card-artwork";
import { KeepTapPhoneIcon } from "@/components/keep-tap-phone-icon";

type KeepMiniCardProps = {
  variant: "basic" | "signature";
  className?: string;
};

/**
 * A deliberately compact, shared product preview for shopping surfaces.
 * Unlike the full-scale card editor, this keeps the Keep wordmark legible
 * even at the small size used inside the mobile navigation drawer.
 */
export function KeepMiniCard({ variant, className = "" }: KeepMiniCardProps) {
  const engraved = variant === "signature";

  return (
    <div
      role="img"
      aria-label={engraved ? "Matte-black Signature Keep card with personalized engraving and phone-tap icon" : "Matte-black Basic Keep card with Keep logo, Some things are worth keeping., and phone-tap icon"}
      className={`@container relative aspect-[1.586] w-full overflow-hidden rounded-[8px] border border-[#6B6662]/70 bg-[#101010] shadow-[0_10px_24px_rgba(16,13,11,.22)] ${className}`}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(142deg,rgba(255,255,255,.10),transparent_28%,rgba(255,255,255,.015)_70%,rgba(255,255,255,.05))]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-[3px] rounded-[5px] border border-white/[.06]" />
      {engraved ? (
        <>
          <img
            src="/brand/keep-wordmark-ivory.svg"
            alt=""
            aria-hidden="true"
            className="absolute left-[9%] top-[12%] h-[25%] w-[35%] object-contain object-left"
          />
          <span aria-hidden="true" className="absolute top-[45%] left-[9%] font-display text-[8px] italic leading-none text-[#D9CFC2] sm:text-[10px]">
            With love
          </span>
          <KeepTapPhoneIcon decorative className="pointer-events-none absolute top-[12%] right-[8%] w-[4.8%] text-[#D9CFC2]" />
        </>
      ) : (
        <KeepBasicCardArtwork decorative />
      )}
    </div>
  );
}
