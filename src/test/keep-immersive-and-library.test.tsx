import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeReadingFrames, frameAtTime } from "@/lib/keep-immersive-reading";
import { KeepLibraryCard } from "@/components/keep-library-card";
import { KeepMyKeepsCollection } from "@/components/keep-my-keeps-collection";
import { KeepDraftActions } from "@/components/keep-library-actions";
import { KeepReadingMusic } from "@/components/keep-reading-music";
import * as giftActivity from "@/lib/keep-gift-activity";

afterEach(()=>{cleanup();vi.restoreAllMocks();});

describe("hands-free reading frames",()=>{
  it("turns time-stamped captions into short groups rather than a scrollable transcript",()=>{
    const cues=Array.from({length:18},(_,i)=>({text:"One lovely little memory",start:i*2,end:i*2+1.8}));
    const frames=makeReadingFrames(cues,["Fallback paragraph."],40);
    expect(frames.length).toBeGreaterThan(2);
    expect(frames.every(f=>f.text.split(/\s+/).length<=16)).toBe(true);
    expect(frameAtTime(frames,0)).toBe(0);
    expect(frameAtTime(frames,15)).toBeGreaterThan(0);
    expect(frameAtTime([{start:2,end:4,text:"First words"}],0)).toBe(-1);
    expect(frameAtTime([{start:2,end:4,text:"First words"}],2.05)).toBe(0);
    expect(frameAtTime([{start:2,end:4,text:"First words"}],5)).toBe(-1);
    expect(frames.at(-1)?.text).toContain("memory");
  });
  it("offers a timed estimated fallback for older Keeps with missing caption data",()=>{
    const frames=makeReadingFrames([],["We loved the ordinary moments we shared.","You are always worth celebrating."],45);
    expect(frames.length).toBeGreaterThan(0);
    expect(frames[0]?.start).toBe(0);
    expect(frames.at(-1)?.end).toBeCloseTo(45,2);
  });
});
describe("My Keeps illustrated cards",()=>{
  const keep={id:"keep-1",recipient_name:"Andi",occasion:"Birthday",status:"ready",recipient_token:"example",published_at:"2026-11-12T00:00:00Z",created_at:"2026-11-10T00:00:00Z"};
  it("shows cover and date, then one primary action with combined notification and gift controls",async()=>{
    vi.spyOn(giftActivity,"loadKeepNotificationSettings").mockResolvedValue({readyEmails:[],readyState:"pending",firstOpen:false,firstOpenState:"pending",firstExperiencedAt:null,emailConfigured:true});
    const onCopy=vi.fn(),onDelete=vi.fn();
    const activity={firstExperiencedAt:null,shipments:[]};
    const props={keep,thumbnail:"/moment.jpg",activity,copied:false,deleting:false,onToggle:()=>{},onCopy,onDelete};
    const {rerender}=render(<KeepLibraryCard {...props} expanded={false}/>);
    expect(screen.getByAltText("Cover photo for Andi")).toBeTruthy();
    expect(screen.getByText("Birthday")).toBeTruthy();
    expect(screen.queryByText("Preview Keep")).toBeNull();
    rerender(<KeepLibraryCard {...props} expanded/>);
    const view=screen.getByRole("link",{name:"Preview Keep"});
    expect(view).toHaveAttribute("href","/recipient?owner=keep-1");
    expect(view).toHaveClass("keep-home-create-cta","keep-library-view-button");
    expect(view.querySelector(".keep-library-view-button__content")?.textContent?.trim()).toBe("Preview Keep");
    expect(view.querySelector(".keep-library-view-button__play svg")).toBeInTheDocument();
    for(const control of [screen.getByRole("link",{name:"Edit"}),screen.getByRole("button",{name:"Share Keep"}),screen.getByRole("button",{name:"More"})]){
      expect(control).toHaveClass("keep-library-secondary-action");
    }
    expect(screen.getByRole("link",{name:"Edit"})).toHaveAttribute("href","/?edit=keep-1");
    expect(screen.getByText("Not yet viewed")).toBeInTheDocument();
    expect(screen.queryByText("Your gift journey")).toBeNull();
    expect(screen.queryByText("No card shipment yet.")).toBeNull();
    expect(screen.queryByText("Delete this Keep")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Share Keep"}));
    expect(onCopy).toHaveBeenCalledOnce();
    rerender(<KeepLibraryCard {...props} expanded copied/>);
    expect(screen.getByRole("button",{name:"Copied!"})).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"More"}));
    expect(screen.getByRole("button",{name:"More"})).toHaveAttribute("aria-expanded","true");
    const film=screen.getByRole("button",{name:"Details"});
    const notifications=screen.getByRole("button",{name:"Notifications"});
    expect(screen.queryByText("Gift activity")).toBeNull();
    const remove=screen.getByRole("button",{name:"Delete this Keep"});
    for(const option of [film,notifications,remove]){
      expect(option).toHaveClass("keep-library-more-option");
      expect(option.querySelector(".keep-library-more-icon svg")).toBeInTheDocument();
      expect(option.querySelector(".keep-library-more-label")).toBeInTheDocument();
    }
    expect(remove).toHaveClass("keep-library-more-option--danger");
    expect(notifications).toHaveAttribute("aria-expanded","false");
    expect(screen.queryByLabelText("Gift journey")).toBeNull();
    fireEvent.click(notifications);
    expect(notifications).toHaveAttribute("aria-expanded","true");
    expect(await screen.findByRole("checkbox",{name:/Tell me when my Keep is first experienced/})).not.toBeChecked();
    expect(screen.queryByRole("textbox",{name:/Let everyone know/})).toBeNull();
    expect(screen.getByText("Not yet recorded")).toBeInTheDocument();
    fireEvent.click(notifications);
    expect(screen.queryByLabelText("Gift journey")).toBeNull();
    fireEvent.click(remove);
    expect(onDelete).toHaveBeenCalledOnce();
    rerender(<KeepLibraryCard {...props} expanded={false}/>);
    rerender(<KeepLibraryCard {...props} expanded/>);
    expect(screen.queryByText("Delete this Keep")).toBeNull();
  });
  it.each(["together", "remote"])("retains ready notifications for %s Keeps in the merged panel",async(mode)=>{
    vi.spyOn(giftActivity,"loadKeepNotificationSettings").mockResolvedValue({readyEmails:["helper@example.com"],readyState:"pending",firstOpen:true,firstOpenState:"pending",firstExperiencedAt:null,emailConfigured:true});
    render(<KeepLibraryCard keep={{...keep,published_project:{voiceMode:"together"},recording_location:mode==="remote"?"remote":"in_person"}} expanded copied={false} deleting={false} onToggle={()=>{}} onCopy={()=>{}} onDelete={()=>{}}/>);
    fireEvent.click(screen.getByRole("button",{name:"More"}));
    fireEvent.click(screen.getByRole("button",{name:"Notifications"}));
    expect(await screen.findByRole("textbox",{name:/Let everyone know/})).toHaveValue("helper@example.com");
    expect(screen.getByRole("checkbox",{name:/Tell me when my Keep is first experienced/})).toBeChecked();
  });
  it.each(["home", "my-keeps"])("puts Continue editing first on %s for collaborative drafts", (page)=>{
    const draft={...keep,status:"draft",published_at:null,recipient_token:"",collaborative:true,recording_location:"remote"};
    const callbacks={onToggle:vi.fn(),onCopy:vi.fn(),onDelete:vi.fn()};
    if(page==="home"){
      render(<KeepLibraryCard keep={draft} expanded copied={false} deleting={false} {...callbacks}/>);
    } else {
      render(<KeepMyKeepsCollection keeps={[draft]} thumbnails={{}} expandedId={draft.id} copiedId={null} deletingId={null} {...callbacks}/>);
    }
    const edit=screen.getByRole("link",{name:"Continue editing"});
    expect(screen.queryByRole("button",{name:"Contributor status"})).toBeNull();
    const notifications=screen.getByRole("button",{name:/Notifications/});
    const more=screen.getByRole("button",{name:"More"});
    const stack=edit.closest(".keep-draft-actions")!;
    expect(stack.firstElementChild).toBe(edit);
    for(const [first,next] of [[edit,notifications],[notifications,more]]){
      expect(first.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(edit).toHaveAttribute("href","/?edit=keep-1");
    fireEvent.click(more);
    const collaboration=screen.getByRole("button",{name:"Contributor status"});
    expect(collaboration).toHaveClass("keep-library-more-option");
    expect(collaboration.querySelector(".keep-library-more-icon svg")).toBeInTheDocument();
    expect(collaboration.querySelector(".keep-library-more-label")).toHaveTextContent("Contributor status");
    expect(collaboration.querySelector(".keep-library-more-arrow")).toBeInTheDocument();
    expect(collaboration.closest(".keep-draft-actions__drawer")?.id).toBe(more.getAttribute("aria-controls"));
    fireEvent.click(more);
    expect(screen.queryByRole("button",{name:"Contributor status"})).toBeNull();
  });
  it.each(["home", "my-keeps"])("prioritizes Preview Keep and discloses collaboration under More on %s", (page)=>{
    const collaborative={...keep,collaborative:true,recording_location:"remote"};
    const callbacks={onToggle:vi.fn(),onCopy:vi.fn(),onDelete:vi.fn()};
    if(page==="home"){
      render(<KeepLibraryCard keep={collaborative} expanded copied={false} deleting={false} {...callbacks}/>);
    } else {
      render(<KeepMyKeepsCollection keeps={[collaborative]} thumbnails={{}} expandedId={collaborative.id} copiedId={null} deletingId={null} {...callbacks}/>);
    }
    const view=screen.getByRole("link",{name:"Preview Keep"});
    const more=screen.getByRole("button",{name:"More"});
    expect(view).toHaveAttribute("href","/recipient?owner=keep-1");
    expect(screen.queryByRole("button",{name:"Contributor status"})).toBeNull();
    for(const action of [screen.getByRole("link",{name:"Edit"}),screen.getByRole("button",{name:"Share Keep"}),more]){
      expect(view.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    fireEvent.click(more);
    const collaboration=screen.getByRole("button",{name:"Contributor status"});
    expect(collaboration).toHaveClass("keep-library-more-option");
    expect(collaboration.querySelector(".keep-library-more-icon svg")).toBeInTheDocument();
    expect(collaboration.querySelector(".keep-library-more-label")).toHaveTextContent("Contributor status");
    expect(collaboration.querySelector(".keep-library-more-arrow")).toBeInTheDocument();
    expect(collaboration.closest(".keep-library-more-panel")?.id).toBe(more.getAttribute("aria-controls"));
    fireEvent.click(more);
    expect(screen.queryByRole("button",{name:"Contributor status"})).toBeNull();
  });
  it("does not show collaboration for a solo Keep even under More",()=>{
    render(<KeepLibraryCard keep={keep} expanded copied={false} deleting={false} onToggle={()=>{}} onCopy={()=>{}} onDelete={()=>{}}/>);
    fireEvent.click(screen.getByRole("button",{name:"More"}));
    expect(screen.queryByRole("button",{name:"Contributor status"})).toBeNull();
  });
  it("shows only editing and safe management options for drafts or records without a viewing token",()=>{
    const onDelete=vi.fn();
    render(<KeepLibraryCard keep={{...keep,published_at:null,recipient_token:""}} expanded copied={false} deleting={false} onToggle={()=>{}} onCopy={()=>{}} onDelete={onDelete}/>);
    const edit=screen.getByRole("link",{name:"Continue editing"});
    expect(edit).toHaveAttribute("href","/?edit=keep-1");
    expect(edit).toHaveClass("keep-home-create-cta","keep-library-view-button","keep-library-edit-button");
    expect(edit.querySelector(".keep-library-edit-button__icon svg")).toBeInTheDocument();
    expect(edit.querySelector(".keep-library-view-button__content")?.textContent?.trim()).toBe("Continue editing");
    expect(screen.queryByRole("link",{name:"Preview Keep"})).toBeNull();
    expect(screen.queryByRole("button",{name:"Share Keep"})).toBeNull();
    const more=screen.getByRole("button",{name:"More"});
    expect(more).toHaveClass("keep-draft-actions__more");
    expect(more).toHaveAttribute("aria-expanded","false");
    expect(screen.queryByRole("button",{name:"Delete this Keep"})).toBeNull();
    fireEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded","true");
    const remove=screen.getByRole("button",{name:"Delete this Keep"});
    expect(remove).toHaveClass("keep-draft-actions__delete");
    expect(remove.querySelector(".keep-draft-actions__delete-icon svg")).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Details"})).toBeNull();
    fireEvent.click(remove);
    expect(onDelete).toHaveBeenCalledOnce();
    fireEvent.click(more);
    expect(screen.queryByRole("button",{name:"Delete this Keep"})).toBeNull();
  });
  it("reuses the same premium actions for a standalone cloud draft without changing its direct delete control",()=>{
    const onDelete=vi.fn();
    const props={editHref:"/?resume=1&local=standalone",onDelete,discloseDelete:false};
    const {rerender}=render(<KeepDraftActions {...props} deleting={false}/>);
    expect(screen.getByRole("link",{name:"Continue editing"})).toHaveAttribute("href",props.editHref);
    expect(screen.queryByRole("button",{name:"More"})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Delete draft"}));
    expect(onDelete).toHaveBeenCalledOnce();
    rerender(<KeepDraftActions {...props} deleting/>);
    expect(screen.getByRole("button",{name:"Deleting…"})).toBeDisabled();
  });
});
describe("optional Read soundtrack",()=>{
  it("does not play automatically, uses the selected instrumental track and exposes volume",()=>{
    const {container}=render(<KeepReadingMusic musicMood="Intentional"/>);
    // No streaming music decoder or autoplay: preparation begins on Play.
    expect(container.querySelector("audio")).toBeNull();
    expect(screen.queryByRole("button",{name:"Play background music"})).toBeNull();
    expect(screen.queryByText("Intentional")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Music"}));
    expect(screen.getByRole("button",{name:"Play background music"})).toBeTruthy();
    fireEvent.change(screen.getByRole("slider",{name:"Background music volume"}),{target:{value:"65"}});
    expect(screen.getByText("65%")).toBeTruthy();
  });
});
