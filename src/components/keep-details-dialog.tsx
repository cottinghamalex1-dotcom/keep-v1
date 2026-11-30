import * as Dialog from "@radix-ui/react-dialog";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Clock3,
  Film,
  Image,
  Loader2,
  LockKeyhole,
  RotateCcw,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { checkKeepFilmStatus, KeepFilmRender, type RenderResult } from "./keep-film-render";
import type { KeepLibraryItem } from "./keep-library-card";
import {
  loadKeepDetails,
  savedKeepCounts,
  savedKeepFilmSeconds,
  savedKeepMedia,
  savedKeepRecipient,
  type KeepCreationNotes,
  type KeepDetailsRecord,
} from "@/lib/keep-details";
import { countKeepWords, formatKeepTime } from "@/lib/keep-length";
import { engravingFieldDetails, engravingLayout, engravingValues } from "@/lib/keep-card-engraving";
import { keepCheckoutPath } from "@/lib/keep-checkout";
import { isKeepQualityPreview } from "@/lib/keep-quality-preview";
import { publicationRequest } from "@/lib/keep-publish";
import { normalizeCaptionSize } from "../../supabase/functions/keep-render/composition";

const label = (value?: string | null) =>
  value?.trim()
    ? value
        .trim()
        .replace(/_/g, " ")
        .replace(/^./, (c) => c.toUpperCase())
    : undefined;
const percent = (value?: number) =>
  typeof value === "number" && Number.isFinite(value) ? value + "%" : undefined;
const onOff = (value?: boolean) => (value === undefined ? undefined : value ? "On" : "Off");
const seconds = (value?: number) =>
  typeof value === "number" && Number.isFinite(value) ? `${value}s` : undefined;
const dateLabel = (value?: string | null) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(date)
    : undefined;
};

function Row({ name, value }: { name: string; value?: ReactNode }) {
  if (value === undefined || value === null || value === "") return null;
  return (
    <div className="keep-details-row">
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  );
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="keep-details-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}
function Note({ title, children }: { title: string; children?: string | null | undefined }) {
  if (!children?.trim()) return null;
  return (
    <div className="keep-details-note">
      <h4>{title}</h4>
      <p>{children}</p>
    </div>
  );
}
function hasNotes(notes?: KeepCreationNotes) {
  return !!(
    notes?.relationship?.trim() ||
    notes?.occasion_detail?.trim() ||
    notes?.intent?.trim() ||
    notes?.feelings?.length ||
    notes?.interview_summary?.trim() ||
    notes?.message_source ||
    notes?.recording_location ||
    notes?.contributors?.some(
      (c) => c.relationship || c.story?.relationship || c.story?.interviewMode,
    ) ||
    notes?.caption_words_per_cue
  );
}

type FilmState = {
  status: "loading" | "unavailable" | RenderResult["status"];
  previousAvailable?: boolean;
};
function FilmStatus({ keep }: { keep: KeepLibraryItem }) {
  const [film, setFilm] = useState<FilmState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    setFilm({ status: "loading" });
    const check = async () => {
      try {
        const result = await checkKeepFilmStatus(keep.id);
        if (cancelled) return;
        // The recipient resolver can still offer the exact same snapshot's
        // previous renderer version. Do not call a render-start/retry action here.
        let previousAvailable = false;
        if (result.status === "not_started" || result.status === "failed") {
          try {
            const resolved = await publicationRequest({
              action: "resolve",
              token: keep.recipient_token,
            });
            previousAvailable = !!resolved?.project?.renderedVideoUrl;
          } catch {
            /* current job status is still known */
          }
        }
        if (cancelled) return;
        setFilm({ status: result.status, previousAvailable });
        if (result.status === "queued" || result.status === "rendering")
          timer = setTimeout(check, 7000);
      } catch {
        if (!cancelled) setFilm({ status: "unavailable" });
      }
    };
    void check();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [keep.id, keep.recipient_token, attempt]);
  const text =
    film.status === "loading"
      ? "Checking saved film…"
      : film.status === "ready"
        ? "Finished film saved"
        : film.status === "unavailable"
          ? "Status unavailable"
          : film.status === "not_started"
            ? "Current render not started"
            : film.status === "failed"
              ? "Current render needs attention"
              : film.status === "queued"
                ? "Waiting to render"
                : "Rendering your film";
  const Icon =
    film.status === "ready"
      ? Check
      : film.status === "loading" || film.status === "queued" || film.status === "rendering"
        ? Loader2
        : film.status === "failed" || film.status === "unavailable"
          ? CircleAlert
          : Clock3;
  return (
    <div className="keep-details-film">
      <div className="flex items-center gap-3" role="status">
        <span className="keep-details-film-icon">
          <Icon
            className={`size-5 ${Icon === Loader2 ? "animate-spin motion-reduce:animate-none" : ""}`}
            strokeWidth={1.6}
            aria-hidden="true"
          />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{text}</p>
          {film.previousAvailable && (
            <p className="mt-1 text-xs leading-5 text-[#6E5B47]">
              A previously rendered film of this same Keep is available.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          disabled={film.status === "loading"}
          aria-label="Refresh film status"
          className="keep-details-refresh"
        >
          <RotateCcw className="size-4" aria-hidden="true" />
        </button>
      </div>
      <a href={keepCheckoutPath(keep.id)} className="keep-details-film-link">
        Film &amp; card options <ChevronRight className="size-4" aria-hidden="true" />
      </a>
    </div>
  );
}

function KeepDetailsContent({ keep }: { keep: KeepLibraryItem }) {
  const [loaded, setLoaded] = useState<KeepDetailsRecord>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setError(false);
    const timeout = setTimeout(() => controller.abort(), 15000);
    void loadKeepDetails(keep.id, controller.signal)
      .then((result) => {
        if (!cancelled) setLoaded(result);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [keep.id, attempt]);
  const project = loaded?.published_project ?? keep.published_project ?? {};
  const notes = loaded?.notes;
  const people = project.contributors?.filter((c) => c.name?.trim()) ?? [];
  const transcript = project.messageParagraphs?.filter((p) => typeof p === "string") ?? [];
  const counts = savedKeepCounts(project);
  const media = savedKeepMedia(project);
  const filmLength = savedKeepFilmSeconds(project);
  const captionsHidden = project.captionStyle === "None";
  const mix = project.audioMix;
  const engraving = engravingValues(project.cardEngraving ?? [], project.cardEngravingLayout);
  const sender = engraving.from.replace(/^FROM\s+/i, "").trim();
  return (
    <>
      <div className="keep-details-hero">
        <div className="keep-details-kicker">
          <LockKeyhole className="size-3.5" aria-hidden="true" /> Your private creation record
        </div>
        <Dialog.Title>Details</Dialog.Title>
        <Dialog.Description>Every choice that made this Keep yours.</Dialog.Description>
        <div className="keep-details-recipient">
          <p>For {savedKeepRecipient(keep, project)}</p>
          <span>{project.occasion || keep.occasion || "A personal Keep"}</span>
        </div>
        <div className="keep-details-stats" aria-label="Keep at a glance">
          <div>
            <Clock3 aria-hidden="true" className="size-4" />
            <strong>{filmLength === undefined ? "—" : formatKeepTime(filmLength)}</strong>
            <span>Approx. film length</span>
          </div>
          <div>
            <Image aria-hidden="true" className="size-4" />
            <strong>{counts?.photos ?? "—"}</strong>
            <span>Photos</span>
          </div>
          <div>
            <Film aria-hidden="true" className="size-4" />
            <strong>{counts?.videos ?? "—"}</strong>
            <span>Video clips</span>
          </div>
        </div>
      </div>
      <div className="keep-details-body">
        <Section title="The story">
          <dl>
            <Row name="Created" value={dateLabel(keep.created_at)} />
            <Row name="Published" value={dateLabel(keep.published_at)} />
            <Row name="Occasion" value={project.occasion || keep.occasion} />
            <Row
              name="Creation"
              value={
                project.voiceMode === "together"
                  ? "Collaborative Keep"
                  : project.voiceMode === "solo"
                    ? "Solo Keep"
                    : undefined
              }
            />
          </dl>
          <Note title="Opening dedication">{project.openingMessage}</Note>
          <Note title="Closing words">{project.closingLine}</Note>
        </Section>
        <Section title="The people behind it">
          {people.length && project.voiceMode !== "solo" ? (
            <ol className="keep-details-people">
              {people.map((person) => (
                <li key={person.id}>
                  <span aria-hidden="true">{person.name.trim().slice(0, 1).toUpperCase()}</span>
                  <div>
                    <p>{person.name}</p>
                    <small>Contributor</small>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <dl>
              <Row
                name="Voices"
                value={project.voiceMode === "solo" ? "One voice" : "Contributor details not saved"}
              />
              <Row name="Card sender" value={sender} />
            </dl>
          )}
          {people.length > 0 && project.voiceMode !== "solo" && (
            <p className="keep-details-subtle">{people.length} contributors in the saved film.</p>
          )}
        </Section>
        <Section title="The heart behind it">
          <p className="keep-details-subtle">
            From your latest saved creation notes. These may differ if you have edited since
            publishing.
          </p>
          {error ? (
            <div className="keep-details-notice">
              <p>
                Creation notes couldn’t be loaded. The saved film details are still available below.
              </p>
              <button type="button" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </button>
            </div>
          ) : !loaded ? (
            <p role="status" className="keep-details-subtle">
              Loading private creation notes…
            </p>
          ) : !hasNotes(notes) ? (
            <p className="keep-details-subtle">No creation notes were saved for this Keep.</p>
          ) : (
            <>
              <dl>
                <Row name="Relationship" value={notes?.relationship} />
                <Row name="Recording" value={label(notes?.recording_location)} />
                <Row name="Words per caption" value={notes?.caption_words_per_cue ?? undefined} />
                <Row
                  name="Writing approach"
                  value={
                    notes?.collaborative
                      ? "Contributors shared their own stories"
                      : notes?.message_source === "ai"
                        ? "Guided questions"
                        : notes?.message_source === "own"
                          ? "Written in your own words"
                          : undefined
                  }
                />
              </dl>
              <Note title="What the occasion meant">{notes?.occasion_detail}</Note>
              <Note title="Why you made it">{notes?.intent}</Note>
              {!!notes?.feelings?.length && (
                <div className="keep-details-note">
                  <h4>How you wanted them to feel</h4>
                  <div className="keep-details-feelings">
                    {notes.feelings
                      .filter((f) => f.trim())
                      .map((feeling, i) => (
                        <span key={i}>{feeling}</span>
                      ))}
                  </div>
                </div>
              )}
              <Note title="Story summary">{notes?.interview_summary}</Note>
              {notes?.contributors?.some(
                (c) => c.relationship || c.story?.relationship || c.story?.interviewMode,
              ) && (
                <dl>
                  {notes.contributors
                    .filter((c) => c.name?.trim())
                    .map((c) => (
                      <Row
                        key={c.id}
                        name={c.name}
                        value={[
                          c.story?.relationship || c.relationship,
                          c.story?.interviewMode === "guided"
                            ? "Guided questions"
                            : c.story?.interviewMode === "written"
                              ? "Own words"
                              : undefined,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      />
                    ))}
                </dl>
              )}
            </>
          )}
        </Section>
        <Section title="The words you kept">
          {transcript.some((p) => p.trim()) ? (
            <>
              <p className="keep-details-subtle">
                {countKeepWords(transcript.join(" "))} words ·{" "}
                {transcript.filter((p) => p.trim()).length} paragraphs
              </p>
              <div className="keep-details-transcript">
                {transcript.map((paragraph, index) => {
                  const speaker =
                    project.voiceMode === "together"
                      ? people.find((p) => p.id === project.paragraphSpeakers?.[index])
                      : undefined;
                  return paragraph.trim() ? (
                    <div key={index}>
                      {speaker && <h4>{speaker.name}</h4>}
                      <p>{paragraph}</p>
                    </div>
                  ) : null;
                })}
              </div>
            </>
          ) : (
            <p className="keep-details-subtle">No transcript is available in this saved version.</p>
          )}
        </Section>
        <Section title="Photos & videos">
          {counts ? (
            <>
              <dl>
                <Row name="Photos" value={counts.photos} />
                <Row name="Video clips" value={counts.videos} />
                <Row name="Selfie clips" value={counts.selfies} />
                <Row name="Sample moments" value={counts.samples || undefined} />
              </dl>
              {!!media?.length && (
                <details className="keep-details-moments">
                  <summary>
                    Individual moment edits <ChevronDown className="size-4" aria-hidden="true" />
                  </summary>
                  <ol>
                    {media.map((m, i) => (
                      <li key={m.id ?? i}>
                        <strong>
                          {i + 1}.{" "}
                          {m.isSelfie ? "Selfie clip" : m.kind === "image" ? "Photo" : "Video clip"}
                          {m.source === "sample" ? " · Sample" : ""}
                        </strong>
                        <dl>
                          <Row name="Display duration" value={seconds(m.displayDurationSec)} />
                          <Row name="Trim start" value={seconds(m.videoStartSec)} />
                          <Row name="Trim length" value={seconds(m.videoEndSec !== undefined ? m.videoEndSec - (m.videoStartSec ?? 0) : m.videoDurationSec)} />
                          <Row
                            name="Zoom"
                            value={m.zoom != null ? `${Math.round(m.zoom * 100)}%` : undefined}
                          />
                          <Row
                            name="Framing"
                            value={
                              m.focusX != null && m.focusY != null
                                ? `${Math.round(m.focusX)}% horizontal · ${Math.round(m.focusY)}% vertical`
                                : undefined
                            }
                          />
                          <Row name="Motion" value={label(m.motion)} />
                          <Row name="Transition" value={label(m.transition)} />
                          <Row name="Selfie placement" value={label(m.selfieRole)} />
                        </dl>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </>
          ) : (
            <p className="keep-details-subtle">
              Moment counts are unavailable for this saved version.
            </p>
          )}
        </Section>
        <Section title="The creative finishing touches">
          <h4 className="keep-details-subheading">Voice &amp; music</h4>
          <dl>
            <Row
              name="Narration length"
              value={
                project.voiceDuration && project.voiceDuration > 0
                  ? formatKeepTime(project.voiceDuration)
                  : undefined
              }
            />
            <Row
              name="Voice effect"
              value={label(mix?.voiceTone) ?? (project.voiceDuration ? "Natural" : undefined)}
            />
            <Row name="Soundtrack" value={project.musicMood} />
            <Row name="Voice volume" value={percent(project.voiceVolume)} />
            <Row name="Music volume" value={percent(project.musicVolume)} />
            <Row name="Voice muted" value={onOff(mix?.voiceMuted)} />
            <Row name="Music muted" value={onOff(mix?.musicMuted)} />
            <Row name="Lower music under voice" value={onOff(mix?.ducking)} />
            <Row name="Fade in" value={seconds(mix?.fadeIn)} />
            <Row name="Fade out" value={seconds(mix?.fadeOut)} />
            <Row name="Balance" value={project.voiceMusicBalance} />
          </dl>
          <h4 className="keep-details-subheading mt-5">Captions &amp; film look</h4>
          <dl>
            <Row name="Film style" value={project.visualStyle} />
            <Row name="Caption style" value={captionsHidden ? "Hidden" : project.captionStyle} />
            {!captionsHidden && project.captionStyle && (
              <>
                <Row name="Caption position" value={label(project.captionPosition ?? "bottom")} />
                <Row
                  name="Caption size"
                  value={percent(normalizeCaptionSize(project.captionSize))}
                />
                <Row name="Maximum lines" value={project.captionLines ?? 2} />
                <Row name="Caption segments" value={project.captionCues?.length} />
              </>
            )}
          </dl>
          {!project.captionStyle && !project.visualStyle && !project.musicMood && (
            <p className="keep-details-subtle">
              Creative settings are unavailable for this saved version.
            </p>
          )}
        </Section>
        <Section title="Your Keep card">
          <dl>
            {engravingLayout(project.cardEngravingLayout).order.map((field) => (
              <Row
                key={field}
                name={engravingFieldDetails[field].label}
                value={engraving[field].trim()}
              />
            ))}
            <Row name="Opening message on card" value={onOff(project.engraveOpeningMessage)} />
          </dl>
          {!project.cardEngraving?.some((s) => s.trim()) &&
            !project.cardEngravingLayout?.title?.trim() &&
            !project.engraveOpeningMessage && (
              <p className="keep-details-subtle">No personalized engraving text is saved.</p>
            )}
          <p className="keep-details-subtle">
            Saved engraving preferences, not a confirmation of purchase or shipment.
          </p>
        </Section>
        <Section title="Finished film">
          {isKeepQualityPreview() && project.musicMood ? <>
            <p className="keep-details-subtle">Test the improved film in the sandbox. Your existing published video stays untouched.</p>
            <KeepFilmRender keepId={keep.id} musicMood={project.musicMood} musicMuted={project.audioMix?.musicMuted ?? false}/>
          </> : <FilmStatus keep={keep} />}
        </Section>
      </div>
    </>
  );
}

export function KeepDetailsDialog({ keep }: { keep: KeepLibraryItem }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button type="button" className="keep-library-more-option">
          <span className="keep-library-more-icon" aria-hidden="true">
            <BookOpen className="size-4" strokeWidth={1.7} />
          </span>
          <span className="keep-library-more-label">Details</span>
          <ChevronRight className="keep-library-more-arrow" aria-hidden="true" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[200] bg-[#171311]/65 backdrop-blur-[5px]" />
        <Dialog.Content className="keep-details-dialog">
          <Dialog.Close className="keep-details-close" aria-label="Close details">
            <X className="size-5" strokeWidth={1.7} />
          </Dialog.Close>
          <div className="keep-details-scroll">
            <KeepDetailsContent key={keep.id} keep={keep} />
          </div>
          <div className="keep-details-footer">
            <Dialog.Close asChild>
              <button type="button" className="keep-home-create-cta keep-library-view-button">
                <span className="keep-library-view-button__content">Back to your Keeps</span>
              </button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
