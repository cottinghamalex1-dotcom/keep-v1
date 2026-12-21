import {createFileRoute} from "@tanstack/react-router";

const packages=[
 {name:"Personal Keep",description:"One contributor · one finished film up to one minute"},
 {name:"Signature Keep",description:"One or two contributors · one finished film up to three minutes"},
 {name:"Family Keep",description:"Unlimited contributors and film length"},
] as const;

export const Route=createFileRoute("/shop")({
  head:()=>({meta:[{title:"Keep — Package preview"},{name:"robots",content:"noindex, nofollow"}]}),
  component:KitQaPackages,
});

function KitQaPackages(){
  return <main className="mx-auto max-w-[620px] space-y-5 px-6 py-12">
    <a href="/app" className="keep-wordmark">Keep</a>
    <h1 className="keep-editorial-title text-[#302821]">Explore Keep packages.</h1>
    <p role="status" className="rounded-xl border p-4 text-sm">This separate test preview does not accept payments. Checkout is unavailable.</p>
    <ul className="grid gap-3">{packages.map(item=><li key={item.name} className="rounded-xl border p-4">
      <h2 className="font-display text-2xl">{item.name}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>
    </li>)}</ul>
    <a href="/app" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">Back to Keep</a>
  </main>;
}
