import { z } from 'npm:zod@3.25.76';
const text = (max: number) => z.string().max(max);
const number = (min: number,max: number) => z.number().finite().min(min).max(max);
export const manifestSchema = z.object({
  sourceFingerprint: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  keepOrder: z.object({ tier:z.enum(['basic','signature','deluxe']), extraCards:z.number().int().min(0).max(10000),
    extraCardStyle:z.enum(['classic','engraved']), engravingUpgrade:z.boolean(), pricingVersion:z.string().optional() }).optional(),
  recipientName: text(100).min(1), openingMessage: text(160).optional().default(''), closingLine: text(90).optional().default(''), engraveOpeningMessage: z.boolean().optional().default(false), occasion: text(100),
  messageParagraphs: z.array(text(10000)).min(1).max(100),
  voiceMode: z.enum(['solo','together']).optional(),
  contributors: z.array(z.object({id:text(100),name:text(60)})).optional(),
  paragraphSpeakers: z.array(text(100)).max(100).optional(),
  // Optional recording-clock boundaries; older published manifests remain valid.
  speakerHandoffs: z.array(number(0.001,7200)).max(99)
    .refine(times => times.every((t,i) => i === 0 || t > times[i-1]!)).optional(),
  // Separate digital sender attribution; optional for legacy snapshots.
  senderName: text(100).optional(),
  cardEngraving: z.array(text(100)).max(3),
  cardEngravingLayout: z.object({
    title: text(100),
    order: z.array(z.enum(['title','to','from','date'])).length(4).refine(order=>new Set(order).size===4),
  }).optional(),
  readMemoryOrder:z.array(text(100)).max(300),
  memories:z.array(z.object({
    id:text(100), kind:z.enum(['image','video']), source:z.enum(['upload','sample','text']), storagePath:text(300),
    displayDurationSec:number(0.01,7200).optional(), videoStartSec:number(0,7200).optional(), videoEndSec:number(0,7200).optional(), videoDurationSec:number(0,7200).optional(), isSelfie:z.boolean().optional(), selfieRole:z.enum(["full","intro","outro"]).optional(), focusX:number(0,100).optional(), focusY:number(0,100).optional(), zoom:number(1,4).optional(),
    motion:z.enum(['in','out','left','right']).optional(), transition:z.enum(['fade','dissolve','cut']).optional(),
  }).refine(m=>m.videoEndSec===undefined || (m.kind==="video" && m.videoEndSec>(m.videoStartSec??0)), "Invalid video trim")).min(1).max(300),
  voicePath:text(300), renderVoicePath:text(300).optional(), voiceDuration:number(0.01,7200), musicMood:text(100), voiceMusicBalance:text(40),
  voiceVolume:number(0,100).default(60), musicVolume:number(0,100).default(60),
  audioMix:z.object({voiceMuted:z.boolean(),musicMuted:z.boolean(),fadeIn:number(0,30),fadeOut:number(0,30),ducking:z.boolean(),voiceTone:z.enum(['natural','warm','clear','studio','soft','vintage','radio','dreamscape']).optional(),voiceTreatmentVersion:z.union([z.literal(1),z.literal(2)]).optional()}).optional(),
  captionStyle:text(40), visualStyle:text(40), captionPosition:z.enum(['top','middle','bottom']).optional(), captionLines:number(1,3).optional(), captionSize:number(50,150).int().optional(),
  captionCues:z.array(z.object({text:text(2000),start:number(0,7200),end:number(0,7200)}).refine(c=>c.end>=c.start)).max(10000),
});
export function ownedPaths(project:z.infer<typeof manifestSchema>,owner:string,id:string) {
  const prefix=`${owner}/publications/${id}/`;
  const paths=[...project.memories.map(m=>m.storagePath),project.voicePath,...(project.renderVoicePath?[project.renderVoicePath]:[])];
  if(paths.some(path=>!path.startsWith(prefix)||!/^[-a-zA-Z0-9/]+$/.test(path)||path.slice(prefix.length).split('/').length!==2)) throw new Error('Invalid media path');
  return [...new Set(paths)];
}

// A cover is presentation metadata only. A removed or non-photo ID falls back
// to the first published photo on the client; never change the film manifest.
export function publishedCoverPhotoId(memories: {id: string; kind: string}[], id: unknown): string | null {
  return typeof id === 'string' && memories.some(m => m.kind === 'image' && m.id === id) ? id : null;
}
