import type { KeepProject, MediaItem } from "./keep-project";

export type HelpStage =
  | "getting-started"
  | "interview"
  | "writing"
  | "message"
  | "recording"
  | "photos"
  | "framing"
  | "editing"
  | "collaboration"
  | "preview"
  | "final-touches"
  | "saving"
  | "checkout";
export const helpStageLabels: Record<HelpStage, string> = {
  "getting-started": "Getting started",
  interview: "Guided questions",
  writing: "Writing your message",
  message: "Reviewing your words",
  recording: "Recording your voice",
  photos: "Adding photos & videos",
  framing: "Positioning photos",
  editing: "Creative editing",
  collaboration: "Creating together",
  preview: "Previewing your Keep",
  "final-touches": "Final touches",
  saving: "Saving your Keep",
  checkout: "Card & checkout",
};
export function creativeHelpStage(screen: string): HelpStage {
  if (screen === "interview") return "interview";
  if (screen === "write" || screen === "intent") return "writing";
  if (screen === "message" || screen === "summary" || screen === "messageGenerating")
    return "message";
  if (["recordPrep", "record", "groupRecord", "recorded"].includes(screen)) return "recording";
  if (screen === "memories") return "photos";
  if (screen === "framing") return "framing";
  if (["editor", "storyStyle", "generating"].includes(screen)) return "editing";
  if (["voices", "collaboration", "remoteInvite"].includes(screen)) return "collaboration";
  if (["preview", "recipientPreview", "recipientReveal"].includes(screen)) return "preview";
  if (screen === "card") return "final-touches";
  if (screen === "success") return "checkout";
  return "getting-started";
}

/** Prompts and examples are intentionally generic, never fabricated memories. */
export function interviewInspiration(question = "", occasion = "") {
  const context = (question + " " + occasion).toLowerCase();
  if (/future|hope|wish|birthday|graduat/.test(context))
    return {
      simpler: "What do you hope they always know about themselves?",
      example:
        "I hope you always know how proud I am of you, not just for what you do, but for who you are.",
      alternate: "What is one quality you celebrate in them today?",
    };
  if (/thank|appreciat|grateful|support/.test(context))
    return {
      simpler: "What do they do that makes your life better?",
      example: "I don't always say it, but the way you show up for me means more than you know.",
      alternate: "What would you love to thank them for?",
    };
  if (/moment|time|remember|memory|story/.test(question.toLowerCase()))
    return {
      simpler: "Think of an ordinary moment with them that made you smile. What happened?",
      example:
        "Even the little things, like laughing together over something silly, remind me how much I love being around you.",
      alternate: "What do you admire about the way they live or care for others?",
    };
  return {
    simpler: "What do you love or admire most about them?",
    example:
      "One of the things I love most about you is how you make the people around you feel cared for.",
    alternate: "If you could tell them one thing from your heart today, what would it be?",
  };
}

export function alternateHelpQuestion(question: string, occasion = "", previousQuestions: readonly string[] = []) {
  const normalize = (text: string) => text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
  const used = new Set([question, ...previousQuestions].map(normalize));
  const options = [
    interviewInspiration(question, occasion).alternate,
    "What is something about them you never want them to doubt?",
    "What do you appreciate about who they are?",
    "What do you most want to thank them for?",
    "What have they taught you about what matters in life?",
    "What do you want them to hear from you today?",
    "What do you admire about how they show up for others?",
    "How has knowing them changed what matters to you?",
    "What do you hope they carry with them from these words?",
    "What would you like to celebrate about them today?",
  ];
  return options.find(option => !used.has(normalize(option))) ?? question;
}

/** Only reversible presentation settings and missing scene defaults change.
 * Never replace words, recordings, sources, crops, manual timing or contributor approvals. */
export function beautifulKeepSettings(project: KeepProject): Partial<KeepProject> {
  const context = [project.occasion, ...(project.recipientFeelings ?? [])].join(" ").toLowerCase();
  const joyful = /birth|graduat|joy|celebrat|proud|wedding/.test(context);
  const reflective = /loss|memorial|grief|sympathy|farewell|remembrance/.test(context);
  const romantic = /anniversary|romantic|valentine/.test(context);
  const polish = (media: MediaItem[]) =>
    media.map((item, i) =>
      item.isSelfie || item.kind === "video"
        ? item
        : {
            ...item,
            motion: item.motion ?? ((i % 2 === 0 ? "in" : "out") as "in" | "out"),
            transition: item.transition ?? "dissolve",
          },
    );
  return {
    musicMood: reflective
      ? "Reflective"
      : romantic
        ? "Romantic"
        : joyful
          ? "Joyful"
          : "Warm + Nostalgic",
    visualStyle: joyful && !reflective ? "Natural" : "Warm",
    captionStyle: "Reel",
    // Keep existing audio levels, mute preferences and fade timing intact.
    audioMix: {
      voiceMuted: false,
      musicMuted: false,
      fadeIn: 2.5,
      fadeOut: 3,
      ducking: true,
      ...project.audioMix,
      voiceTone: "natural",
    },
    memories: polish(project.memories),
    ...(project.selfieBaseMedia ? { selfieBaseMedia: polish(project.selfieBaseMedia) } : {}),
  };
}

export function supportDescription(
  message: string,
  stage: HelpStage,
  mode: string,
  issue: string,
  include: boolean,
) {
  // Only fixed, non-personal categories are passed by callers, never URLs or raw errors.
  return (
    message.trim() +
    (include
      ? `\n\nCreative step: ${helpStageLabels[stage]}\nCreation mode: ${mode}\nIssue category: ${issue || "General guidance"}`
      : "")
  );
}
