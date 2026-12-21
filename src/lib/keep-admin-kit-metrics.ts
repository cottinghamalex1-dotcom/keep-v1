export const kitSections = { memories: "Find the memories", ingredients: "Make the Keep feel like them", reveal: "Make the reveal yours", review: "Review before you finish" } as const;
export type KitSection = keyof typeof kitSections;
type Sections = Partial<Record<KitSection, number>>;
export type KitMetricFilter = { kind: "customer" | "keep" | "purchase"; id: string };
const filterKeys = { customer: "p_customer_id", keep: "p_keep_id", purchase: "p_purchase_id" } as const;
export const kitMetricPageSize = 50;
export const isKitMetricId = (id: string) => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
export function kitMetricParams(filter: KitMetricFilter | null, offset: number) {
  if (filter && !isKitMetricId(filter.id)) throw new Error("Enter a full order, customer, or Keep ID.");
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error("Invalid page.");
  return { p_limit: kitMetricPageSize, p_offset: offset, ...(filter ? { [filterKeys[filter.kind]]: filter.id.toLowerCase() } : {}) };
}
export function showKitMetricDuration(seconds: number | null | undefined) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return "—";
  const rounded = Math.round(seconds);
  if (rounded < 60) return `${rounded}s`;
  const minutes = Math.floor(rounded / 60);
  if (minutes < 60) return `${minutes}m${rounded % 60 ? ` ${rounded % 60}s` : ""}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h${minutes % 60 ? ` ${minutes % 60}m` : ""}`;
  return `${Math.floor(hours / 24)}d${hours % 24 ? ` ${hours % 24}h` : ""}`;
}
export type KitMetricOrder = {
  purchase_id: string; customer_id: string | null; keep_id: string | null; package_tier: string | null;
  paid_at: string | null; started_at: string | null; submitted_at: string | null;
  purchase_to_start_seconds: number | null; start_to_submission_seconds: number | null;
  kit_downloads: number; kit_section_opens: number; support_tickets: number; kit_sections?: Sections;
};
export type KitMetricsReport = {
  coverage_started_at: string | null; sections: Sections; limit: number; offset: number;
  totals: {
    paid_orders: number; instrumented_paid_orders: number; started_orders: number; submitted_orders: number; instrumented_submitted_orders: number; kit_downloads: number;
    instrumented_started_with_download: number; instrumented_started_without_download: number;
    instrumented_submitted_with_download: number; instrumented_submitted_without_download: number;
    customer_only_support_tickets?: number;
    orders_with_kit_downloads: number; kit_section_opens: number; support_tickets: number;
    avg_purchase_to_start_seconds: number | null; avg_start_to_submission_seconds: number | null;
  };
  orders: KitMetricOrder[];
};
