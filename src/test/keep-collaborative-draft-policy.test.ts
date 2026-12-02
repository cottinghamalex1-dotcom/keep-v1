import { describe, expect, it } from "vitest";
import { allocateStoryBudgets, draftProblems, sourceDraft, unshapedInterviewText } from "../../supabase/functions/keep-ai/collaborative-draft-policy";

const people = [
  { id: "alex", name: "Alex", relationship: "husband", written: "Thank you for always supporting us.", answers: [] },
  { id: "diane", name: "Diane", relationship: "mom", written: "I am so proud of you.", answers: [] },
  { id: "mark", name: "Mark", relationship: "dad", written: "You are deeply loved.", answers: [] },
];

describe("shared draft safeguards", () => {
  it("allocates one combined word budget, not a full film per speaker", () => {
    const budget = allocateStoryBudgets(people, 350);
    expect(budget.reduce((total, person) => total + person.maxWords, 0)).toBeLessThanOrEqual(350);
    expect(budget.every(person => person.maxWords >= 32)).toBe(true);
  });

  it("never accepts an omitted speaker or an overlong shared result", () => {
    const budget = allocateStoryBudgets(people, 350);
    expect(draftProblems([{ contributorId: "alex", text: "Only Alex." }], budget, 350)).toContain(
      "Contributor diane is missing a speaking turn."
    );
    const long = Array.from({ length: 360 }, () => "word").join(" ");
    expect(draftProblems(people.map(p => ({ contributorId: p.id, text: long })), budget, 350).length).toBeGreaterThan(0);
  });

  it("keeps original source available for recovery, not as an approved transcript", () => {
    const parts = sourceDraft(people);
    expect(parts.map(part => part.contributorId)).toEqual(["alex", "diane", "mark"]);
    expect(parts.map(part => part.text)).toEqual(people.map(person => person.written));
  });
});

describe("spoken transcript quality", () => {
  const speaker = { id: "speaker", name: "Speaker", relationship: "spouse", written: "", answers: [
    {question: "What do you want her to know?", transcript: "That she is my best friend and I love her deeply"},
    {question: "What do you love about her?", transcript: "Her empathy, her sense of humor"},
    {question: "What are you excited about?", transcript: "That I am so excited to do our 30s together"},
  ] };
  it("rejects a verbatim list of interview fragments even if all speakers and word limits pass", () => {
    const sources = allocateStoryBudgets([speaker, people[1]!], 350);
    const raw = sourceDraft([speaker, people[1]!]);
    expect(draftProblems(raw, sources, 350)).toEqual(expect.arrayContaining([expect.stringContaining("rewrite raw interview answers")]));
  });
  it("rejects single dependent fragments and question/answer formatting", () => {
    expect(unshapedInterviewText(speaker.answers[1]!.transcript, speaker)).toBe(true);
    expect(unshapedInterviewText("Answer: I love you.", speaker)).toBe(true);
  });
  it("accepts a natural spoken message grounded in the same answers", () => {
    const sources = allocateStoryBudgets([speaker, people[1]!], 350);
    const parts = [{contributorId:"speaker",text:"You're my best friend, and I love you deeply. I love your empathy and sense of humor. I'm excited to spend our thirties together."},{contributorId:"diane",text:"I am so proud of you."}];
    expect(draftProblems(parts,sources,350)).toEqual([]);
  });
  it("allows an already complete authentic written contribution", () => {
    expect(unshapedInterviewText(people[1]!.written, people[1]!)).toBe(false);
  });
});
