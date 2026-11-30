import { KeepRecipientExperience } from "@/components/keep-recipient-experience";
import { coverPhotos, selectedKeepCover } from "@/lib/keep-cover-photo";
import { recipientVoiceMix } from "@/lib/keep-voice-profiles";
import type { PublishedProject } from "@/lib/keep-publish";

/** Recipients and contributors see the same authored Keep. Only the recipient
 * route supplies a first-experience callback. */
export function KeepPublishedExperience({project,experienceKey,onFirstExperience,recipientPreview=false,onRefreshMedia}:{project:PublishedProject;experienceKey:string;onFirstExperience?:()=>void;recipientPreview?:boolean;onRefreshMedia?:()=>void}) {
  const cover = selectedKeepCover(coverPhotos(project.memories), project.coverPhotoId);
  const readMedia=project.readMemoryOrder.map(id=>project.memories.find(m=>m.id===id)).filter((m):m is PublishedProject['memories'][number]=>!!m);
  for(const m of project.memories) if(!readMedia.some(x=>x.id===m.id))readMedia.push(m);
  const speakers = project.voiceMode === 'together' ? (project.contributors ?? []).map(c=>c.name.trim()).filter(Boolean) : [];
  return <KeepRecipientExperience key={experienceKey} name={project.recipientName} from={speakers.length ? speakers.join(' & ') : (project.cardEngraving[1]||'').replace(/^FROM\s+/i,'')} year={project.cardEngraving[2]||''} speakerNames={project.voiceMode === 'together' ? (project.paragraphSpeakers ?? []).map(id => (project.contributors ?? []).find(c => c.id === id)?.name || '') : undefined}
    paragraphSpeakers={project.voiceMode === 'together' ? project.paragraphSpeakers : undefined}
    speakerHandoffs={project.voiceMode === 'together' ? project.speakerHandoffs : undefined}
    coverPhotoUrl={cover?.url} coverPhotoIndex={cover ? project.memories.findIndex(moment => moment.id === cover.id) : undefined} subtitle={project.occasion} openingMessage={project.openingMessage} closingLine={project.closingLine} media={project.memories} readMedia={readMedia} audioUrl={project.voiceUrl} renderedVideoUrl={project.renderedVideoUrl} preferOnline onRefreshMedia={onRefreshMedia} audioDuration={project.voiceDuration}
    messageParagraphs={project.messageParagraphs} style={project.visualStyle} captions={project.captionStyle} lines={project.captionCues.map(c=>c.text)} captionCues={project.captionCues}
    musicMood={project.musicMood} voiceMusicBalance={project.voiceMusicBalance} voiceVolume={project.voiceVolume} musicVolume={project.musicVolume}
    captionPosition={project.captionPosition} captionLines={project.captionLines} captionSize={project.captionSize} audioMix={recipientVoiceMix(project.audioMix)} persistVisit={!!onFirstExperience && !recipientPreview} {...(onFirstExperience || recipientPreview ? {visitId: experienceKey} : {})} {...(onFirstExperience?{onFirstExperience}:{})} />;
}
