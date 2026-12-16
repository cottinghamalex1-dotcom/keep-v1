import { keepProductionPath } from "@/lib/keep-checkout";
import { ownerViewingPath } from "@/lib/keep-publish";
import { useEffect, useState } from "react";
import { ArrowRight, LoaderCircle, Package } from "lucide-react";
import { activeKeepSession } from "@/lib/keep-cloud";
import { listOwnPurchases, type Purchase } from "@/lib/keep-commerce-client";
import "./keep-account.css";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const currencyFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function OrderCard({ order, ready }: { order: Purchase; ready:boolean }) {
  const tier = order.package_tier ? "Keep " + order.package_tier.charAt(0).toUpperCase() + order.package_tier.slice(1) : "Keep order";
  const status = order.status === "reserved" ? ready?"Ready for production":"Creation in progress" :
    order.status === "paid" ? "Ready to create" : order.status.replaceAll("_", " ");
  const date = new Date(order.created_at);
  const action = order.status === "paid" && !order.keep_id && order.stripe_checkout_session_id
    ? { label: "Start your purchased Keep", href: "/?create=1&session_id=" + encodeURIComponent(order.stripe_checkout_session_id) }
    : order.status === "reserved" && order.keep_id
      ? ready?{label:"Send to production",href:keepProductionPath(order.keep_id)}:{ label: "Resume your Keep", href: "/?resume=1&local=" + encodeURIComponent(order.keep_id) }
      : ["approved", "in_production", "shipped"].includes(order.status) && order.keep_id
        ? { label: "View your finished Keep", href: "/checkout?keep=" + encodeURIComponent(order.keep_id) }
        : null;
  return (
    <article className="rounded-[18px] border border-[#E2D9CF] bg-[#FFFDF9] p-4 shadow-[0_5px_18px_rgba(39,28,18,.035)] sm:p-5">
      <div className="flex items-start gap-3.5">
        <span aria-hidden="true" className="relative flex aspect-[1.586] w-[76px] shrink-0 items-center justify-center overflow-hidden rounded-[7px] border border-[#655646] bg-[linear-gradient(145deg,#312B25,#171613_72%,#302821)] shadow-[0_4px_12px_rgba(36,25,16,.16)]">
          <img className="w-[52%]" src="/brand/keep-wordmark-ivory.svg" alt="" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="break-words font-display text-[23px] font-normal leading-tight tracking-[-.025em] text-[#29241F]">{tier}</h3>
          <span className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#E5D8C8] bg-[#F3ECE2] px-2.5 py-1 text-[10px] font-semibold leading-4 text-[#705A44]">
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-[#9B8060]" />
            <span className="capitalize [overflow-wrap:anywhere]">{status}</span>
          </span>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[#E8DFD5] pt-3.5">
        <div className="min-w-0">
          <dt className="text-[11px] text-[#75685C]">Ordered on</dt>
          <dd className="mt-1 text-[13px] font-medium text-[#3B3027]"><time dateTime={order.created_at}>{Number.isNaN(date.getTime()) ? "Date unavailable" : dateFormat.format(date)}</time></dd>
        </div>
        {order.stripe_total_cents != null && <div className="min-w-0 text-right">
          <dt className="text-[11px] text-[#75685C]">Order total</dt>
          <dd className="mt-1 break-words text-[14px] font-semibold tabular-nums text-[#3B3027]">{currencyFormat.format(order.stripe_total_cents / 100)}</dd>
        </div>}
      </dl>
      {action && <a href={action.href} className="mt-4 flex min-h-12 items-center justify-between gap-3 rounded-[11px] bg-[#29241F] px-4 py-3 text-[13px] font-medium leading-5 text-[#FFF9F0] transition-colors hover:bg-[#483A2E] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A68B6D]">
        <span>{action.label}</span><ArrowRight className="size-4 shrink-0 text-[#D9C5AD]" aria-hidden="true" />
      </a>}
      {ready&&order.keep_id&&order.status==="reserved"&&<a className="mt-2 flex min-h-11 items-center justify-center rounded-xl border border-[#d8cfc3] text-sm" href={ownerViewingPath(order.keep_id)} target="_blank" rel="noopener noreferrer">Preview Keep</a>}
    </article>
  );
}

export function KeepAccountCommerce({ accountId, readyKeepIds=[] }: { accountId: string;readyKeepIds?:readonly string[] }) {
  const [orders, setOrders] = useState<Purchase[] | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setOrders(null); setError("");
    void (async () => {
      try {
        const session = await activeKeepSession();
        if (!session || session.user.id !== accountId) {
          if (active) setError("Please sign in again to see your orders.");
          return;
        }
        const purchases = await listOwnPurchases(session);
        if (!active) return;
        setOrders(purchases);
      } catch { if (active) setError("Please sign in again to see your orders."); }
    })();
    return () => { active = false; };
  }, [accountId, refresh]);
  return <section className="text-left" aria-labelledby="keep-account-orders">
    <div className="mb-4 flex items-center justify-between gap-3">
      <div>
        <p className="text-[10px] font-medium uppercase tracking-[.15em] text-[#806A52]">Physical Keeps</p>
        <h2 id="keep-account-orders" className="mt-1 font-display text-[29px] font-normal leading-tight tracking-[-.03em] text-[#29241F]">Your orders</h2>
      </div>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#E0D5C7] bg-[#F1E9DE] text-[#80684F]"><Package className="size-5" strokeWidth={1.5} aria-hidden="true" /></span>
    </div>
    {error ? <div role="alert" className="keep-account-order-empty"><p className="keep-account-feedback--error text-sm">{error}</p><button className="mt-2 min-h-11 text-sm font-semibold underline underline-offset-4" type="button" onClick={() => setRefresh(n => n + 1)}>Retry</button></div> :
      orders === null ? <p role="status" className="keep-account-order-loading"><LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Checking your orders…</p> :
      orders.length === 0 ? <div className="keep-account-order-empty"><strong>No orders yet</strong><p className="keep-account-copy">Your verified Keep purchases will appear here. Purchase a Keep to begin creating.</p></div> :
      <div className="grid gap-3">{orders.map(order => <OrderCard key={order.id} order={order} ready={!!order.keep_id&&readyKeepIds.includes(order.keep_id)} />)}</div>}
  </section>;
}
