import { activeKeepSession } from "./keep-cloud";
import type { KeepProject, MediaItem } from "./keep-project";
import type { KeepLibraryItem } from "@/components/keep-library-card";
import {
  KEEP_MUSIC_TAIL_SECONDS,
  keepOpeningLeadSeconds,
} from "../../supabase/functions/keep-render/composition";

type SavedMoment = Partial<
  Pick<
    MediaItem,
    | "id"
    | "source"
    | "kind"
    | "isSelfie"
    | "selfieRole"
    | "displayDurationSec"
    | "videoStartSec"
    | "videoDurationSec"
    | "videoEndSec"
    | "focusX"
    | "focusY"
    | "zoom"
    | "motion"
    | "transition"
  >
>;
export type KeepDetailsProject = Partial<
  Pick<
    KeepProject,
    | "recipientName"
    | "openingMessage"
    | "closingLine"
    | "occasion"
    | "messageParagraphs"
    | "paragraphSpeakers"
    | "cardEngraving"
    | "cardEngravingLayout"
    | "engraveOpeningMessage"
    | "musicMood"
    | "voiceMusicBalance"
    | "voiceVolume"
    | "musicVolume"
    | "captionStyle"
    | "captionPosition"
    | "captionLines"
    | "captionSize"
    | "captionCues"
    | "visualStyle"
  >
> & {
  voiceMode?: string;
  contributors?: { id: string; name: string }[];
  voiceDuration?: number;
  audioMix?: Partial<NonNullable<KeepProject["audioMix"]>>;
  memories?: SavedMoment[];
};

export type KeepCreationNotes = {
  relationship?: string | null;
  occasion_detail?: string | null;
  intent?: string | null;
  feelings?: string[] | null;
  interview_summary?: string | null;
  message_source?: KeepProject["messageSource"];
  recording_location?: string | null;
  collaborative?: boolean | null;
  caption_words_per_cue?: number | null;
  contributors?:
    | {
        id: string;
        name: string;
        relationship?: string | undefined;
        story?: { relationship?: string | undefined; interviewMode?: string };
      }[]
    | null
    | undefined;
};
export type KeepDetailsRecord = {
  published_project?: KeepDetailsProject | null | undefined;
  notes: KeepCreationNotes;
};

const endpoint = "https://lwkzhpwugtosbidxvdcr.supabase.co";
const publicKey = "sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";

/** Creation notes live in the private editable snapshot, never the recipient manifest.
 * Load only this Keep, on demand, with the signed-in owner's own credentials. */
export async function loadKeepDetails(
  keepId: string,
  signal: AbortSignal,
): Promise<KeepDetailsRecord> {
  const session = await activeKeepSession();
  if (!session) throw new Error("Sign in to view your saved creation notes.");
  const params = new URLSearchParams({
    select: [
      "published_project",
      "relationship:draft_project->>relationship",
      "occasion_detail:draft_project->>occasionDetail",
      "intent:draft_project->>intent",
      "feelings:draft_project->recipientFeelings",
      "interview_summary:draft_project->>interviewSummary",
      "message_source:draft_project->>messageSource",
      "recording_location:draft_project->>voiceRecordingLocation",
      "collaborative:draft_project->collaborativeCreative",
      "caption_words_per_cue:draft_project->captionWordsPerCue",
      "contributors:draft_project->contributors",
    ].join(","),
    id: "eq." + keepId,
    owner_id: "eq." + session.user.id,
    status: "eq.ready",
    published_at: "not.is.null",
    limit: "1",
  });
  const res = await fetch(endpoint + "/rest/v1/keeps?" + params, {
    signal,
    cache: "no-store",
    headers: { apikey: publicKey, Authorization: "Bearer " + session.access_token },
  });
  if (!res.ok) throw new Error("Couldn't load your saved creation notes.");
  const rows = (await res.json()) as (KeepCreationNotes & {
    published_project?: KeepDetailsProject | null | undefined;
  })[];
  if (!rows[0]) throw new Error("This Keep is no longer available in your account.");
  const { published_project, contributors, ...notes } = rows[0];
  // Discard interview answers and other contributor draft fields: this is a summary, not a raw data dump.
  return {
    published_project,
    notes: {
      ...notes,
      contributors: contributors?.map(({ id, name, relationship, story }) => ({
        id,
        name,
        ...(relationship ? { relationship } : {}),
        ...(story
          ? {
              story: {
                ...(story.relationship ? { relationship: story.relationship } : {}),
                ...(story.interviewMode ? { interviewMode: story.interviewMode } : {}),
              },
            }
          : {}),
      })),
    },
  };
}

export function savedKeepMedia(project: KeepDetailsProject) {
  if (!Array.isArray(project.memories)) return undefined;
  return project.memories.filter(
    (moment) => moment.source !== "text" && (moment.kind === "image" || moment.kind === "video"),
  );
}
export function savedKeepCounts(project: KeepDetailsProject) {
  const media = savedKeepMedia(project);
  if (!media) return undefined;
  return {
    photos: media.filter((m) => m.kind === "image").length,
    videos: media.filter((m) => m.kind === "video").length,
    selfies: media.filter((m) => m.kind === "video" && m.isSelfie).length,
    samples: media.filter((m) => m.source === "sample").length,
  };
}
export function savedKeepFilmSeconds(project: KeepDetailsProject) {
  return typeof project.voiceDuration === "number" &&
    Number.isFinite(project.voiceDuration) &&
    project.voiceDuration > 0
    ? keepOpeningLeadSeconds(project.openingMessage, true) +
        project.voiceDuration +
        KEEP_MUSIC_TAIL_SECONDS
    : undefined;
}
export function savedKeepRecipient(keep: KeepLibraryItem, project: KeepDetailsProject) {
  return project.recipientName?.trim() || keep.recipient_name?.trim() || "Someone special";
}
