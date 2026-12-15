import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepCreativeHelp } from "@/components/keep-creative-help";
import {
  alternateHelpQuestion,
  beautifulKeepSettings,
  creativeHelpStage,
  supportDescription,
} from "@/lib/keep-creative-help";
import { newProject } from "@/lib/keep-project";

const mock = vi.hoisted(() => ({ user: vi.fn(), request: vi.fn() }));
vi.mock("@/lib/keep-commerce-client", () => ({
  currentKeepUser: mock.user,
  keepCommerceRequest: mock.request,
}));
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

function openHelp() {
  expect(screen.queryByRole("button", {name:"Need a hand?"})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name:"Open navigation menu"}));
  const create=screen.getByRole("link",{name:"+ Create a new Keep"});
  const help=screen.getByRole("button",{name:"Help creating this Keep"});
  expect(create.nextElementSibling).toBe(help);
  fireEvent.click(help);
}

describe("contextual creative concierge", () => {
  it("shows inspiration without changing the draft and confirms real actions", () => {
    const change = vi.fn();
    render(
      <KeepCreativeHelp
        stage="interview"
        question="What is a special birthday wish?"
        onAlternate={change}
      />,
    );
    openHelp();
    fireEvent.click(screen.getByRole("button", { name: /Show me an example/ }));
    expect(screen.getByText(/I hope you always know how proud/)).toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "All help options" }));
    fireEvent.click(screen.getByRole("button", { name: /Ask me a different question/ }));
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Try another question" }));
    expect(change).toHaveBeenCalledTimes(1);
  });
  it("keeps contextual help out of the header and opens it from the navigation menu", async () => {
    const onOpen = vi.fn();
    render(<KeepCreativeHelp stage="getting-started" onOpen={onOpen} />);
    const menu = screen.getByRole("button", { name: "Open navigation menu" });
    expect(screen.queryByRole("button", { name: "Help creating this Keep" })).not.toBeInTheDocument();
    menu.focus();
    fireEvent.click(menu);
    expect(screen.getByRole("dialog", { name: "Keep app navigation" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Help & Support" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Help creating this Keep" }));
    expect(screen.queryByRole("dialog", { name: "Keep app navigation" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Need a hand?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Where do I start/ })).toBeInTheDocument();
    expect(onOpen).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Close help" }));
    await waitFor(() => expect(menu).toHaveFocus());
    expect(document.body.style.overflow).toBe("");
  });
  it("opens editing help directly without mounting a navigation menu and returns focus", async () => {
    const onOpen = vi.fn();
    const recommend = vi.fn();
    render(<KeepCreativeHelp stage="editing" trigger="button" onOpen={onOpen} onBeautiful={recommend} />);
    const help = screen.getByRole("button", { name: "Help" });
    expect(help).toHaveTextContent("Help");
    expect(screen.queryByRole("button", { name: "Open navigation menu" })).not.toBeInTheDocument();
    help.focus();
    fireEvent.click(help);
    expect(screen.getByRole("dialog", { name: "Need a hand?" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Keep app navigation" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /How do I make it look right/ }));
    expect(screen.getByText(/Tap Edit to open the Photos, Captions, Music, Voice and Style tools/)).toBeInTheDocument();
    expect(recommend).not.toHaveBeenCalled();
    expect(onOpen).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Close help" }));
    await waitFor(() => expect(help).toHaveFocus());
    expect(help).toHaveAttribute("aria-expanded", "false");
  });
  it("puts Keep AI first even when the editor draft is not yet eligible for repair", () => {
    render(<KeepCreativeHelp stage="editing" trigger="button" repairUnavailableReason="Save this draft before repair." />);
    fireEvent.click(screen.getByRole("button", {name:"Help"}));
    const primary = screen.getByRole("button", {name:/Let Keep AI fix my Keep/});
    expect(primary.nextElementSibling).toHaveTextContent(/How do I|Make it beautiful|Something sounds/);
    fireEvent.click(primary);
    expect(screen.getByText("Save this draft before repair.")).toBeInTheDocument();
    expect(screen.queryByRole("button", {name:/Diagnose & fix my Keep/})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name:"Contact Keep support"}));
    expect(screen.getByRole("dialog", {name:"Talk to Keep."})).toBeInTheDocument();
  });
  it("keeps direct help visible but disabled when help is locked", () => {
    render(<KeepCreativeHelp stage="editing" trigger="button" disabled />);
    const help = screen.getByRole("button", { name: "Help" });
    expect(help).toBeDisabled();
    fireEvent.click(help);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open navigation menu" })).not.toBeInTheDocument();
  });
  it("keeps the menu available without offering help when help is locked", () => {
    render(<KeepCreativeHelp stage="recording" disabled />);
    fireEvent.click(screen.getByRole("button", { name: "Open navigation menu" }));
    expect(screen.queryByRole("button", { name: "Help creating this Keep" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Help & Support" })).toBeInTheDocument();
  });
  it("waits for an explicit Help tap after inactivity, errors, and screen changes", () => {
    vi.useFakeTimers();
    const { rerender } = render(<KeepCreativeHelp stage="interview" idle stepKey={0} />);
    const expectNoPrompt = () => {
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    };
    act(() => vi.advanceTimersByTime(75000));
    expectNoPrompt();
    rerender(<KeepCreativeHelp stage="interview" idle issue="AI question" stepKey={1} />);
    act(() => vi.advanceTimersByTime(1200));
    expectNoPrompt();
    rerender(<KeepCreativeHelp stage="editing" issue="Rendering" trigger="button" />);
    act(() => vi.advanceTimersByTime(75000));
    expectNoPrompt();
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    expect(screen.getByRole("dialog", { name: "Need a hand?" })).toBeInTheDocument();
  });
  it("cannot open or nudge while recording or performing work", () => {
    vi.useFakeTimers();
    render(<KeepCreativeHelp stage="recording" disabled issue="Microphone" idle />);
    fireEvent.click(screen.getByRole("button", { name: "Open navigation menu" }));
    expect(screen.queryByRole("button", { name: "Help creating this Keep" })).not.toBeInTheDocument();
    fireEvent.keyDown(document, {key:"Escape"});
    act(() => vi.advanceTimersByTime(75000));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
  it("submits real private support tickets only after explicit action, without draft details by default", async () => {
    mock.user.mockResolvedValue({ user: { id: "owner" } });
    mock.request.mockResolvedValue(undefined);
    render(<KeepCreativeHelp stage="photos" mode="Remote contributor" issue="Upload" />);
    openHelp();
    fireEvent.click(screen.getByRole("button", { name: /Still need a hand/ }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "My image will not upload." },
    });
    expect(mock.request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Send private request" }));
    await waitFor(() =>
      expect(screen.getByText(/request has been sent privately/)).toBeInTheDocument(),
    );
    const body = JSON.parse(mock.request.mock.calls[0]![2].body);
    expect(body).toEqual({
      owner_id: "owner",
      subject: "Creative help",
      description: "My image will not upload.",
    });
  });
  it("includes only safe fixed categories after opt-in", () => {
    expect(supportDescription("Please help", "recording", "Together", "Microphone", true)).toEqual(
      "Please help\n\nCreative step: Recording your voice\nCreation mode: Together\nIssue category: Microphone",
    );
    expect(supportDescription("Please help", "recording", "Together", "Microphone", false)).toEqual(
      "Please help",
    );
  });
  it("changes only presentation settings and preserves media, timings, approvals and recorded words", () => {
    const project = {
      ...newProject(),
      occasion: "Birthday",
      messageParagraphs: ["I love you"],
      audioMix: { voiceMuted: false, musicMuted: true, fadeIn: 2.5, fadeOut: 3, ducking: true },
      memories: [
        {
          id: "photo",
          kind: "image" as const,
          source: "upload" as const,
          url: "blob:photo",
          focusX: 75,
          zoom: 1.4,
          displayDurationSec: 12,
          transition: "cut" as const,
        },
        { id: "video", kind: "video" as const, source: "upload" as const, url: "blob:video" },
      ],
    };
    const change = beautifulKeepSettings(project);
    expect(change.musicMood).toBe("Joyful");
    expect(change.audioMix?.musicMuted).toBe(true);
    expect(change.memories?.[0]).toMatchObject({ ...project.memories[0], motion: "in" });
    expect(change.memories?.[1]).toBe(project.memories[1]);
    expect(change).not.toHaveProperty("messageParagraphs");
    expect(change).not.toHaveProperty("voiceParts");
    expect(change).not.toHaveProperty("finalVoiceRecording");
    expect(change).not.toHaveProperty("captionCues");
  });
  it("selects stage-specific guidance and produces a different prompt", () => {
    expect(creativeHelpStage("remoteInvite")).toBe("collaboration");
    expect(creativeHelpStage("groupRecord")).toBe("recording");
    const first = alternateHelpQuestion("What is your favorite thing about them?", "Birthday");
    expect(alternateHelpQuestion(first, "Birthday")).not.toEqual(first);
  });
});

describe("Keep AI repair in creative help", () => {
  it("promotes diagnosis above FAQs and only starts work on explicit confirmation", async () => {
    const repair = vi.fn().mockResolvedValue({status:"repaired",applied:["Captions need another sync"],remaining:[]});
    render(<KeepCreativeHelp stage="editing" trigger="button" onRepair={repair}/>);
    fireEvent.click(screen.getByRole("button",{name:"Help"}));
    const primary=screen.getByRole("button",{name:/Let Keep AI fix my Keep/});
    expect(primary.nextElementSibling).toHaveTextContent("How do I make it look right?");
    fireEvent.click(primary);
    expect(repair).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("combobox"),{target:{value:"captions"}});
    fireEvent.click(screen.getByRole("button",{name:/Diagnose & fix my Keep/}));
    await waitFor(()=>expect(screen.getByText("Your repairs are saved.")).toBeInTheDocument());
    expect(repair).toHaveBeenCalledWith("captions",expect.any(Function));
  });
  it("keeps the diagnosis dialog open during a caption repair even when help becomes locked", async () => {
    let done: (result: {status:"escalated"; applied:string[]; remaining:[]}) => void = () => {};
    const repair=vi.fn(()=>new Promise<{status:"escalated";applied:string[];remaining:[]}>(resolve=>{done=resolve;}));
    const {rerender}=render(<KeepCreativeHelp stage="editing" trigger="button" onRepair={repair}/>);
    fireEvent.click(screen.getByRole("button",{name:"Help"}));
    fireEvent.click(screen.getByRole("button",{name:/Let Keep AI fix my Keep/}));
    fireEvent.click(screen.getByRole("button",{name:/Diagnose & fix my Keep/}));
    rerender(<KeepCreativeHelp stage="editing" trigger="button" onRepair={repair} disabled/>);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Close help"})).toBeDisabled();
    await act(async()=>{done({status:"escalated",applied:[],remaining:[]});});
    expect(screen.getByText("We've sent this to Keep support.")).toBeInTheDocument();
  });
});
