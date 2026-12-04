import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepStyleEditor } from "@/components/keep-style-editor";
import { KeepFinishingChoices } from "@/components/keep-finishing-choices";
import { VISUAL_STYLE_CHOICES, isRetiredVisualStyle, visualFilters } from "../../supabase/functions/keep-render/composition";
import { readFileSync } from "node:fs";
const css = readFileSync("src/styles.css", "utf8");

afterEach(cleanup);
const names = ["Natural", "Warm", "Black & White", "Vibrant", "Cool", "Saturated", "Dramatic", "Vintage"];
const retired = ["Film", "Modern", "Soft", "Dreamy"];
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");

describe("eight distinct visual looks", () => {
  it("offers exactly eight and preserves the old filters without offering them", () => {
    expect(VISUAL_STYLE_CHOICES.map(c=>c.name)).toEqual(names);
    expect(new Set(names.map(name=>JSON.stringify(visualFilters(name)))).size).toBe(8);
    expect(visualFilters("Natural")).toEqual([]);
    for (const name of [...names,...retired]) {
      expect(css).toMatch(new RegExp("\\.editor-image-"+slug(name)+"\\s*\\{\\s*filter:"));
      if (name!=="Natural") expect(visualFilters(name).length).toBeGreaterThan(0);
    }
    expect(retired.every(isRetiredVisualStyle)).toBe(true);
    expect(names.some(isRetiredVisualStyle)).toBe(false);
  });
  it("keeps the four featured looks stable and exposes the more distinct looks for selection", () => {
    const onLook=vi.fn(),onCompare=vi.fn();
    render(<KeepStyleEditor looks={VISUAL_STYLE_CHOICES} currentLook="Cool"
      moment={{kind:"image",url:"/memory.jpg"}} compareOriginal={false}
      onLook={onLook} onCompare={onCompare} onClose={vi.fn()} />);
    const featured=screen.getByLabelText("Film look options");
    expect(within(featured).getAllByRole("button").map(button=>button.textContent)).toEqual(names.slice(0,4));
    const more = screen.getByText("Explore 4 more looks");
    expect(more.closest("details")?.open).toBe(false);
    fireEvent.click(more);
    expect(more.closest("details")?.open).toBe(true);
    for(const name of names) {
      const button=screen.getByRole("button",{name});
      expect(button.querySelector("img")).toHaveClass("editor-image-"+slug(name));
      fireEvent.click(button);
      expect(onLook).toHaveBeenLastCalledWith(name);
      expect(onCompare).toHaveBeenLastCalledWith(false);
    }
    expect(screen.getByRole("button",{name:"Cool"})).toHaveAttribute("aria-pressed","true");
    for(const name of retired) expect(screen.queryByRole("button",{name})).toBeNull();
  });
  it("doesn't silently replace a previously saved style", () => {
    const onLook=vi.fn();
    render(<KeepStyleEditor looks={VISUAL_STYLE_CHOICES} currentLook="Dreamy"
      moment={{kind:"video",url:"/memory.mp4"}} compareOriginal={false}
      onLook={onLook} onCompare={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("Your saved Dreamy look stays applied until you select a new one.")).toBeTruthy();
    expect(onLook).not.toHaveBeenCalled();
    expect(screen.getByRole("button",{name:"Vibrant"}).querySelector("video")).toHaveClass("editor-image-vibrant");
  });
  it("uses the same eight choices in finishing touches", () => {
    const onStyle=vi.fn();
    render(<KeepFinishingChoices captionStyle="Reel" musicMood="" visualStyle="Natural" voiceTone="natural"
      tracks={[]} looks={VISUAL_STYLE_CHOICES} musicSampling="" voiceSampling={null} hasVoice={false}
      onCaption={vi.fn()} onMusic={vi.fn()} onSample={vi.fn()} onStyle={onStyle}
      onVoice={vi.fn()} onVoiceSample={vi.fn()} onCreate={vi.fn()} />);
    const section=within(screen.getByRole("region",{name:"Film style"}));
    fireEvent.click(section.getByRole("button",{name:"Explore more styles"}));
    for(const name of names) {
      fireEvent.click(section.getByRole("button",{name:new RegExp("^"+name+" ")}));
      expect(onStyle).toHaveBeenLastCalledWith(name);
    }
    for(const name of retired) expect(section.queryByRole("button",{name:new RegExp("^"+name+" ")})).toBeNull();
  });
});
