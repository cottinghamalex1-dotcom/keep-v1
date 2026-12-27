import type { ReactNode } from "react";
import { KeepContributorFinishedDetails } from "./keep-contributor-finished-details";
import { KeepRecipientExperience } from "@/components/keep-recipient-experience";
import { coverPhotos, selectedKeepCover } from "@/lib/keep-cover-photo";
import { recipientVoiceMix } from "@/lib/keep-voice-profiles";
import { authoredKeepSender } from "../../supabase/functions/keep-publish/sender";
import { engravingValues } from "@/lib/keep-card-engraving";
import type { PublishedProject } from "@/lib/keep-publish";

/** Recipients and contributors see the same authored Keep. Only the recipient
 * route supplies a first-experience callback. */
export function KeepPublishedExperience({project,experienceKey,onFirstExperience,recipientPreview=false,onRefreshMedia,contributor,recipientProtection,recipientVault,onReturnFromProductionPreview}:{project:PublishedProject;onReturnFromProductionPreview?:()=>void;recipientProtection?:ReactNode;recipientVault?:ReactNode;experienceKey:string;onFirstExperience?:()=>void;recipientPreview?:boolean;onRefreshMedia?:()=>void;contributor?:{name:string;cardVariant?:"basic"|"signature"|undefined}}) {
  const cover = selectedKeepCover(coverPhotos(project.memories), project.coverPhotoId);
  const readMedia=project.readMemoryOrder.map(id=>project.memories.find(m=>m.id===id)).filter((m):m is PublishedProject['memories'][number]=>!!m);
  for(const m of project.memories) if(!readMedia.some(x=>x.id===m.id))readMedia.push(m);
  const sender = authoredKeepSender(project);
  const card = engravingValues(project.cardEngraving, project.cardEngravingLayout);
  const cardRecipient = card.to.trim().replace(/^TO\s+/i, "").trim();
  const coverDetails = {
    // Keep the creator's natural name casing unless the card uses a different addressee.
    recipient: cardRecipient && cardRecipient.toLowerCase() !== project.recipientName.trim().toLowerCase() ? cardRecipient : project.recipientName,
    title: card.title,
    occasion: project.occasion,
    from: card.from.trim().replace(/^FROM(?:\s+|$)/i, "").trim() || sender,
    date: card.date,
  };
  return <KeepRecipientExperience {...(contributor?{contributorName:contributor.name,contributorDetails:<KeepContributorFinishedDetails project={project} cardVariant={contributor.cardVariant}/>}:{})} coverDetails={coverDetails} recipientProtection={recipientProtection} recipientVault={recipientVault} key={experienceKey} name={project.recipientName} from={sender} year={project.cardEngraving[2]||''} speakerNames={project.voiceMode === 'together' ? (project.paragraphSpeakers ?? []).map(id => (project.contributors ?? []).find(c => c.id === id)?.name || '') : undefined}
    paragraphSpeakers={project.voiceMode === 'together' ? project.paragraphSpeakers : undefined}
    speakerHandoffs={project.voiceMode === 'together' ? project.speakerHandoffs : undefined}
    coverPhotoUrl={cover?.url} coverPhotoIndex={cover ? project.memories.findIndex(moment => moment.id === cover.id) : undefined} subtitle={project.occasion} openingMessage={project.openingMessage} closingLine={project.closingLine} media={project.memories} readMedia={readMedia} audioUrl={project.voiceUrl} renderedVideoUrl={onReturnFromProductionPreview ? undefined : project.renderedVideoUrl} preferOnline onRefreshMedia={onRefreshMedia} audioDuration={project.voiceDuration}
    messageParagraphs={project.messageParagraphs} style={project.visualStyle} captions={project.captionStyle} lines={project.captionCues.map(c=>c.text)} captionCues={project.captionCues}
    musicMood={project.musicMood} voiceMusicBalance={project.voiceMusicBalance} voiceVolume={project.voiceVolume} musicVolume={project.musicVolume}
    captionPosition={project.captionPosition} captionLines={project.captionLines} captionSize={project.captionSize} audioMix={recipientVoiceMix(project.audioMix)} persistVisit={!onReturnFromProductionPreview && !contributor && !!onFirstExperience && !recipientPreview} {...(onReturnFromProductionPreview ? {creatorPreview:true,productionReviewPreview:true,onCreatorExit:onReturnFromProductionPreview,onCreatorContinue:onReturnFromProductionPreview} : {})} {...(!contributor && (onFirstExperience || recipientPreview) ? {visitId: experienceKey} : {})} {...(!contributor && onFirstExperience?{onFirstExperience}:{})} />;
}
