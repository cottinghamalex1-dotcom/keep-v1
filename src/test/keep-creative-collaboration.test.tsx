import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { KeepCreativeCollaboration } from "@/components/keep-creative-collaboration";
import { KeepCreativeInterview, emptyStory } from "@/components/keep-creative-interview";
import { newProject, type KeepProject } from "@/lib/keep-project";
import { publicationSettings } from "@/lib/keep-publish";
import { resumeKeepRecordingFlow } from "@/lib/keep-recording-flow";
import { fetchCollaborativeDraft, fetchCreativeQuestion } from "@/lib/keep-ai";

vi.mock("@/lib/keep-ai",()=>({fetchCreativeQuestion:vi.fn(),fetchCollaborativeDraft:vi.fn(),transcribeAudio:vi.fn()}));
afterEach(cleanup);
beforeEach(()=>vi.clearAllMocks());
const ctx={recipientName:"Grandma",relationship:"grandson",occasion:"Birthday",intent:"Make her feel loved",answers:[]};
describe("creative collaboration",()=>{
  it("keeps each person's own words separate and waits for both before weaving",async()=>{
    const initial={...newProject(),voiceMode:"together" as const,recipientName:"Grandma",relationship:"grandson",contributors:[{id:"alex",name:"Alex",relationship:"grandson"},{id:"mom",name:"Mom",relationship:"daughter"}]};
    const finished=vi.fn();
    vi.mocked(fetchCollaborativeDraft).mockResolvedValue({parts:[{contributorId:"mom",text:"Mom, thank you."},{contributorId:"alex",text:"Grandma, I love you."}],sourceFallback:false});
    function Harness(){const [p,update]=useState<KeepProject>(initial);return <KeepCreativeCollaboration project={p} onChange={patch=>update(old=>({...old,...patch}))} onComplete={finished} renderHeader={(onBack,help)=><header data-testid="creator-header"><button onClick={onBack}>Go back</button>{help}</header>}/>;}
    render(<Harness/>);
    expect(screen.getByRole("button",{name:/Bring our stories together/})).toBeDisabled();
    expect(screen.getAllByRole("button",{name:"Open navigation menu"})).toHaveLength(1);
    expect(screen.getByRole("button",{name:"Open navigation menu"}).closest("header")).toBe(screen.getByTestId("creator-header"));
    fireEvent.click(screen.getByRole("button",{name:"Open navigation menu"}));
    const help=screen.getByRole("button",{name:"Help creating this Keep"});
    expect(screen.getByRole("link",{name:"+ Create a new Keep"}).nextElementSibling).toBe(help);
    fireEvent.click(help);
    expect(screen.getByRole("dialog",{name:"Need a hand?"})).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Close help"}));
    fireEvent.click(screen.getAllByRole("button",{name:"Start"})[0]!);
    fireEvent.click(screen.getByRole("button",{name:"I approve"}));
    await screen.findByRole("button",{name:/I know what I want to say/});
    expect(screen.queryByText(/Back to everyone|Your own perspective/i)).not.toBeInTheDocument();
    expect(screen.getByText("Alex, let’s find your words.")).toBeInTheDocument();
    expect(screen.getAllByRole("button",{name:"Open navigation menu"})).toHaveLength(1);
    expect(screen.getByRole("button",{name:"Open navigation menu"}).closest("header")).toBe(screen.getByTestId("creator-header"));
    expect(screen.queryByRole("button",{name:"Need a hand?"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Go back"}));
    expect(screen.getByText("Every story matters.")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button",{name:"Start"})[0]!);
    fireEvent.click(screen.getByRole("button",{name:/I know what I want to say/}));
    fireEvent.change(screen.getByRole("textbox",{name:"Your own words"}),{target:{value:"Grandma baked with me."}});
    fireEvent.click(screen.getByRole("button",{name:/Submit my words/}));
    await screen.findByText("1 of 2 stories submitted");
    expect(screen.getByRole("button",{name:/Bring our stories together/})).toBeDisabled();
    fireEvent.click(screen.getByRole("button",{name:"Start"}));
    fireEvent.click(screen.getByRole("button",{name:"I approve"}));
    await screen.findByRole("button",{name:/I know what I want to say/});
    fireEvent.click(screen.getByRole("button",{name:/I know what I want to say/}));
    fireEvent.change(screen.getByRole("textbox",{name:"Your own words"}),{target:{value:"Mom taught me to be patient."}});
    fireEvent.click(screen.getByRole("button",{name:/Submit my words/}));
    await screen.findByText("2 of 2 stories submitted");
    fireEvent.click(screen.getByRole("button",{name:/Bring our stories together/}));
    await waitFor(()=>expect(finished).toHaveBeenCalledWith(expect.objectContaining({paragraphSpeakers:["mom","alex"]})));
    const [,people]=vi.mocked(fetchCollaborativeDraft).mock.calls[0]!;
    expect(people.map(p=>[p.id,p.story.relationship,p.story.written])).toEqual([["alex","grandson","Grandma baked with me."],["mom","daughter","Mom taught me to be patient."]]);
  });
  it("shows estimated progress and preserves three submissions if weaving fails",async()=>{
    const stories=[
      {id:"alex",name:"Alex",relationship:"Husband",story:{relationship:"Husband",answers:[],written:"Thank you",completed:true}},
      {id:"diane",name:"Diane",relationship:"Mom",story:{relationship:"Mom",answers:[],written:"Love you",completed:true}},
      {id:"mark",name:"Mark",relationship:"Dad",story:{relationship:"Dad",answers:[],written:"Proud of you",completed:true}},
    ];
    const original=stories.map(p=>p.story.written);
    const project={...newProject(),contributors:stories,recipientName:"Hannah"};
    const change=vi.fn(),complete=vi.fn();
    let fail!: (reason:Error)=>void;
    vi.mocked(fetchCollaborativeDraft).mockReturnValueOnce(new Promise((_,reject)=>{fail=reject;}));
    render(<KeepCreativeCollaboration project={project} onChange={change} onComplete={complete}/>);
    const button=screen.getByRole("button",{name:"Bring our stories together"});
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(screen.getByText("Bringing your stories together…")).toBeInTheDocument();
    await waitFor(()=>expect(screen.getByRole("progressbar",{name:"Bringing your stories together"})).toBeInTheDocument(),{timeout:4000});
    fireEvent.click(button);
    expect(fetchCollaborativeDraft).toHaveBeenCalledTimes(1);
    await act(async()=>fail(new Error("status 502")));
    expect(screen.getByRole("alert")).not.toHaveTextContent("status 502");
    expect(screen.getByRole("alert")).toHaveTextContent("Everyone’s submitted words are still safe");
    expect(screen.getByText("3 of 3 stories submitted")).toBeInTheDocument();
    expect(stories.map(p=>p.story.written)).toEqual(original);
    expect(complete).not.toHaveBeenCalled();
    expect(screen.getByRole("button",{name:"Bring our stories together"})).toBeEnabled();
  });

  it("blocks raw fallback and regenerates from saved contributions without resubmission",async()=>{
    const people=[
      {id:"alex",name:"Alex",relationship:"husband",story:{relationship:"husband",written:"My words",answers:[],completed:true}},
      {id:"diane",name:"Diane",relationship:"mom",story:{relationship:"mom",written:"Her words",answers:[],completed:true}},
    ];
    const complete=vi.fn();
    vi.mocked(fetchCollaborativeDraft).mockResolvedValue({sourceFallback:true,parts:[
      {contributorId:"alex",text:"My words"},{contributorId:"diane",text:"Her words"},
    ]});
    render(<KeepCreativeCollaboration project={{...newProject(),contributors:people}} onChange={()=>{}} onComplete={complete}/>);
    fireEvent.click(screen.getByRole("button",{name:"Bring our stories together"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("Everyone’s submitted words are safe");
    expect(complete).not.toHaveBeenCalled();
    expect(screen.getByText("2 of 2 stories submitted")).toBeInTheDocument();
    vi.mocked(fetchCollaborativeDraft).mockResolvedValueOnce({sourceFallback:false,parts:[
      {contributorId:"alex",text:"I love you deeply."},{contributorId:"diane",text:"I am so proud of you."},
    ]});
    fireEvent.click(screen.getByRole("button",{name:"Bring our stories together"}));
    await waitFor(()=>expect(complete).toHaveBeenCalledWith(expect.objectContaining({
      messageSource:"ai",messageParagraphs:["I love you deeply.","I am so proud of you."],paragraphSpeakers:["alex","diane"],remoteReviewFinished:false,
    })));
    expect(vi.mocked(fetchCollaborativeDraft).mock.calls[1]?.[1].map(p=>p.story.written)).toEqual(["My words","Her words"]);
  });

  it("uses the trailing icon slot for all primary actions on the remote collaboration screen",()=>{
    const project={...newProject(),voiceMode:"together" as const,voiceRecordingLocation:"remote" as const,recipientName:"Dad",contributors:[{id:"alex",name:"Alex",relationship:"son"},{id:"hannah",name:"Hannah",relationship:"daughter-in-law"}]};
    render(<KeepCreativeCollaboration project={project} onChange={()=>{}} onComplete={()=>{}}/>);
    for(const name of ["Start","Share memories here","Bring our stories together"]){
      const action=screen.getByRole("button",{name});
      const icon=action.querySelector(":scope > .keep-message-actions__arrow");
      expect(icon).toHaveAttribute("aria-hidden","true");
      expect(icon?.querySelector("svg")).toBeInTheDocument();
    }
    expect(screen.getByRole("button",{name:"Bring our stories together"})).toBeDisabled();
  });
  it("recommends a meaningful written contribution without requiring a minimum word count",async()=>{
    const save=vi.fn().mockResolvedValue(undefined);
    const done=vi.fn();
    render(<KeepCreativeInterview name="Alex" context={ctx} story={emptyStory("grandson")} onSave={save} onDone={done}/>);
    fireEvent.click(screen.getByRole("button",{name:"I approve"}));
    await screen.findByRole("button",{name:/I know what I want to say/});
    expect(screen.queryByText("105–125 words")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:/I know what I want to say/}));
    const field=screen.getByRole("textbox",{name:"Your own words"});
    expect(field).toHaveAccessibleDescription(/105–125 words/);
    expect(screen.getByText("A little guidance.")).toBeInTheDocument();
    fireEvent.change(field,{target:{value:"Grandma, I love you."}});
    fireEvent.click(screen.getByRole("button",{name:"Submit my words"}));
    await waitFor(()=>expect(done).toHaveBeenCalled());
    expect(save).toHaveBeenCalledWith(expect.objectContaining({written:"Grandma, I love you.",completed:true}));
  });
  it("asks follow-up questions using only the selected person's relationship and answers",async()=>{
    vi.mocked(fetchCreativeQuestion).mockResolvedValueOnce("What does your mom mean to you?").mockResolvedValueOnce("Tell me more about the kitchen.");
    const save=vi.fn().mockResolvedValue(undefined);
    render(<KeepCreativeInterview name="Mom" context={ctx} story={emptyStory("daughter")} onSave={save} onDone={()=>{}}/>);
    fireEvent.click(screen.getByRole("button",{name:"I approve"}));
    await screen.findByRole("button",{name:/I know what I want to say/});
    fireEvent.click(screen.getByRole("button",{name:/Help me find the words/}));
    await screen.findByText("What does your mom mean to you?");
    fireEvent.change(screen.getByRole("textbox",{name:"Your answer"}),{target:{value:"We spent time in the kitchen."}});
    fireEvent.click(screen.getByRole("button",{name:/Continue/}));
    await screen.findByText("Tell me more about the kitchen.");
    expect(fetchCreativeQuestion).toHaveBeenLastCalledWith(expect.objectContaining({relationship:"daughter",contributors:[],answers:[{question:"What does your mom mean to you?",transcript:"We spent time in the kitchen."}]}),"Mom");
  });
  it("confirms a prefilled relationship or saves a correction before generating questions",async()=>{
    const save=vi.fn().mockResolvedValue(undefined);
    vi.mocked(fetchCreativeQuestion).mockResolvedValue("What makes Grandma special?");
    render(<KeepCreativeInterview name="Diane" context={ctx} story={emptyStory("daughter")} onSave={save} onDone={()=>{}}/>);
    expect(screen.getByRole("dialog",{name:"Just to confirm, Diane."})).toHaveTextContent("daughter");
    expect(screen.queryByRole("button",{name:/Help me find the words/})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Change relationship"}));
    fireEvent.change(screen.getByRole("textbox",{name:"Your relationship"}),{target:{value:"  mother  "}});
    fireEvent.click(screen.getByRole("button",{name:"Save and continue"}));
    await screen.findByRole("button",{name:/Help me find the words/});
    expect(save).toHaveBeenCalledWith(expect.objectContaining({relationship:"mother",interviewMode:"choice"}));
    fireEvent.click(screen.getByRole("button",{name:/Help me find the words/}));
    await screen.findByText("What makes Grandma special?");
    expect(fetchCreativeQuestion).toHaveBeenCalledWith(expect.objectContaining({relationship:"mother"}),"Diane");
    expect(screen.queryByText(/Think about your own relationship|Draft saved privately|How are you related/)).not.toBeInTheDocument();
  });
  it("does not interrupt a resumed interview and retains its unfinished answer",()=>{
    render(<KeepCreativeInterview name="Diane" context={ctx} story={{...emptyStory("mother"),question:"What do you love?",unfinishedAnswer:"Her kindness"}} onSave={vi.fn()} onDone={()=>{}}/>);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox",{name:"Your answer"})).toHaveValue("Her kindness");
    expect(screen.queryByRole("textbox",{name:"Your relationship"})).not.toBeInTheDocument();
  });
  it("shows one in-card transition as an answer saves and the next question is prepared",async()=>{
    let finishSave!:()=>void;
    let finishQuestion!:(question:string)=>void;
    const saving=new Promise<void>(resolve=>{finishSave=resolve;});
    const preparing=new Promise<string>(resolve=>{finishQuestion=resolve;});
    const save=vi.fn().mockReturnValueOnce(saving).mockResolvedValue(undefined);
    vi.mocked(fetchCreativeQuestion).mockReturnValueOnce(preparing);
    render(<KeepCreativeInterview name="Alex" context={ctx} story={{...emptyStory("grandson"),question:"What is a favorite memory?"}} onSave={save} onDone={()=>{}}/>);
    fireEvent.change(screen.getByRole("textbox",{name:"Your answer"}),{target:{value:"We baked together."}});
    fireEvent.click(screen.getByRole("button",{name:"Continue"}));
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Saving your words…");
    expect(screen.getByRole("status").closest(".keep-creative-interview__question")).not.toBeNull();
    expect(screen.queryByRole("button",{name:"Continue"})).not.toBeInTheDocument();
    expect(fetchCreativeQuestion).not.toHaveBeenCalled();
    await act(async()=>{finishSave();});
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Preparing your next question…");
    expect(screen.getByRole("status")).toHaveTextContent("Your answer is saved.");
    expect(screen.queryByText("Saving your words…")).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow","1");
    await act(async()=>{finishQuestion("What did you bake?");});
    expect(await screen.findByText("What did you bake?")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox",{name:"Your answer"})).toHaveValue("");
  });
  it("preserves saved answers and restores the continuation action if a follow-up fails",async()=>{
    const save=vi.fn().mockResolvedValue(undefined);
    vi.mocked(fetchCreativeQuestion).mockRejectedValueOnce(new Error("Please try again.")).mockResolvedValueOnce("What happened next?");
    render(<KeepCreativeInterview name="Mom" context={ctx} story={{...emptyStory("daughter"),question:"What do you remember?"}} onSave={save} onDone={()=>{}}/>);
    fireEvent.change(screen.getByRole("textbox",{name:"Your answer"}),{target:{value:"We spent time together."}});
    fireEvent.click(screen.getByRole("button",{name:"Continue"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("Please try again.");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({answers:[{question:"What do you remember?",transcript:"We spent time together."}],question:undefined}));
    fireEvent.click(screen.getByRole("button",{name:"Continue interview"}));
    expect(await screen.findByText("What happened next?")).toBeInTheDocument();
    expect(save.mock.calls[1]?.[0].answers).toHaveLength(1);
  });
  it("does not publish private interview notes",()=>{
    const project={...newProject(),contributors:[{id:"a",name:"Alex",story:{relationship:"grandson",answers:[],written:"Private notes",completed:true}}]};
    expect(publicationSettings(project).contributors).toEqual([{id:"a",name:"Alex"}]);
  });
  it("routes unfinished collaborative interviews into the new flow, leaving solo alone",()=>{
    const base={...newProject(),stage:"interview"};
    expect(resumeKeepRecordingFlow({...base,voiceMode:"together"})).toBe("collaboration");
    expect(resumeKeepRecordingFlow(base)).toBe("interview");
  });
});
