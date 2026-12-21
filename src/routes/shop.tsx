import { createFileRoute, redirect } from "@tanstack/react-router";

const storefront = "https://mykeepcard.com";
const creationKit = [
  "Guided message prompts",
  "Contributor invitation templates",
  "Recipient reveal ideas",
  "Review-before-finish process",
] as const;
const packages = {
  personal: {
    name: "Personal Keep",
    price: 59,
    includes: [{label: "One physical Keep Card",emphasis: false}, {label: "Standard physical card design",emphasis: true}, {label: "One finished film up to 1 minute",emphasis: true}, {label: "One contributor only",emphasis: true}, {label: "Guided creation tools",emphasis: false}, {label: "Private browser viewing",emphasis: false}, {label: "No app or account required",emphasis: false}, {label: "Made to revisit",emphasis: false}],
    personalization: "Choose a recipient and prepare your personal message. The physical card is not personalized.",
  },
  signature: {
    name: "Signature Keep",
    price: 79,
    includes: [{label: "One physical Keep Card",emphasis: false}, {label: "Personalized engraving",emphasis: true}, {label: "One finished film up to 3 minutes",emphasis: true}, {label: "One or two contributors",emphasis: true}, {label: "Guided creation tools",emphasis: false}, {label: "Private browser viewing",emphasis: false}, {label: "No app or account required",emphasis: false}, {label: "Made to revisit",emphasis: false}, {label: "Premium gift packaging",emphasis: true}, {label: "BONUS: The Keep Creation Kit",emphasis: true}],
    personalization: "Choose a recipient, prepare your personal message, and approve the film and engraving before sending it to production.",
  },
  family: {
    name: "Family Keep",
    price: 129,
    includes: [{label: "One physical Keep Card",emphasis: false}, {label: "Personalized engraving",emphasis: true}, {label: "Unlimited film length",emphasis: true}, {label: "Unlimited contributors",emphasis: true}, {label: "Guided creation tools",emphasis: false}, {label: "Private browser viewing",emphasis: false}, {label: "No app or account required",emphasis: false}, {label: "Made to revisit",emphasis: false}, {label: "Premium gift packaging",emphasis: true}, {label: "BONUS: The Keep Creation Kit",emphasis: true}],
    personalization: "Choose a recipient, invite the people you want to include, and approve the film and engraving before sending it to production.",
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
        <p className="text-xs font-semibold uppercase tracking-widest text-[#6d6256]">{slug === "signature" ? "Recommended" : "Your selected package"}</p>
        <h1 id="selected-package" className="mt-2 font-display text-4xl">{plan.name}</h1>
        <p className="mt-3 text-2xl font-semibold">${plan.price}</p>
        <h2 className="mt-7 text-lg font-semibold">What’s included</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-[#51483e]">
          {plan.includes.map(({ label, emphasis }) => <li key={label}>{emphasis ? <strong>{label}</strong> : label}</li>)}
        </ul>
        <p className="mt-3 text-xs leading-5 text-[#51483e]">Recipients can watch in their browser without an app or account.</p>
        {slug !== "personal" && <section className="mt-7 rounded-xl border border-[#ded5c9] bg-[#f7f4ef] p-4" aria-labelledby="creation-kit">
          <h2 id="creation-kit" className="text-lg font-semibold">The Keep Creation Kit</h2>
          <p className="mt-1 text-sm">Included free:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-[#51483e]">
            {creationKit.map(item => <li key={item}>{item}</li>)}
          </ul>
        </section>}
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
