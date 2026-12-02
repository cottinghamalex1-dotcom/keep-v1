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
// Shared latency budget: one primary generation, one smaller recovery, and
// a short independent review for each candidate. No unbounded model calls.
export const COLLABORATIVE_TIMING = {primaryMs: 15000, recoveryMs: 11000, reviewMs: 6000, clientMs: 42000} as const;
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

const normalized = (text: string) => text.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}' ]/gu, " ").replace(/\s+/g, " ").trim();

// A response may quote an authentic complete sentence, but must not simply
// concatenate multiple interview answers or start with a dependent answer.
export function unshapedInterviewText(text: string, person: StorySource): boolean {
  const answers = person.answers.map(a => normalized(a.transcript)).filter(Boolean);
  if (!answers.length) return false;
  const output = normalized(text);
  const joined = normalized(sourceWords(person));
  const rawBlocks = text.split(/\n\s*\n/).map(normalized).filter(Boolean);
  const matches = rawBlocks.filter(block => answers.includes(block));
  const fragment = /^(?:that(?:'s)?\s+(?:i|we|she|he|they|you)|her\s+|his\s+|their\s+|because\s+|to\s+|when\s+)/i;
  return (!person.written.trim() && answers.length > 1 && output === joined) ||
    (matches.length >= 2 && matches.length === rawBlocks.length) ||
    rawBlocks.some(block => answers.includes(block) && fragment.test(block)) ||
    /^\s*(?:question\s*\d*\s*:|answer\s*\d*\s*:|q\s*:|a\s*:)/im.test(text);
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
    // Per-person word allocations guide the writer; only the shared total is a hard limit.
    const turns = parts.filter(part => part.contributorId === person.id).map(part => part.text);
    if (turns.some(text => unshapedInterviewText(text, person)) ||
        unshapedInterviewText(turns.join("\n\n"), person)) {
      problems.push(`Contributor ${person.id}: rewrite raw interview answers as complete first-person spoken sentences addressed to the recipient.`);
    }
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
