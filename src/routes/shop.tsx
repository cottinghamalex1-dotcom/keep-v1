import { createFileRoute, redirect } from "@tanstack/react-router";

const storefront = "https://mykeepcard.com";
const packages = {
  personal: {
    name: "Personal Keep",
    price: 59,
    includes: ["One contributor", "Up to a 1:00 film", "Standard Keep Card (no personalized engraving)", "Standard packaging", "Guided message prompts"],
    personalization: "Choose a recipient and prepare your personal message. The physical card is not personalized.",
  },
  signature: {
    name: "Signature Keep",
    price: 79,
    includes: ["One or two contributors", "Up to a 3:00 film", "Personalized engraving", "Premium packaging", "Guided message prompts", "Final review before delivery"],
    personalization: "Choose a recipient, prepare your personal message, and review the film and engraving before delivery.",
  },
  family: {
    name: "Family Keep",
    price: 129,
    includes: ["Unlimited contributors", "Unlimited film length", "Personalized engraving", "Premium packaging", "Guided message prompts", "Final review before delivery"],
    personalization: "Choose a recipient, invite the people you want to include, and review the film and engraving before delivery.",
  },
} as const;

type PackageSlug = keyof typeof packages;
export function packageSlug(value: unknown): PackageSlug | undefined {
  if (value === "personal" || value === "signature" || value === "family") return value;
}

export const Route = createFileRoute("/shop")({
  validateSearch: (search: Record<string, unknown>) => ({ package: packageSlug(search.package) }),
  beforeLoad: ({ search }) => {
    if (!search.package) throw redirect({ href: storefront + "/shop", statusCode: 301 });
  },
  head: () => ({ meta: [{ title: "Review your Keep package" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: PackageSummary,
});

function PackageSummary() {
  const slug = Route.useSearch().package;
  if (!slug) return null;
  const plan = packages[slug];
  return <main className="min-h-dvh bg-[#f7f4ef] text-[#231f1b]">
    <div className="mx-auto w-full max-w-xl px-5 py-10 sm:px-8">
      <header className="mb-8 flex items-center justify-between gap-4">
        <a href={storefront} className="keep-wordmark">Keep</a>
        <a href={storefront + "/shop"} className="text-sm underline underline-offset-4">Compare packages</a>
      </header>
      <section className={slug === "signature" ? "rounded-[28px] border-2 border-[#887360] bg-[#fffdf9] p-6 sm:p-9" : "rounded-[28px] border border-[#ded5c9] bg-[#fffdf9] p-6 sm:p-9"} aria-labelledby="selected-package">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#6d6256]">{slug === "signature" ? "Most popular" : "Your selected package"}</p>
        <h1 id="selected-package" className="mt-2 font-display text-4xl">{plan.name}</h1>
        <p className="mt-3 text-2xl font-semibold">${plan.price}</p>
        <h2 className="mt-7 text-lg font-semibold">What’s included</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-[#51483e]">
          {plan.includes.map(feature => <li key={feature}>{feature}</li>)}
        </ul>
        <h2 className="mt-7 text-lg font-semibold">Personalization</h2>
        <p className="mt-2 text-sm leading-6 text-[#51483e]">{plan.personalization}</p>
        <h2 className="mt-7 text-lg font-semibold">Made Right Guarantee</h2>
        <p className="mt-2 text-sm leading-6 text-[#51483e]">If your Keep arrives damaged, contains a production error, or does not match the content you approved, we will remake it or refund it.</p>
        <aside className="mt-8 rounded-xl border border-[#ded5c9] bg-[#f7f4ef] p-4">
          <p className="font-semibold">Ordering is not open yet.</p>
          <p className="mt-1 text-sm text-[#51483e]">No payment is collected on this page.</p>
          <a href={storefront + "/#waitlist"} className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">Get launch updates</a>
        </aside>
      </section>
    </div>
  </main>;
}
