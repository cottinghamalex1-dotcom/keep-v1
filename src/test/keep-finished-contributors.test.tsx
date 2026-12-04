import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepShareWithContributors } from "@/components/keep-share-with-contributors";
import { KeepPublishedExperience } from "@/components/keep-published-experience";
import { finishedContributorLink } from "@/lib/keep-remote";
import { newProject } from "@/lib/keep-project";
import type { PublishedProject } from "@/lib/keep-publish";

vi.mock("@/lib/keep-remote",()=>({finishedContributorLink:vi.fn()}));
const roster={voiceMode:"together",contributors:[{id:"owner",name:"Alex"},{id:"chad",name:"Chad"},{id:"kristen",name:"Kristen"}]};
const url="https://open.mykeepcard.com/recipient?view=v2.short-lived";
beforeEach(()=>{
  localStorage.clear();vi.clearAllMocks();
  vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();});

describe("finished contributor sharing",()=>{
  it("prompts after saving, lists guests only, and prepares a personalized text with a fresh expiring contributor link",async()=>{
    vi.mocked(finishedContributorLink).mockResolvedValue({url});
    render(<KeepShareWithContributors keepId="keep-id" recipient="Hannah" project={roster} prompt/>);
    expect(screen.getByRole("dialog",{name:"Let them know it's ready."})).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Text Alex"})).not.toBeInTheDocument();
    expect(finishedContributorLink).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Text Chad"}));
    expect(finishedContributorLink).toHaveBeenCalledWith("keep-id","chad");
    const text=await screen.findByRole("link",{name:"Open text message"});
    expect(decodeURIComponent(text.getAttribute("href")!)).toContain("Hi Chad! Our Keep for Hannah is finished!");
    expect(decodeURIComponent(text.getAttribute("href")!)).toContain(url);
    expect(decodeURIComponent(text.getAttribute("href")!)).not.toContain("invite=");
    expect(decodeURIComponent(text.getAttribute("href")!)).toContain("expires 10 minutes after creation");
    fireEvent.click(screen.getByRole("button",{name:"Back to contributors"}));
    expect(screen.getByRole("button",{name:"Text Kristen"})).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Maybe later"}));
    fireEvent.click(screen.getByRole("button",{name:"Share with contributors"}));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
  it("does not prompt for solo Keeps",()=>{
    render(<KeepShareWithContributors keepId="keep-id" recipient="Hannah" project={{voiceMode:"solo"}} prompt/>);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Share with contributors"})).not.toBeInTheDocument();
  });
  it("shows the dedicated guest menu with the four modes, card and details, without recipient thank-you or editor",()=>{
    const project={...newProject(),...roster,recipientName:"Hannah",occasion:"30th birthday",
      cardEngraving:["HANNAH","FROM ALEX, CHAD & KRISTEN","DECEMBER 2026"],
      openingMessage:"You are deeply loved.",engraveOpeningMessage:true,
      memories:[{id:"one",kind:"image",url:"/photo.jpg",source:"upload"}],voiceDuration:4,
      messageParagraphs:["Happy birthday!"]} as PublishedProject;
    render(<KeepPublishedExperience project={project} experienceKey="contributor" contributor={{name:"Chad",cardVariant:"signature"}}/>);
    expect(screen.getByRole("heading",{name:"A Keep for Hannah."})).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Watch our Keep"})).toBeInTheDocument();
    expect(screen.getByRole("button",{name:/Hear our Keep/})).toBeInTheDocument();
    expect(screen.getByRole("button",{name:/See our memories/})).toBeInTheDocument();
    expect(screen.getByRole("region",{name:"Preview Keep card"})).toBeInTheDocument();
    expect(within(screen.getByRole("region",{name:"Keep details"})).getByText("30th birthday")).toBeInTheDocument();
    expect(screen.queryByText(/Send a thank you/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Back to editor/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:/Read our Keep/}));
    expect(screen.getByText("Happy birthday!")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Back to experiences"}));
    expect(screen.getByRole("region",{name:"Keep details"})).toBeInTheDocument();
    expect(Object.keys(localStorage).filter(key=>key.startsWith("keep.recipient"))).toHaveLength(0);
  });
});
