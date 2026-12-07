import { countKeepWords, estimateKeepSeconds, keepMomentGuide } from "./keep-length";
import { REMOTE_MEDIA_LIMIT } from "./keep-remote-media-prep";

/** Divide the creator's narration-based moment recommendation across active speakers. */
export function remoteMomentGuide(totalWordCount:number, contributorCount:number) {
  const people=Math.max(1,Math.floor(Number.isFinite(contributorCount)?contributorCount:1));
  const seconds=estimateKeepSeconds(Math.max(0,Number.isFinite(totalWordCount)?totalWordCount:0));
  // Match the creator's suggested-moments calculation (one moment per 5–10s).
  // Fallback for a Keep whose total script is not yet available.
  const {min:totalMin,max:totalMax,perPerson}=keepMomentGuide(seconds, people);
  return {
    people,totalMin,totalMax,
    min:Math.min(REMOTE_MEDIA_LIMIT,perPerson.min),
    max:Math.min(REMOTE_MEDIA_LIMIT,perPerson.max),
  };
}

/** Before a shared transcript exists, use the planned group rather than active script assignments. */
export function remoteContributionCount(invite: { contributorCount?: number; collaboration?: { people: unknown[] }; parts: unknown[] }) {
  const groupSize=invite.collaboration?.people.length??0;
  return invite.parts.length
    ? Math.max(1,invite.contributorCount??groupSize,groupSize)
    : Math.max(2,invite.contributorCount??0,groupSize);
}

/** An independent invitation may only have its own script, not the full group message.
 * Estimate the group from that person's words so their own share is not divided twice. */
export function remoteMomentWordCount(invite: {
  totalWordCount?: number;
  contributorCount?: number;
  collaboration?: { people: unknown[] };
  parts: { text: string }[];
  independentContributions?: boolean;
}) {
  if (invite.independentContributions) {
    const ownWords = countKeepWords(invite.parts.map(part => part.text).join(" "));
    return ownWords * remoteContributionCount(invite);
  }
  return invite.totalWordCount ?? 0;
}
