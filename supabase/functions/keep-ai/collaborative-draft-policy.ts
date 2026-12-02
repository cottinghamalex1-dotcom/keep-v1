// Shared-message generation must preserve every speaker and never invent a
// contribution just to hit the recommended film length.
export type StorySource = {
  id: string;
  name: string;
  relationship: string;
  written: string;
  answers: { question: string; transcript: string }[];
};
export type SpeakingPart = { contributorId: string; text: string };
export const countWords = (text: string) => text.trim().split(/\s+/u).filter(Boolean).length;

export function sourceWords(person: StorySource) {
  return [person.written, ...person.answers.map(answer => answer.transcript)]
    .map(text => text.trim()).filter(Boolean).join("\n\n");
}

// Allocate a realistic shared total across contributors. Previously each
// contributor could be told to use up to the ENTIRE film's word budget.
export function allocateStoryBudgets(people: StorySource[], total: number) {
  const limits = people.map(person => Math.min(total, Math.max(32, Math.ceil(countWords(sourceWords(person)) * 1.8) + 12)));
  const budgets = people.map(() => 0);
  let remaining = total;
  while (remaining > 0) {
    let allocated = false;
    for (let i = 0; i < people.length && remaining > 0; i++) {
      if (budgets[i]! >= limits[i]!) continue;
      budgets[i]!++;
      remaining--;
      allocated = true;
    }
    if (!allocated) break;
  }
  return people.map((person, i) => ({ ...person, maxWords: budgets[i]! }));
}

export function draftProblems(parts: unknown, people: (StorySource & { maxWords: number })[], maxWords: number): string[] {
  if (!Array.isArray(parts) || !parts.length || parts.length > 16 ||
    parts.some(part => !part || !people.some(person => person.id === part.contributorId) ||
      typeof part.text !== "string" || !part.text.trim())) {
    return ["Return between 1 and 16 non-empty speaking turns using only the supplied contributor IDs."];
  }
  const problems: string[] = [];
  for (const person of people) {
    const words = countWords(parts.filter(part => part.contributorId === person.id).map(part => part.text).join(" "));
    if (!words) problems.push(`Contributor ${person.id} is missing a speaking turn.`);
    else if (words > person.maxWords) problems.push(`Contributor ${person.id}: ${words} words; maximum ${person.maxWords}.`);
  }
  const total = countWords(parts.map(part => part.text).join(" "));
  if (total > maxWords) problems.push(`Total: ${total} words; maximum ${maxWords}.`);
  return problems;
}

// A safe, explicitly marked editing starting point, not a fabricated AI
// message. Never truncate a sentence or drop a contributor to meet timing.
export function sourceDraft(people: StorySource[]): SpeakingPart[] {
  return people.map(person => ({ contributorId: person.id, text: sourceWords(person) }));
}
