import { FILM_WIDTH, FILM_HEIGHT, captionLayout, captionDisplayIntervals, type FilmCaptionCue, type CaptionPosition } from "./composition.ts";

/** Structural subset of the pinned OpenType parser. Only outlines are sent to
 * Shotstack; the provider never has to resolve a font name for captions. */
export interface CaptionOutlineFont {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  charToGlyphIndex(character: string): number;
  getAdvanceWidth(text: string, fontSize: number, options?: {kerning?:boolean;letterSpacing?:number}): number;
  getPath(text: string, x: number, y: number, fontSize: number, options?: {kerning?:boolean;letterSpacing?:number}): {toPathData(decimalPlaces?: number): string};
}

export function captionOutline(text: string, layout: ReturnType<typeof captionLayout>, font: CaptionOutlineFont) {
  const value = layout.textTransform === "uppercase" ? text.toUpperCase() : text;
  const options = {kerning:true, letterSpacing: layout.letterSpacing / layout.fontSize};
  const measure = (line:string) => font.getAdvanceWidth(line,layout.fontSize,options);
  // Preserve deliberate line breaks and wrap at the same authored width.
  // Split exceptionally long words by glyph rather than overrunning the frame.
  const limit = FILM_WIDTH * layout.width;
  const lines: string[] = [];
  for (const paragraph of value.split("\n")) {
    let line="";
    for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
      const next=line?line+" "+word:word;
      if (measure(next)<=limit) {line=next;continue;}
      if (line) {lines.push(line);line="";}
      for(const char of Array.from(word)) {
        if(line && measure(line+char)>limit) {lines.push(line);line="";}
        line+=char;
      }
    }
    lines.push(line);
  }
  // Never silently output a .notdef box or let the renderer choose a different
  // font. Fail preflight rather than submitting incomplete or corrupted text.
  for (const char of Array.from(value)) {
    if (!/\s/u.test(char) && font.charToGlyphIndex(char)===0)
      throw new Error("The selected caption font cannot display a character in this Keep. Review the captions before rendering.");
  }
  const size=layout.fontSize, lineHeight=size*layout.lineHeight;
  const asc=font.ascender/font.unitsPerEm*size, desc=-font.descender/font.unitsPerEm*size;
  const baseline=(lineHeight-asc-desc)/2+asc;
  const block=lines.length*lineHeight;
  const anchor=FILM_HEIGHT*layout.top;
  const top=layout.align==="bottom"?anchor-block:layout.align==="middle"?anchor-block/2:anchor;
  const path=lines.map((line,i)=>font.getPath(line,(FILM_WIDTH-measure(line))/2,top+baseline+i*lineHeight,size,options).toPathData(2)).join(" ");
  if(!path.trim())throw new Error("A caption could not be outlined.");
  // Crop only transparent margins, keeping the glyphs at native film
  // resolution. This substantially lowers raster memory and upload size.
  const y=Math.max(0,Math.floor(top-size*.15));
  const height=Math.min(FILM_HEIGHT-y,Math.ceil(block+size*.3));
  if (height<=0) throw new Error("A caption lies outside the film frame.");
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${FILM_WIDTH}" height="${height}" viewBox="0 ${y} ${FILM_WIDTH} ${height}"><path d="${path}" fill="#000000" stroke="#000000" stroke-width="3" stroke-linejoin="round" opacity=".7" transform="translate(0 2)"/><path d="${path}" fill="${layout.color}"/></svg>`;
  return {svg,width:FILM_WIDTH,height,y};
}
export function captionOutlineSvg(text: string, layout: ReturnType<typeof captionLayout>, font: CaptionOutlineFont): string {
  return captionOutline(text,layout,font).svg;
}

export type CaptionFrame = {height:number;y:number};
export type CaptionAsset = CaptionFrame & {url:string};
export function captionTexts(cues: FilmCaptionCue[], duration:number) {
  return [...new Set(captionDisplayIntervals(cues,duration).filter(c=>c.end-c.start>=.033).map(c=>c.text))];
}

export function buildCaptionOutlines(cues: FilmCaptionCue[], duration:number, style:string, position:CaptionPosition, lines:number, size:number|undefined, font:CaptionOutlineFont) {
  const layout=captionLayout(style,position,lines,size);
  return Object.fromEntries(captionTexts(cues,duration).map(text=>[text,captionOutline(text,layout,font)]));
}

/** Server-written object names carry exact artwork geometry so an interrupted
 * render can resume using the same files without relying on the browser. */
export function captionArtworkFolder(prefix:string,revision:string) {
  return prefix+"caption-artwork/"+revision;
}
export function captionArtworkPath(prefix:string,revision:string,index:number,frame:CaptionFrame) {
  return captionArtworkFolder(prefix,revision)+"/"+index+"-"+frame.height+"-"+frame.y+".png";
}
export function captionArtworkFrames(names:string[],count:number):CaptionFrame[]|undefined {
  const frames=new Map<number,CaptionFrame>();
  for(const name of names){
    const match=/^(\d+)-(\d+)-(\d+)\.png$/.exec(name);
    if(!match)continue;
    const [index,height,y]=match.slice(1).map(Number);
    if(!Number.isSafeInteger(index)||index<0||index>=count||height<=0||y<0||y+height>FILM_HEIGHT)continue;
    if(frames.has(index))return undefined;
    frames.set(index,{height,y});
  }
  if(frames.size!==count)return undefined;
  return Array.from({length:count},(_,i)=>frames.get(i)!);
}
