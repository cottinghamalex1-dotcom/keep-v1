import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { KeepCardFront } from "@/components/keep-card-front";
import { KeepRecipientExperience } from "@/components/keep-recipient-experience";
import { newProject } from "@/lib/keep-project";
import { publicationSettings } from "@/lib/keep-publish";

afterEach(cleanup);

it("shows a personal dedication on the metal card only when engraving is selected", () => {
  const engraving = ["ANDI", "FROM MOM & DAD", "2026"];
  const { rerender } = render(<KeepCardFront engraving={engraving} openingMessage="You make every ordinary day brighter." showOpeningMessage />);
  expect(screen.getByText("You make every ordinary day brighter.")).toBeTruthy();
  expect(screen.getByText(/FROM MOM/)).toBeTruthy();
  rerender(<KeepCardFront engraving={engraving} openingMessage="You make every ordinary day brighter." showOpeningMessage={false} />);
  expect(screen.queryByText("You make every ordinary day brighter.")).toBeNull();
  expect(screen.getByText("ANDI")).toHaveClass("text-left");
  expect(screen.getByText("FROM MOM & DAD • 2026")).toHaveClass("text-right");
});

it("persists the matching digital opening and card inscription with the published Keep", () => {
  const project = { ...newProject(), recipientName: "Andi", openingMessage: "You make every ordinary day brighter.", engraveOpeningMessage: true };
  const settings = publicationSettings(project);
  expect(settings.openingMessage).toBe(project.openingMessage);
  expect(settings.engraveOpeningMessage).toBe(true);
  expect(publicationSettings({ ...project, openingMessage: "", engraveOpeningMessage: false }).engraveOpeningMessage).toBe(false);
});

it("offers Listen & Read with a simple play button before the immersive letter starts", () => {
  const props = {
    name: "Andi", from: "Dad & Mom", year: "2026",
    creatorPreview: true, persistVisit: false,
    messageParagraphs: ["We remember that day.", "You are deeply loved."],
    media: [{ url: "/memory.jpg", kind: "image" as const }],
  };
  render(<KeepRecipientExperience {...props} initialExperience="listen" />);
  expect(screen.queryByText(/We remember that day/)).toBeNull();
  expect(screen.queryByText(/You are deeply loved/)).toBeNull();
  expect(screen.queryByRole("article")).toBeNull();
  expect(screen.queryByText("Some words deserve to be heard.")).toBeNull();
  expect(screen.getByRole("button", { name: "Play narration" })).toBeTruthy();
  expect(screen.queryByAltText(/Memory/)).toBeNull();
});

it("Read shows only the message, and finishing returns to all three choices", () => {
  const props = {
    name: "Andi", from: "Dad & Mom", year: "2026",
    creatorPreview: true, persistVisit: false,
    messageParagraphs: ["We remember that day."],
    media: [{ url: "/memory.jpg", kind: "image" as const }],
  };
  const { container } = render(<KeepRecipientExperience {...props} initialExperience="read" />);
  expect(screen.getByText("We remember that day.")).toBeTruthy();
  expect(container.querySelector("video, .keep-read__photo")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Finish reading" }));
  expect(screen.queryByRole("button", { name: "Experience it again" })).not.toBeInTheDocument();
  expect(screen.getByText("Watch, Listen & Read")).toBeTruthy();
  expect(screen.getByText("Listen & Read")).toBeTruthy();
  expect(screen.getByText("Read")).toBeTruthy();
});

it("opens a private, manually navigated photo gallery without creating a fourth experience", () => {
  const props = {
    name: "Mom", from: "Alex", year: "2026",
    creatorPreview: true, persistVisit: false,
    messageParagraphs: ["Thank you for every moment."],
    media: [
      { url: "/first.jpg", kind: "image" as const },
      { url: "/second.jpg", kind: "image" as const },
    ],
  };
  render(<KeepRecipientExperience {...props} initialExperience="read" />);
  fireEvent.click(screen.getByRole("button", { name: "Back to experiences" }));
  expect(screen.getByText("Watch, Listen & Read")).toBeTruthy();
  expect(screen.getByText("Listen & Read")).toBeTruthy();
  expect(screen.getByText("Read")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Want to see the photos & videos/ }));
  expect(screen.getByRole("dialog", { name: "Look through your memories" })).toBeTruthy();
  expect(screen.getByText("Moment 1 of 2")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Play background music" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Music" }));
  expect(screen.getByRole("button", { name: "Play background music" })).toBeTruthy();
  expect(screen.getByRole("slider", { name: "Background music volume" })).toHaveValue("40");
  fireEvent.click(screen.getByRole("button", { name: "Next memory" }));
  expect(screen.getByText("Moment 2 of 2")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close photo gallery" }));
  expect(screen.queryByRole("dialog", { name: "Look through your memories" })).toBeNull();
});

it("keeps the closing replay invitation accessible and returns to all three experiences", () => {
  const { container } = render(<KeepRecipientExperience
    name="Mom" from="Alex" year="2026"
    creatorPreview persistVisit={false} initialExperience="watch"
    renderedVideoUrl="/finished.mp4"
    messageParagraphs={["Thank you for everything."]}
  />);
  fireEvent.ended(container.querySelector("video")!);
  expect(screen.getByText(/Some things are/)).toBeTruthy();
  const replay = screen.getByRole("button", { name: "Experience it again" });
  expect(replay).toHaveClass("keep-completion-replay");
  expect(replay).toHaveAttribute("type", "button");
  fireEvent.click(replay);
  expect(screen.getByText("Watch, Listen & Read")).toBeTruthy();
  expect(screen.getByText("Listen & Read")).toBeTruthy();
  expect(screen.getByText("Read")).toBeTruthy();
});

it("breaks published reading text into sentences and keeps filtered contributor names aligned", () => {
  const { container } = render(<KeepRecipientExperience name="Hannah" from="Alex & Chad" year="2026"
    creatorPreview persistVisit={false} initialExperience="read"
    messageParagraphs={["I love you. Always.", "", "Happy birthday! Thank you."]}
    speakerNames={["Alex", "Ignored", "Chad"]} />);
  expect([...container.querySelectorAll(".keep-read__speaker")].map(el => el.textContent)).toEqual(["Alex", "Chad"]);
  expect([...container.querySelectorAll(".keep-read__paragraph")].map(el => el.textContent)).toEqual(
    ["I love you.", "Always.", "Happy birthday!", "Thank you."]);
});

it("uses full sentences rather than caption fragments when reading a legacy Keep", () => {
  const { container } = render(<KeepRecipientExperience name="Hannah" from="Alex" year="2026"
    creatorPreview persistVisit={false} initialExperience="read"
    captionCues={[{text: "You are my", start: 0, end: 1}, {text: "favorite person. I", start: 1, end: 2},
      {text: "love you!", start: 2, end: 3}]} />);
  expect([...container.querySelectorAll(".keep-read__paragraph")].map(el => el.textContent))
    .toEqual(["You are my favorite person.", "I love you!"]);
});
