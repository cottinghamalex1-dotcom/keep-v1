import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepMomentsUploader } from "@/components/keep-moments-uploader";
import type { MediaItem } from "@/lib/keep-project";

const samples: MediaItem[] = [
  { id: "first", source: "upload", kind: "image", url: "/hannah.jpg", name: "Hannah photo" },
  { id: "second", source: "upload", kind: "video", url: "/clip.mp4", name: "Family clip" },
];

const controls = () => ({ onAdd: vi.fn(), onRemove: vi.fn(), onContinue: vi.fn() });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Moments uploader", () => {
  it("makes adding media a large primary action when the gallery is empty", () => {
    const actions = controls();
    render(<KeepMomentsUploader moments={[]} busy={false} {...actions} />);
    const add = screen.getByRole("button", { name: /Add photos & videos/i });
    expect(add).toHaveClass("min-h-[168px]");
    expect(screen.getByText("Tap to choose from your library")).toBeInTheDocument();
    fireEvent.click(add);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("blue checkmark", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("five optional videos", { exact: true })).toBeInTheDocument();
    expect(screen.getByText(/even if the screen seems unchanged/i)).toBeInTheDocument();
    expect(actions.onAdd).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "I understand", exact: true }));
    expect(screen.getByRole("heading", { name: "A little movement goes a long way." })).toBeInTheDocument();
    expect(screen.getByText("Trim your videos later.", { exact: true })).toBeInTheDocument();
    expect(screen.getByText(/you’ll choose your favorite.*later/i)).toBeInTheDocument();
    expect(screen.queryByText(/frame your moments/i)).not.toBeInTheDocument();
    expect(screen.getByText(/your original video stays unchanged/i)).toBeInTheDocument();
    expect(screen.queryByText(/90 seconds|10 seconds or less/i)).not.toBeInTheDocument();
    expect(actions.onAdd).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "I understand — open library" }));
    expect(actions.onAdd).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("allows the creator to continue without photos using either path", () => {
    const actions = controls();
    render(<KeepMomentsUploader moments={[]} busy={false} {...actions} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Continue without photos" }));
    expect(actions.onContinue).toHaveBeenCalledTimes(2);
  });

  it("shows uploaded photos/videos and retains add and remove controls", () => {
    const actions = controls();
    render(<KeepMomentsUploader moments={samples} busy={false} {...actions} />);
    expect(screen.getByAltText("Hannah photo")).toBeInTheDocument();
    expect(screen.getByLabelText("Family clip")).toBeInTheDocument();
    expect(screen.getByText("1 photo · 1 video added")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add more" }));
    expect(actions.onAdd).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "I understand", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "I understand — open library" }));
    expect(actions.onAdd).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove memory 2" }));
    expect(actions.onRemove).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: "Continue without more photos" }));
    expect(actions.onContinue).toHaveBeenCalledTimes(1);
  });

  it("cancels without opening the picker and starts again at the first reminder", () => {
    const actions = controls();
    render(<KeepMomentsUploader moments={[]} busy={false} {...actions} />);
    fireEvent.click(screen.getByRole("button", { name: /Add photos & videos/i }));
    fireEvent.click(screen.getByRole("button", { name: "I understand", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(actions.onAdd).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add photos & videos/i }));
    expect(screen.getByRole("heading", { name: "Your photos may take a moment." })).toBeInTheDocument();
  });

  it("lets the creator choose a contributor with no uploads before opening the library", () => {
    const actions=controls();
    const contributors=[{id:"a",name:"Alex"},{id:"b",name:"Mark"},{id:"c",name:"Diane"}];
    render(<KeepMomentsUploader moments={[{...samples[0]!,contributorId:"a"}]} busy={false} {...actions}
      contributors={contributors} defaultContributorId="a" onAssignContributor={vi.fn()} />);
    expect(screen.getByText("Mark: 0")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox",{name:"Add photos or videos for"}),{target:{value:"b"}});
    fireEvent.click(screen.getByRole("button",{name:"Add photos & videos for Mark"}));
    fireEvent.click(screen.getByRole("button",{name:"I understand",exact:true}));
    fireEvent.click(screen.getByRole("button",{name:"I understand — open library"}));
    expect(actions.onAdd).toHaveBeenCalledWith("b");
  });
  it("assigns existing photos in the creative process without needing film alignment or another editor step", () => {
    const assign=vi.fn();
    render(<KeepMomentsUploader moments={[{...samples[0]!,contributorId:"a"}, {...samples[1]!,contributorId:"c"}]} busy={false}
      {...controls()} contributors={[{id:"a",name:"Alex"},{id:"b",name:"Mark"},{id:"c",name:"Diane"}]} onAssignContributor={assign} />);
    fireEvent.click(screen.getByRole("button",{name:"Assign existing photos & videos"}));
    fireEvent.click(screen.getByRole("checkbox",{name:"Select photo 1"}));
    fireEvent.click(screen.getByRole("checkbox",{name:"Select video 2"}));
    fireEvent.change(screen.getByRole("combobox",{name:"Assign selected moments to"}),{target:{value:"b"}});
    fireEvent.click(screen.getByRole("button",{name:"Save assignments"}));
    expect(assign).toHaveBeenCalledWith(["first","second"],"b");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Continue",exact:true})).toBeEnabled();
  });
  it("does not show collaborative controls when there is only one contributor", () => {
    render(<KeepMomentsUploader moments={[]} busy={false} {...controls()} contributors={[{id:"a",name:"Alex"}]} />);
    expect(screen.queryByRole("combobox",{name:"Add photos or videos for"})).not.toBeInTheDocument();
  });
  it("prevents re-opening the upload picker while another upload is underway", () => {
    const actions = controls();
    const { rerender } = render(<KeepMomentsUploader moments={[]} busy {...actions} />);
    screen.getAllByRole("button", { name: /Adding your moments/ }).forEach(button => expect(button).toBeDisabled());
    rerender(<KeepMomentsUploader moments={samples} busy {...actions} />);
    expect(screen.getByRole("button", { name: "Adding…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Adding your moments…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continue without more photos" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Adding your moments…" }));
    expect(actions.onContinue).not.toHaveBeenCalled();
  });
});
