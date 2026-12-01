import type { KeepProject } from "./keep-project";

// A shareable description of the gift: include the occasion, but not unrelated
// notes from the optional occasion-detail field. Recognize numbered celebrations
// (such as "her 30th birthday") without assuming anyone's pronouns.
function celebrationNumber(detail: string, occasion: "birthday" | "anniversary"): string {
  const match = detail.match(new RegExp(`\\b(\\d{1,3})(?:st|nd|rd|th)?\\s+(?:wedding\\s+)?${occasion}\\b`, "i"))
    ?? detail.match(/^(?:turning\s+)?(\d{1,3})(?:st|nd|rd|th)?$/i);
  if (!match) return "";
  const number = Number(match[1]);
  const suffix = number % 100 >= 11 && number % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[number % 10] ?? "th");
  return `${number}${suffix} `;
}

/** The recipient and occasion, phrased to follow "a Keep for" in an invitation. */
export function keepInvitationOccasion(project: Pick<KeepProject, "recipientName" | "occasion" | "occasionDetail">): string {
  const recipient = project.recipientName?.trim() || "someone special";
  const occasion = project.occasion?.trim() || "";
  const detail = project.occasionDetail?.trim() || "";
  switch (occasion.toLowerCase()) {
    case "": return recipient;
    case "birthday": return `${recipient} to celebrate their ${celebrationNumber(detail, "birthday")}birthday`;
    case "anniversary": return `${recipient} to celebrate their ${celebrationNumber(detail, "anniversary")}anniversary`;
    case "wedding": return `${recipient} to celebrate their wedding`;
    case "new baby": return `${recipient} to celebrate a new baby`;
    case "mother's day": return `${recipient} on Mother's Day`;
    case "father's day": return `${recipient} on Father's Day`;
    case "graduation": return `${recipient} to celebrate their graduation`;
    case "thank you": return `${recipient} as a thank-you`;
    case "trip / adventure": return `${recipient} to remember a trip or adventure`;
    case "milestone": return `${recipient} to honor a milestone`;
    case "celebration of life": return `${recipient} (Celebration of Life)`;
    case "family memories": return `${recipient} (Family Memories)`;
    case "just because": return `${recipient} (just because)`;
    case "other": return detail ? `${recipient} (${detail})` : recipient;
    // Older and current custom occasions can be stored directly in occasion.
    default: return `${recipient} (${occasion})`;
  }
}
