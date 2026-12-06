import { parse, type Font, type Path } from "npm:opentype.js@1.3.4";
import { BASIC_CARD_LAYOUT, BASIC_CARD_TAGLINE, BASIC_CARD_TAGLINE_SIZE, engravingFields, engravingFooter, type CardEngravingLayout } from "./keep-card-engraving.ts";

// ISO ID-1 nominal dimensions. Confirm the actual supplier's blank and NFC
// keep-out region before engraving. All coordinates below are millimeters.
export const CARD_WIDTH_MM = 85.6;
export const CARD_HEIGHT_MM = 53.98;
export const ENGRAVING_LAYOUT_VERSION = "1";
export type EngravingDesign = {
  engraving: readonly string[];
  layout?: CardEngravingLayout;
  openingMessage: string;
  showOpeningMessage: boolean;
  variant: "basic" | "signature";
};
export type EngravingAssets = { regular: Font; italic: Font; logoPath: string };
export type Artwork = {
  svg: string;
  bounds: { x: number; y: number; width: number; height: number };
  warnings: string[];
};
const W = CARD_WIDTH_MM,
  H = CARD_HEIGHT_MM;
const round = (value: number) => Number(value.toFixed(4));
const format = (value: number) => String(Number(value.toFixed(6)));
const safeString = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length <= max;

/** Do not substitute names, truncate, or fall back to a draft/legacy note. */
export function savedEngravingDesign(
  value: unknown,
  variant: EngravingDesign["variant"],
): EngravingDesign {
  if (variant === "basic")
    return { engraving: [], openingMessage: "", showOpeningMessage: false, variant };
  if (!value || typeof value !== "object")
    throw new Error("No published card design is available yet.");
  const p = value as Record<string, unknown>;
  const fields = p["cardEngraving"];
  if (!Array.isArray(fields) || fields.length > 3 || !fields.every((v) => safeString(v, 100)))
    throw new Error(
      "The saved card fields are missing or invalid. Ask the creator to save their Keep again.",
    );
  const opening = p["openingMessage"] ?? "";
  const show = p["engraveOpeningMessage"] ?? false;
  if (!safeString(opening, 160) || typeof show !== "boolean")
    throw new Error("The saved opening line is invalid.");
  const rawLayout = p["cardEngravingLayout"];
  let layout: CardEngravingLayout | undefined;
  if (rawLayout != null) {
    const candidate = rawLayout as CardEngravingLayout;
    if (
      !safeString(candidate.title, 100) ||
      !Array.isArray(candidate.order) ||
      candidate.order.length !== 4 ||
      new Set(candidate.order).size !== 4 ||
      !candidate.order.every((f) => engravingFields.includes(f))
    )
      throw new Error(
        "The saved card layout is invalid. Ask the creator to save their Keep again.",
      );
    layout = { title: candidate.title, order: [...candidate.order] };
  }
  return {
    engraving: [...fields],
    ...(layout ? { layout } : {}),
    openingMessage: opening,
    showOpeningMessage: show,
    variant,
  };
}

export const TEST_CARD: EngravingDesign = {
  variant: "signature",
  engraving: ["YOU", "FROM KEEP", "2026"],
  layout: { title: "TEST CARD", order: ["title", "to", "from", "date"] },
  openingMessage: "Some things are worth keeping.",
  showOpeningMessage: true,
};

let assetsPromise: Promise<EngravingAssets> | undefined;
export function loadEngravingAssets(): Promise<EngravingAssets> {
  if (!assetsPromise) {
    const asset = async (path: string) => {
      const response = await fetch(path);
      if (!response.ok)
        throw new Error("Could not load Keep's engraving fonts or logo. Please retry.");
      return response;
    };
    assetsPromise = Promise.all([
      asset("/fonts/captions/KeepCaptionSerif400.ttf")
        .then((r) => r.arrayBuffer())
        .then(parse),
      asset("/fonts/captions/KeepCaptionSerif400Italic.ttf")
        .then((r) => r.arrayBuffer())
        .then(parse),
      asset("/brand/keep-wordmark-ivory.svg")
        .then((r) => r.text())
        .then(extractWordmarkPath),
    ])
      .then(([regular, italic, logoPath]) => ({ regular, italic, logoPath }))
      .catch((error) => {
        assetsPromise = undefined;
        throw error;
      });
  }
  return assetsPromise;
}
export function extractWordmarkPath(svg: string): string {
  const path = svg.match(/<path\b[^>]*\bd="([^"]+)"/)?.[1];
  if (!path || !/^[MmLlHhVvCcSsQqTtAaZz0-9.,+\-\seE]+$/.test(path))
    throw new Error("Keep wordmark artwork could not be verified.");
  return path;
}

const clean = (value: string) => value.trim().replace(/\s+/gu, " ").normalize("NFC");
function assertGlyphs(font: Font, text: string) {
  for (const char of text) {
    if (!font.charToGlyphIndex(char))
      throw new Error(
        `The approved font cannot engrave “${char}”. Please review this card with the creator; no characters were removed.`,
      );
  }
}
function textWidth(font: Font, text: string, size: number, tracking: number) {
  return font.getAdvanceWidth(text, size, { kerning: true, letterSpacing: tracking });
}
function wrap(font: Font, text: string, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const candidate = line ? `${line} ${word}` : word;
    if (textWidth(font, candidate, size, 0.01) <= width) {
      line = candidate;
      continue;
    }
    if (line) {
      lines.push(line);
      line = "";
    }
    // CSS preview allows breaking very long words. Do not discard any glyphs.
    for (const char of word) {
      if (line && textWidth(font, line + char, size, 0.01) > width) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** An engraver imports filled paths, never live text, preview colors or a card outline. */
export function buildEngravingSvg(design: EngravingDesign, assets: EngravingAssets): Artwork {
  const { regular, italic, logoPath } = assets;
  if (!/^[MmLlHhVvCcSsQqTtAaZz0-9.,+\-\seE]+$/.test(logoPath))
    throw new Error("Invalid Keep wordmark artwork.");
  const paths: string[] = [];
  let x1 = Infinity,
    y1 = Infinity,
    x2 = -Infinity,
    y2 = -Infinity;
  const warnings: string[] = [];
  const bounds = (left: number, top: number, right: number, bottom: number) => {
    if (
      ![left, top, right, bottom].every(Number.isFinite) ||
      left < 1 ||
      top < 1 ||
      right > W - 1 ||
      bottom > H - 1
    )
      throw new Error(
        "Artwork extends outside the card safety margin. Review the saved card before engraving.",
      );
    x1 = Math.min(x1, left);
    y1 = Math.min(y1, top);
    x2 = Math.max(x2, right);
    y2 = Math.max(y2, bottom);
  };
  const addText = (path: Path) => {
    if (!path.commands.length) return;
    const b = path.getBoundingBox();
    bounds(b.x1, b.y1, b.x2, b.y2);
    paths.push(`<path d="${path.toPathData(4)}"/>`);
  };
  const isBasic = design.variant === "basic";
  const marginX = W * 0.08,
    marginY = H * 0.08;
  const innerW = W - 2 * marginX,
    innerH = H - 2 * marginY;
  // Basic uses the measured artwork proportions from the approved card reference.
  // Signature retains the existing inset, logo proportions, grid and footer.
  const logoW = isBasic ? W * BASIC_CARD_LAYOUT.logoWidthPercent / 100 : innerW * 0.21;
  const logoH = (logoW * 98.5) / 231.25;
  const logoX = isBasic ? (W - logoW) / 2 : marginX;
  const logoY = isBasic ? H * BASIC_CARD_LAYOUT.logoCenterYPercent / 100 - logoH / 2 : marginY + innerW * 0.015;
  paths.push(
    `<path fill-rule="evenodd" transform="translate(${format(logoX)} ${format(logoY)}) scale(${format(logoW / 231.25)})" d="${logoPath}"/>`,
  );
  bounds(logoX, logoY, logoX + logoW, logoY + logoH);
  // Permanent tap cue: same geometry as KeepTapPhoneIcon. Use filled outlines
  // rather than strokes, so a fill-engrave operation includes the entire mark.
  const tapW = W * (isBasic ? BASIC_CARD_LAYOUT.tapCanvasWidthPercent / 100 : 0.048),
    tapX = isBasic ? (W - tapW) / 2 : W - marginX - tapW,
    tapY = isBasic ? H * BASIC_CARD_LAYOUT.tapCenterYPercent / 100 - tapW / 2 : marginY + innerH * 0.015;
  const tapScale = tapW / 32;
  const circle = (cx: number, cy: number, r: number) =>
    `M${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}Z`;
  const roundStroke = (p: number[]) => {
    const left: string[] = [],
      right: string[] = [];
    for (let i = 0; i <= 32; i++) {
      const t = i / 32,
        u = 1 - t;
      const x = u ** 3 * p[0]! + 3 * u * u * t * p[2]! + 3 * u * t * t * p[4]! + t ** 3 * p[6]!;
      const y = u ** 3 * p[1]! + 3 * u * u * t * p[3]! + 3 * u * t * t * p[5]! + t ** 3 * p[7]!;
      const dx =
        3 * u * u * (p[2]! - p[0]!) + 6 * u * t * (p[4]! - p[2]!) + 3 * t * t * (p[6]! - p[4]!);
      const dy =
        3 * u * u * (p[3]! - p[1]!) + 6 * u * t * (p[5]! - p[3]!) + 3 * t * t * (p[7]! - p[5]!);
      const len = Math.hypot(dx, dy),
        nx = -dy / len,
        ny = dx / len;
      left.push(`${format(x + nx)} ${format(y + ny)}`);
      right.push(`${format(x - nx)} ${format(y - ny)}`);
    }
    return `M${left.join("L")}A1 1 0 0 0 ${right.at(-1)}L${right.reverse().slice(1).join("L")}A1 1 0 0 0 ${left[0]}Z`;
  };
  const waves = [
    [8.9, 12.4, 11.5, 14.9, 11.5, 17.9, 8.9, 20.4],
    [11.9, 10.1, 15.6, 14, 15.9, 18.5, 12.2, 22.5],
    [15.1, 7.5, 19.8, 12.7, 20, 19.1, 15.7, 24.8],
    [18.2, 4.9, 24.4, 12.1, 24.6, 20.1, 19.2, 27.1],
  ];
  paths.push(
    `<g transform="translate(${format(tapX)} ${format(tapY)}) scale(${format(tapScale)})"><path fill-rule="evenodd" d="${circle(16, 16, 15.575)}${circle(16, 16, 14.425)}"/>${waves.map((w) => `<path d="${roundStroke(w)}"/>`).join("")}</g>`,
  );
  bounds(
    tapX + 0.425 * tapScale,
    tapY + 0.425 * tapScale,
    tapX + 31.575 * tapScale,
    tapY + 31.575 * tapScale,
  );

  if (isBasic) {
    // Fixed brand inscription only. Center the actual outlined glyph bounds
    // on the card and never use personal opening or footer data for Basic.
    assertGlyphs(italic, BASIC_CARD_TAGLINE);
    const nominalSize = W * BASIC_CARD_TAGLINE_SIZE / 100;
    const options = { kerning: true, letterSpacing: 0.01 };
    const nominalBounds = italic.getPath(BASIC_CARD_TAGLINE, 0, 0, nominalSize, options).getBoundingBox();
    // Match the visible glyph width in the reference (not a nominal font or text-box width).
    const targetWidth = W * BASIC_CARD_LAYOUT.taglineWidthPercent / 100;
    const size = nominalSize * targetWidth / (nominalBounds.x2 - nominalBounds.x1);
    const measured = italic.getPath(BASIC_CARD_TAGLINE, 0, 0, size, options).getBoundingBox();
    addText(italic.getPath(
      BASIC_CARD_TAGLINE,
      W / 2 - (measured.x1 + measured.x2) / 2,
      H * BASIC_CARD_LAYOUT.taglineCenterYPercent / 100 - (measured.y1 + measured.y2) / 2,
      size,
      options,
    ));
  } else {
    const footer = engravingFooter(design.engraving, design.layout);
    const fields = footer.lines;
    const left = clean(footer.leftDetails).toUpperCase(),
      right = clean(footer.rightDetails).toUpperCase();
    const dense = footer.denseDetails;
    const tracking = dense ? 0.08 : 0.13;
    const maxFooter = W * (dense ? 0.0205 : 0.0255);
    const available = innerW * (right ? 0.96 : 1) - 0.1;
    assertGlyphs(regular, left + right);
    const full =
      textWidth(regular, left, maxFooter, tracking) +
      textWidth(regular, right, maxFooter, tracking);
    const footerSize = Math.min(maxFooter, (maxFooter * available) / Math.max(full, 0.001));
    const footerHeight = fields.length ? footerSize * 1.2 : 0;
    if (fields.length) {
      const y =
        H -
        marginY -
        footerHeight / 2 +
        ((regular.ascender + regular.descender) / (2 * regular.unitsPerEm)) * footerSize;
      if (left)
        addText(
          regular.getPath(left, marginX, y, footerSize, { kerning: true, letterSpacing: tracking }),
        );
      if (right)
        addText(
          regular.getPath(
            right,
            W - marginX - textWidth(regular, right, footerSize, tracking),
            y,
            footerSize,
            { kerning: true, letterSpacing: tracking },
          ),
        );
      if (footerSize < 1.2)
        warnings.push(
          "The bottom inscription is very small. Verify that all letters remain legible on your actual card before production.",
        );
    }
    const opening = design.showOpeningMessage ? clean(design.openingMessage) : "";
    if (opening) {
      assertGlyphs(italic, opening);
      const areaTop = logoY + logoH + innerH * 0.04;
      const areaBottom = H - marginY - footerHeight - innerH * 0.04;
      const areaHeight = areaBottom - areaTop;
      const min = W * 0.03,
        max = W * 0.042;
      const preferTwo = wrap(italic, opening, min, innerW).length <= 2;
      const fits = (size: number) => {
        const lines = wrap(italic, opening, size, innerW);
        return lines.length * size * 1.28 <= areaHeight && (!preferTwo || lines.length <= 2);
      };
      let size = max;
      if (!fits(max)) {
        let lo = 0.4,
          hi = max;
        for (let i = 0; i < 15; i++) {
          const mid = (lo + hi) / 2;
          if (fits(mid)) lo = mid;
          else hi = mid;
        }
        size = lo;
      }
      if (!fits(size))
        throw new Error(
          "The complete opening line will not fit the card. Review the saved design.",
        );
      const lines = wrap(italic, opening, size, innerW),
        lineH = size * 1.28;
      const top = (areaTop + areaBottom - lines.length * lineH) / 2;
      const baseline =
        lineH / 2 + ((italic.ascender + italic.descender) / (2 * italic.unitsPerEm)) * size;
      lines.forEach((line, i) =>
        addText(
          italic.getPath(line, marginX, top + i * lineH + baseline, size, {
            kerning: true,
            letterSpacing: 0.01,
          }),
        ),
      );
      if (size < 1.2)
        warnings.push("The opening inscription is very small; verify legibility on a test card.");
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" fill="#000000">${paths.join("")}</svg>`;
  return {
    svg,
    bounds: { x: round(x1), y: round(y1), width: round(x2 - x1), height: round(y2 - y1) },
    warnings,
  };
}

export function engravingFileName(
  order: string,
  variant: EngravingDesign["variant"],
  revision = "sample",
) {
  return `keep-${order.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 60)}-${variant}-v${variant === "basic" ? "4" : ENGRAVING_LAYOUT_VERSION}-${revision.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32)}.svg`;
}
export function downloadEngravingSvg(artwork: Artwork, name: string) {
  const url = URL.createObjectURL(new Blob([artwork.svg], { type: "image/svg+xml;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
