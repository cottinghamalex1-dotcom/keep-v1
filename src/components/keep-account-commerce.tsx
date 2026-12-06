import { useEffect, useState } from "react";
import { LoaderCircle, Package } from "lucide-react";
import { activeKeepSession } from "@/lib/keep-cloud";
import { listOwnPurchases, type Purchase } from "@/lib/keep-commerce-client";
import "./keep-account.css";

export function KeepAccountCommerce({ accountId }: { accountId: string }) {
  const [orders, setOrders] = useState<Purchase[] | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setOrders(null); setError("");
    void (async () => {
      try {
        const session = await activeKeepSession();
        if (!session || session.user.id !== accountId) return;
        const purchases = await listOwnPurchases(session);
        if (!active) return;
        setOrders(purchases);
      } catch { if (active) setError("Please sign in again to see your orders."); }
    })();
    return () => { active = false; };
  }, [accountId, refresh]);
  return <section className="keep-account-panel" aria-labelledby="keep-account-orders">
    <div className="keep-account-panel-header">
      <span className="keep-account-icon"><Package className="size-5" aria-hidden="true" /></span>
      <div><p className="keep-account-eyebrow">Physical Keeps</p><h2 id="keep-account-orders" className="keep-account-title">Your orders</h2></div>
    </div>
    {error ? <div role="alert" className="keep-account-order-empty"><p className="keep-account-feedback--error text-sm">{error}</p><button className="mt-2 min-h-11 text-sm font-semibold underline underline-offset-4" type="button" onClick={() => setRefresh(n => n + 1)}>Retry</button></div> :
      orders === null ? <p role="status" className="keep-account-order-loading"><LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Checking your orders…</p> :
      orders.length === 0 ? <div className="keep-account-order-empty"><strong>No orders yet</strong><p className="keep-account-copy">Your verified Keep purchases will appear here. Purchase a Keep to begin creating.</p></div> :
      <div className="keep-account-order-list">{orders.map(order => <article key={order.id} className="keep-account-order">
        <h3>{order.package_tier ? "Keep " + order.package_tier.charAt(0).toUpperCase() + order.package_tier.slice(1) : "Keep order"}</h3>
        <span className="keep-account-order-status">{order.status.replaceAll("_", " ")}</span>
        <time dateTime={order.created_at}>{new Date(order.created_at).toLocaleDateString()}</time>
        {order.status==="paid" && !order.keep_id && order.stripe_checkout_session_id && <a className="keep-premium-action block px-4 py-3 text-center text-sm" href={"/?create=1&session_id="+encodeURIComponent(order.stripe_checkout_session_id)}>Start your purchased Keep</a>}
        {order.status==="reserved" && order.keep_id && <a className="block py-2 text-sm underline" href={"/?resume=1&local="+encodeURIComponent(order.keep_id)}>Resume your Keep</a>}
        {["approved","in_production","shipped"].includes(order.status) && order.keep_id && <a className="block py-2 text-sm underline" href={"/checkout?keep="+encodeURIComponent(order.keep_id)}>View your finished Keep</a>}
        {order.stripe_total_cents != null && <p className="keep-account-order-total">${(order.stripe_total_cents / 100).toFixed(2)}</p>}
      </article>)}</div>}
  </section>;
}
