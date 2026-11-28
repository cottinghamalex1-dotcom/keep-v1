import { useEffect, useState } from "react";
import { LockKeyhole, Package, CircleHelp } from "lucide-react";
import { activeKeepSession } from "@/lib/keep-cloud";
import { isKeepAdmin, listOwnPurchases, type Purchase } from "@/lib/keep-commerce-client";

export function KeepAccountCommerce({ accountId }: { accountId: string }) {
  const [admin, setAdmin] = useState(false);
  const [orders, setOrders] = useState<Purchase[] | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setAdmin(false);setOrders(null);setError("");
    void (async () => {
      try {
        const session = await activeKeepSession();
        if (!session || session.user.id !== accountId) return;
        const [gate, purchases] = await Promise.allSettled([isKeepAdmin(session), listOwnPurchases(session)]);
        if (!active) return;
        setAdmin(gate.status === "fulfilled" && gate.value === true);
        if (purchases.status === "fulfilled") setOrders(purchases.value);
        else setError("We couldn't load your orders. Try again.");
      } catch { if (active) setError("Please sign in again to see your orders."); }
    })();
    return () => {active = false;};
  }, [accountId,refresh]);
  return <section className="mb-8 space-y-3">
    {admin && <a href="/admin" className="keep-premium-action flex min-h-14 items-center justify-center gap-2 px-4 text-sm"><LockKeyhole className="size-4"/>Open private admin dashboard</a>}
    <div className="keep-editorial-surface p-5">
      <h2 className="flex items-center gap-2 font-display text-[25px]"><Package className="size-5 text-[#8A7560]"/>Your orders</h2>
      {error ? <p role="alert" className="mt-3 text-sm text-[#8B473B]">{error} <button className="underline" type="button" onClick={()=>setRefresh(n=>n+1)}>Retry</button></p> :
        orders === null ? <p className="mt-3 text-sm text-muted-foreground">Checking your orders…</p> :
        orders.length === 0 ? <p className="mt-3 text-sm leading-6 text-muted-foreground">Your verified Keep purchases will appear here. You can continue creating during prelaunch.</p> :
        <div className="mt-3 space-y-3">{orders.map(order=><article key={order.id} className="rounded-xl border border-[#DED5CB] p-3"><p className="font-medium">{order.package_tier ? "Keep "+order.package_tier.charAt(0).toUpperCase()+order.package_tier.slice(1) : "Keep order"}</p><p className="mt-1 text-xs text-muted-foreground">{order.status.replaceAll("_"," ")} · {new Date(order.created_at).toLocaleDateString()}{order.stripe_total_cents!=null?" · $"+(order.stripe_total_cents/100).toFixed(2):""}</p></article>)}</div>}
    </div>
    <a href="/support" className="keep-editorial-surface flex min-h-12 items-center gap-2 p-4 text-sm"><CircleHelp className="size-5 text-[#8A7560]"/>Contact Keep support</a>
  </section>;
}
