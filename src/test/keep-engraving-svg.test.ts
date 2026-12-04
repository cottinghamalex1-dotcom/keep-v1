import { readFileSync } from "node:fs";
import { parse } from "opentype.js";
import { describe, expect, it } from "vitest";
import {
  buildEngravingSvg,
  CARD_HEIGHT_MM,
  CARD_WIDTH_MM,
  extractWordmarkPath,
  savedEngravingDesign,
  TEST_CARD,
  engravingFileName,
} from "@/lib/keep-engraving-svg";
import { BASIC_CARD_LAYOUT, BASIC_CARD_TAGLINE, BASIC_CARD_TAGLINE_SIZE } from "@/lib/keep-card-engraving";
import { cardQuantities, sameOrderArtwork, type OrderArtwork } from "@/lib/keep-admin-engraving";
import type { Fulfillment, Purchase } from "@/lib/keep-commerce-client";

const readFont = (path: string) => {
  const data = readFileSync(path);
  return parse(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer,
  );
};
const assets = {
  regular: readFont("public/fonts/captions/KeepCaptionSerif400.ttf"),
  italic: readFont("public/fonts/captions/KeepCaptionSerif400Italic.ttf"),
  logoPath: extractWordmarkPath(readFileSync("public/brand/keep-wordmark-ivory.svg", "utf8")),
};
function xml(svg: string) {
  return new DOMParser().parseFromString(svg, "image/svg+xml");
}
describe("physical engraving SVG", () => {
  it("makes actual-size, black, vector-only artwork, without preview backgrounds or live text", () => {
    const { svg, bounds } = buildEngravingSvg(TEST_CARD, assets);
    const doc = xml(svg);
    const root = doc.documentElement;
    expect(doc.querySelector("parsererror")).toBeNull();
    expect(root.getAttribute("width")).toBe("85.6mm");
    expect(root.getAttribute("height")).toBe("53.98mm");
    expect(root.getAttribute("viewBox")).toBe("0 0 85.6 53.98");
    expect(root.getAttribute("fill")).toBe("#000000");
    expect(
      doc.querySelectorAll("text, image, rect, script, foreignObject, style, use"),
    ).toHaveLength(0);
    expect(doc.querySelectorAll("path").length).toBeGreaterThan(6);
    expect(bounds.x).toBeGreaterThan(1);
    expect(bounds.x + bounds.width).toBeLessThan(CARD_WIDTH_MM - 1);
    expect(bounds.y + bounds.height).toBeLessThan(CARD_HEIGHT_MM - 1);
    expect(svg).not.toContain(TEST_CARD.openingMessage);
    expect(svg).toBe(buildEngravingSvg(TEST_CARD, assets).svg);
  });
  it("never engraves a Basic customer's Signature preview, even on mixed legacy orders", () => {
    const basic = savedEngravingDesign(
      { cardEngraving: ["PERSONAL"], openingMessage: "PRIVATE", engraveOpeningMessage: true },
      "basic",
    );
    const a = buildEngravingSvg(basic, assets);
    expect(a.svg).toBe(buildEngravingSvg({ ...TEST_CARD, variant: "basic" }, assets).svg);
    const paths = xml(a.svg).querySelectorAll("path");
    expect(paths).toHaveLength(7);
    const nominalSize = CARD_WIDTH_MM * BASIC_CARD_TAGLINE_SIZE / 100;
    const options = { kerning: true, letterSpacing: 0.01 };
    const nominal = assets.italic.getPath(BASIC_CARD_TAGLINE, 0, 0, nominalSize, options).getBoundingBox();
    const size = nominalSize * (CARD_WIDTH_MM * BASIC_CARD_LAYOUT.taglineWidthPercent / 100) / (nominal.x2 - nominal.x1);
    const b = assets.italic.getPath(BASIC_CARD_TAGLINE, 0, 0, size, options).getBoundingBox();
    const expected = assets.italic.getPath(
      BASIC_CARD_TAGLINE,
      CARD_WIDTH_MM / 2 - (b.x1 + b.x2) / 2,
      CARD_HEIGHT_MM * BASIC_CARD_LAYOUT.taglineCenterYPercent / 100 - (b.y1 + b.y2) / 2,
      size, options,
    );
    const visible = expected.getBoundingBox();
    expect(visible.x2 - visible.x1).toBeCloseTo(48.1928, 3);
    expect((visible.x1 + visible.x2) / 2).toBeCloseTo(42.8, 3);
    expect((visible.y1 + visible.y2) / 2).toBeCloseTo(53.98 * 0.496, 3);
    expect(paths[6]?.getAttribute("d")).toBe(expected.toPathData(4));
    expect(a.svg).not.toContain("PRIVATE");
    expect(engravingFileName("ORDER", "basic")).toContain("-basic-v4-");
    const logoTransform = paths[0]?.getAttribute("transform") ?? "";
    const tapTransform = xml(a.svg).querySelector("g")?.getAttribute("transform") ?? "";
    const logoCoords = logoTransform.match(/translate\(([\d.]+) ([\d.]+)\)/);
    const tapCoords = tapTransform.match(/translate\(([\d.]+) ([\d.]+)\)/);
    const logoWidth = 14.552;
    const logoHeight = logoWidth * 98.5 / 231.25;
    const logoScale = Number(logoTransform.match(/scale\(([\d.]+)\)/)?.[1]);
    expect(logoScale * 231.25).toBeCloseTo(logoWidth, 3);
    expect(Number(logoCoords?.[1])).toBeCloseTo((CARD_WIDTH_MM - logoWidth) / 2, 4);
    expect(Number(logoCoords?.[2]) + logoHeight / 2).toBeCloseTo(CARD_HEIGHT_MM * 0.165, 4);
    expect(Number(tapCoords?.[1])).toBeCloseTo(CARD_WIDTH_MM * (1 - 0.048) / 2, 4);
    expect(Number(tapCoords?.[2]) + CARD_WIDTH_MM * 0.048 / 2).toBeCloseTo(CARD_HEIGHT_MM * 0.841, 4);
  });
  it("preserves the footer geometry exactly when the opening message is toggled", () => {
    const off = xml(buildEngravingSvg({ ...TEST_CARD, showOpeningMessage: false }, assets).svg);
    const on = xml(buildEngravingSvg(TEST_CARD, assets).svg);
    const without = [...off.querySelectorAll("path")].map((p) => p.getAttribute("d"));
    const withOpening = [...on.querySelectorAll("path")].map((p) => p.getAttribute("d"));
    expect(withOpening.slice(0, without.length)).toEqual(without);
    expect(withOpening.length).toBeGreaterThan(without.length);
  });
  it("uses authored ordering, honors omitted fields, and fits long text with warnings", () => {
    const p = savedEngravingDesign(
      {
        cardEngraving: ["Hannah", "", "2026"],
        cardEngravingLayout: { title: "Thank you", order: ["date", "title", "to", "from"] },
        openingMessage: "You are so loved.",
        engraveOpeningMessage: true,
      },
      "signature",
    );
    expect(buildEngravingSvg(p, assets).svg).not.toBe(
      buildEngravingSvg(
        { ...p, layout: { title: "Thank you", order: ["title", "date", "to", "from"] } },
        assets,
      ).svg,
    );
    const long = buildEngravingSvg(
      {
        ...TEST_CARD,
        engraving: ["W".repeat(100), "W".repeat(100), "W".repeat(100)],
        openingMessage: "A".repeat(160),
      },
      assets,
    );
    expect(long.bounds.x + long.bounds.width).toBeLessThan(CARD_WIDTH_MM - 1);
    expect(long.warnings.length).toBeGreaterThan(0);
  });
  it("blocks unsupported glyphs and malformed signatures rather than silently dropping text", () => {
    expect(() =>
      buildEngravingSvg({ ...TEST_CARD, openingMessage: "You are loved 🥰" }, assets),
    ).toThrow(/cannot engrave/);
    expect(() =>
      savedEngravingDesign({ openingMessage: "Not a finished card" }, "signature"),
    ).toThrow(/missing or invalid/);
    expect(() =>
      savedEngravingDesign(
        {
          cardEngraving: ["TO"],
          cardEngravingLayout: { title: "x", order: ["to", "to", "from", "date"] },
        },
        "signature",
      ),
    ).toThrow(/layout is invalid/);
    expect(engravingFileName("ORDER/1", "signature", "2026-11-30T12:01:00.123Z")).toBe(
      "keep-ORDER-1-signature-v1-2026-11-30T120100123Z.svg",
    );
  });
});
describe("verified fulfillment gate", () => {
  const purchase = {
    id: "p1",
    status: "reserved",
    paid_at: "2026-11-30",
    package_tier: "signature",
    keep_id: "k1",
  } as Purchase;
  const row = {
    purchase_id: "p1",
    package_tier: "signature",
    card_count: 3,
    included_card_engraved: true,
    extra_engraved_cards: 1,
    extra_logo_cards: 1,
  } as Fulfillment;
  it("respects actual paid quantities and blocks unpaid, refunded and inconsistent records", () => {
    expect(cardQuantities(purchase, row)).toEqual({ signature: 2, basic: 1 });
    expect(() => cardQuantities({ ...purchase, status: "refunded" }, row)).toThrow(/verified paid/);
    expect(() => cardQuantities({ ...purchase, paid_at: null }, row)).toThrow(/verified paid/);
    expect(() => cardQuantities({ ...purchase, package_tier: "basic" }, row)).toThrow(
      /package details/,
    );
    expect(() => cardQuantities(purchase, { ...row, card_count: 4 })).toThrow(/quantities/);
    expect(() =>
      cardQuantities(
        { ...purchase, package_tier: "basic" },
        { ...row, package_tier: "basic", included_card_engraved: false },
      ),
    ).toThrow(/unverified personalized/);
  });
  it("requires re-review when the published artwork revision or quantity changes", () => {
    const a: OrderArtwork = {
      orderReference: "1",
      revision: "2026-11-30",
      designs: [{ design: TEST_CARD, quantity: 1 }],
    };
    expect(sameOrderArtwork(a, structuredClone(a))).toBe(true);
    expect(sameOrderArtwork(a, { ...a, revision: "2026-12-01" })).toBe(false);
    expect(sameOrderArtwork(a, { ...a, designs: [{ design: TEST_CARD, quantity: 2 }] })).toBe(
      false,
    );
  });
});
