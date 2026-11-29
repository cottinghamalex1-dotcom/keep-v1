import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { CAPTION_CHOICES, captionLayout } from "../../supabase/functions/keep-render/composition";
import { CAPTION_FONT_HASHES } from "../../supabase/functions/keep-render/caption-font-hashes";
import { verifyCaptionFont } from "../../supabase/functions/keep-render/caption-font-preflight";
import { captionFontUrl } from "../../supabase/functions/keep-render/shotstack";

const faces = [...new Set(CAPTION_CHOICES.map(c => captionLayout(c.name).fontFace))];
const bytes = (face: string) => readFileSync(resolve("public/fonts/captions", face+".ttf"));
const css = readFileSync(resolve("src/caption-fonts.css"), "utf8");

describe("caption font files", () => {
  it.each(faces)("registers a non-variable, distinctly named %s asset in both engines", face => {
    const file = bytes(face);
    expect(createHash("sha256").update(file).digest("hex")).toBe(CAPTION_FONT_HASHES[face]);
    expect(css).toContain('font-family: "'+face+'"; src: url("/fonts/captions/'+face+'.ttf")');
    const tableCount=file.readUInt16BE(4);
    const tables=new Map(Array.from({length:tableCount},(_,i)=>{
      const at=12+i*16;return [file.toString("ascii",at,at+4),file.readUInt32BE(at+8)] as const;
    }));
    expect(tables.has("fvar")).toBe(false);
    const nameOffset=tables.get("name")!;
    const count=file.readUInt16BE(nameOffset+2),storage=nameOffset+file.readUInt16BE(nameOffset+4);
    const names=Array.from({length:count},(_,i)=>{
      const at=nameOffset+6+i*12;
      if(file.readUInt16BE(at)!==3 || file.readUInt16BE(at+6)!==1)return undefined;
      const start=storage+file.readUInt16BE(at+10),len=file.readUInt16BE(at+8);
      return Buffer.from(file.subarray(start,start+len)).swap16().toString("utf16le");
    }).filter(Boolean);
    expect(names).toContain(face);
  });
  it("verifies the public font bytes and rejects HTML fallback, incorrect or unavailable fonts", async () => {
    const face=captionLayout("Story").fontFace;
    const font=vi.fn(async()=>new Response(new Uint8Array(bytes(face))));
    expect(await verifyCaptionFont(face,font as typeof fetch)).toBe(true);
    expect(font).toHaveBeenCalledWith(captionFontUrl(face),expect.objectContaining({signal:expect.anything()}));
    expect(await verifyCaptionFont(face,async()=>new Response("<html>Not a font</html>"))).toBe(false);
    expect(await verifyCaptionFont(face,async()=>new Response(null,{status:404}))).toBe(false);
    expect(await verifyCaptionFont("unknown",font as typeof fetch)).toBe(false);
  });
});
