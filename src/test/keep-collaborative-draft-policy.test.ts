import { describe, expect, it } from "vitest";
import { allocateStoryBudgets, draftProblems, sourceDraft } from "../../supabase/functions/keep-ai/collaborative-draft-policy";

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

  it("falls back to unchanged original words with each person attributed", () => {
    const parts = sourceDraft(people);
    expect(parts.map(part => part.contributorId)).toEqual(["alex", "diane", "mark"]);
    expect(parts.map(part => part.text)).toEqual(people.map(person => person.written));
  });
});
