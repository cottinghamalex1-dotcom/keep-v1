import type { EmailState } from "./policy.ts";

export const MAX_READY_EMAILS = 10;
export function parseReadyEmails(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > MAX_READY_EMAILS) return null;
  const emails = value.map(v => typeof v === "string" ? v.trim().toLowerCase() : "");
  if (emails.some(v => v.length > 254 || !/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(v))) return null;
  return [...new Set(emails)];
}
export function readyNotificationLocked(state: EmailState) {
  return ["sending","sent","unknown"].includes(state);
}
export function shouldNotifyFirstOpen(enabledAt: string | null, experiencedAt: string, state: EmailState) {
  return !!enabledAt && Date.parse(experiencedAt) >= Date.parse(enabledAt) && !readyNotificationLocked(state);
}
export const readyEmail = () => ({
  subject: "Your Keep is ready",
  text: "The Keep you helped create is finished. Thank you for being part of something meaningful. The creator will share the gift when the time is right.\n\nSome things are worth keeping.\nKeep",
});
export const firstOpenEmail = () => ({
  subject: "Your Keep has been experienced",
  text: "A little moment worth celebrating: someone opened your gift and began experiencing the Keep you created.\n\nSee your gift activity in My Keeps: https://app.mykeepcard.com/my-keeps\n\nSome things are worth keeping.\nKeep",
});
