import type { KeepProject } from "./keep-project";
import type { RemoteInviteStatus } from "./keep-remote";

/** Move the words and their assigned speaker together, including legacy drafts
 * that only infer speakers from the original paragraph positions. */
export function transcriptParts(project: KeepProject) {
  const people = project.contributors ?? [];
  return project.messageParagraphs.map((text, index) => ({
    index,
    text,
    speaker: project.paragraphSpeakers?.[index] || people[index % Math.max(1, people.length)]?.id || "",
  }));
}

export function moveTranscriptPart(order: number[], from: number, to: number): number[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= order.length || to >= order.length || from === to) return order;
  const next = [...order];
  next.splice(to, 0, next.splice(from, 1)[0]!);
  return next;
}

/** Keep each contributor's current internal sequence intact in either layout. */
export function arrangeTranscript(project: KeepProject, order: number[], mode: "grouped" | "alternating"): number[] {
  const parts = transcriptParts(project);
  const speakers = [...new Set([...(project.contributors ?? []).map(person => person.id), ...parts.map(part => part.speaker)])];
  const queues = speakers.map(speaker => order.filter(index => parts[index]?.speaker === speaker));
  if (mode === "grouped") return queues.flat();
  const result: number[] = [];
  for (let round = 0; round < Math.max(0, ...queues.map(queue => queue.length)); round++) {
    for (const queue of queues) if (queue[round] !== undefined) result.push(queue[round]!);
  }
  return result;
}

export function applyTranscriptOrder(project: KeepProject, order: number[]): Pick<KeepProject, "messageParagraphs" | "paragraphSpeakers"> {
  const parts = transcriptParts(project);
  if (order.length !== parts.length || new Set(order).size !== parts.length || order.some(index => !Number.isInteger(index) || index < 0 || index >= parts.length)) {
    throw new Error("The transcript changed. Please reopen the order editor and try again.");
  }
  return {
    messageParagraphs: order.map(index => parts[index]!.text),
    paragraphSpeakers: order.map(index => parts[index]!.speaker),
  };
}

export function transcriptOrderLocked(project: KeepProject, invites: RemoteInviteStatus[] = []): boolean {
  // Recording, selfie, and approval records are keyed to script positions.
  // A released script must not be silently reindexed by an order-only edit.
  return !!project.restoreIncomplete || !!project.finalVoiceRecording ||
    !!project.voiceParts?.some(part => !!part.audioId) ||
    !!project.selfieVideos?.length ||
    invites.some(invite => invite.reviewRequired || invite.total > 0 || invite.completed > 0);
}


/** Remove a paragraph before recording, keeping the original speaker with each
 * remaining paragraph. Keep one blank writing slot if the last paragraph is removed. */
export function deleteTranscriptParagraph(project: KeepProject, index: number): Partial<KeepProject> {
  const parts = transcriptParts(project);
  if (!Number.isInteger(index) || index < 0 || index >= parts.length) {
    throw new Error("The transcript changed. Please try again.");
  }
  if (transcriptOrderLocked(project)) {
    throw new Error("Paragraphs cannot be deleted after the transcript has been recorded.");
  }
  const remaining = parts.filter(part => part.index !== index);
  const messageParagraphs = remaining.length ? remaining.map(part => part.text) : [""];
  const paragraphSpeakers = remaining.length ? remaining.map(part => part.speaker) : [parts[index]!.speaker];
  const change: Partial<KeepProject> = {
    messageParagraphs,
    paragraphSpeakers,
    activeParagraph: Math.min(index, messageParagraphs.length - 1),
    groupPartIndex: 0,
    remoteReviewFinished: false,
    remoteInviteStep: 0,
  };
  if (project.messageSource === "own") change.writtenText = messageParagraphs.join("\n\n");
  if (project.contributionSourceIndexes?.length === parts.length) {
    change.contributionSourceIndexes = remaining.map(part => project.contributionSourceIndexes![part.index]!);
  }
  return change;
}
