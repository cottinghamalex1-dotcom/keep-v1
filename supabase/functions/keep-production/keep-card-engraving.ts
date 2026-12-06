/** The fixed, non-personalized inscription on every Basic physical card. */
export const BASIC_CARD_TAGLINE = "Some things are worth keeping.";
// Measured on Alex's approved Basic card reference on December 4, 2026.
export const BASIC_CARD_LAYOUT = {
  logoWidthPercent: 17,
  logoCenterYPercent: 16.5,
  taglineWidthPercent: 56.3,
  taglineCenterYPercent: 49.6,
  tapCanvasWidthPercent: 4.8, // visible outer circle is 4.67% of card width
  tapCenterYPercent: 84.1,
} as const;
// Matching CSS font size; the physical export fits the exact outlined glyph width.
export const BASIC_CARD_TAGLINE_SIZE = 4.17; // percent of card width

/** Keep the original To/From/Date positions stable for existing films and links.
 * The optional layout adds a title and controls only the physical card order. */
export const engravingFields = ["title", "to", "from", "date"] as const;
export type EngravingField = typeof engravingFields[number];
export type CardEngravingLayout = { title: string; order: EngravingField[] };

export const engravingFieldDetails: Record<EngravingField, { label: string; placeholder: string }> = {
  title: { label: "Title", placeholder: "HAPPY BIRTHDAY" },
  to: { label: "To", placeholder: "HANNAH" },
  from: { label: "From", placeholder: "FROM ALEX" },
  date: { label: "Date", placeholder: "NOVEMBER 27, 2026" },
};

export function engravingLayout(layout?: CardEngravingLayout): CardEngravingLayout {
  const order = Array.isArray(layout?.order)
    ? [...new Set(layout.order.filter(field => engravingFields.includes(field)))]
    : [];
  return { title: typeof layout?.title === "string" ? layout.title : "", order: [...order, ...engravingFields.filter(field => !order.includes(field))] };
}

export function engravingValues(engraving: readonly string[], layout?: CardEngravingLayout): Record<EngravingField, string> {
  return { title: engravingLayout(layout).title, to: engraving[0] ?? "", from: engraving[1] ?? "", date: engraving[2] ?? "" };
}

export function orderedEngravingLines(engraving: readonly string[], layout?: CardEngravingLayout): string[] {
  const values = engravingValues(engraving, layout);
  return engravingLayout(layout).order.map(field => values[field].trim()).filter(Boolean);
}

/** One authored footer split shared by the customer mockup and physical artwork. */
export function engravingFooter(engraving: readonly string[], layout?: CardEngravingLayout) {
  const lines = orderedEngravingLines(engraving, layout);
  const split = Math.max(1, Math.floor(lines.length / 2));
  return {
    lines,
    leftDetails: lines.slice(0, split).join(" • "),
    rightDetails: lines.slice(split).join(" • "),
    denseDetails: lines.join(" ").length > 105,
  };
}
