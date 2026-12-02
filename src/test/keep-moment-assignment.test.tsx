import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepPhotosEditor } from "@/components/keep-photos-editor";
import { assignStoryMoments } from "@/lib/keep-story-layout";
import { loadDraft, newProject, saveDraft, type MediaItem } from "@/lib/keep-project";

const contributors = [{id:"a",name:"Alex"},{id:"b",name:"Mark"},{id:"c",name:"Diane"}];
const active: MediaItem = {id:"active",kind:"image",source:"upload",url:"blob:active",contributorId:"a",persisted:true};
const extra: MediaItem = {id:"extra",kind:"image",source:"upload",url:"blob:extra",contributorId:"a",excludedFromAutoFilm:true,persisted:true};
const neutral: MediaItem = {id:"text",kind:"image",source:"text",url:"data:image/svg+xml,",};
const selfie: MediaItem = {id:"selfie",kind:"video",source:"upload",url:"blob:selfie",isSelfie:true};
afterEach(()=>{cleanup();localStorage.clear();});

describe("assign photo library moments to contributors",()=>{
  it("allows selecting multiple photos including an excluded upload even when the film shows a neutral scene",()=>{
    const assign=vi.fn();
    render(<KeepPhotosEditor moments={[neutral,active]} allMoments={[active,extra,selfie,neutral]} selectedIndex={0}
      contributors={contributors} onAssignContributor={assign} onClose={vi.fn()} onSelect={vi.fn()} onAdd={vi.fn()}
      onReplace={vi.fn()} onMove={vi.fn()} onTransition={vi.fn()} onPreviewTransition={vi.fn()} onRemove={vi.fn()} />);
    fireEvent.click(screen.getByRole("button",{name:"Assign photos & videos"}));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.getByText("Photo 2 · Not in film")).toBeInTheDocument();
    const apply=screen.getByRole("button",{name:"Assign & align to voices"});
    expect(apply).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox",{name:"Select photo 1"}));
    fireEvent.click(screen.getByRole("checkbox",{name:"Select photo 2"}));
    fireEvent.change(screen.getByRole("combobox",{name:"Assign selected moments to"}),{target:{value:"b"}});
    expect(apply).toBeEnabled();
    fireEvent.click(apply);
    expect(assign).toHaveBeenCalledWith(["active","extra"],"b");
  });
  it("persists new attribution for both film and excluded originals in the existing draft format",()=>{
    const p={...newProject(),active:true,voiceMode:"together" as const,contributors,memories:[active],selfieBaseMedia:[active,extra]};
    const assigned=assignStoryMoments(p,["active","extra"],"b");
    expect(saveDraft(assigned)).toBe(true);
    const restored=loadDraft();
    expect(restored?.memories[0]?.contributorId).toBe("b");
    expect(restored?.selfieBaseMedia?.map(item=>[item.id,item.contributorId,item.excludedFromAutoFilm])).toEqual([["active","b",undefined],["extra","b",true]]);
  });
});
