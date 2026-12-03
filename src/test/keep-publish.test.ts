import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { orderedEngravingLines, type CardEngravingLayout } from '@/lib/keep-card-engraving';
import { newProject } from '@/lib/keep-project';
import { publishKeep, publicationSettings, publicationFingerprint, viewingLink, markPendingPublication, clearPendingPublication } from '@/lib/keep-publish';
import { activeKeepSession } from '@/lib/keep-cloud';
import { getBlob } from '@/lib/keep-media-store';
import { renderKeepVoice } from '@/lib/keep-voice-render';
import { KEEP_VOICE_CHOICES } from '@/lib/keep-voice-profiles';
import { speakerHandoffsFromParts } from '@/lib/keep-collaborative-audio';
import { accountSenderFirstName, authoredKeepSender } from '../../supabase/functions/keep-publish/sender';
import { manifestSchema, ownedPaths } from '../../supabase/functions/keep-publish/schema';
vi.mock('@/lib/keep-voice-render',()=>({renderKeepVoice:vi.fn()}));
vi.mock('@/lib/keep-cloud',()=>({activeKeepSession:vi.fn()}));
vi.mock('@/lib/keep-media-store',()=>({getBlob:vi.fn()}));
const owner='00000000-0000-4000-8000-000000000001';
const id='00000000-0000-4000-8000-000000000002';
const project=()=>({...newProject(),active:true,recipientName:'Test recipient',messageParagraphs:['A real message'],finalVoiceRecording:{audioId:'voice',durationSec:10,demo:false},memories:[{id:'photo',kind:'image' as const,source:'upload' as const,url:'blob:local-only',persisted:true}],interviewAnswers:[{questionIndex:0,question:'Private question',transcript:'Private answer'}]});
afterEach(()=>vi.unstubAllGlobals());
beforeEach(()=>{vi.resetAllMocks();vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('fetch',vi.fn());vi.mocked(activeKeepSession).mockResolvedValue({access_token:'test-token',refresh_token:'refresh',user:{id:owner}});vi.mocked(getBlob).mockResolvedValue(new Blob(['test'],{type:'audio/wav'}));vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({keepId:id,token:'permanent'}),{status:200}));});
describe('Publishing a Keep',()=>{
 it('uploads all media before publishing and excludes private interview and local URLs',async()=>{
   const requests: {url:string;options:RequestInit}[]=[];
   vi.mocked(fetch).mockImplementation(async(url,options)=>{requests.push({url:String(url),options:options!});return new Response(JSON.stringify({keepId:id,token:'permanent'}));});
   const result=await publishKeep(project(),id,()=>{});
   expect(result.token).toBe('permanent');expect(requests).toHaveLength(3);
   expect(requests[0]!.url).toContain(`/keep-media/${owner}/publications/${id}/`);
   expect(requests[1]!.url).toMatch(/\/voice$/);
   const body=JSON.parse(requests[2]!.options.body as string);
   expect(body.keepId).toBe(id);expect(body.project.memories[0].url).toBeUndefined();
   expect(JSON.stringify(body)).not.toContain('Private answer');expect(JSON.stringify(body)).not.toContain('blob:');
   expect(manifestSchema.safeParse(body.project).success).toBe(true);
 });
 it('does not upload or replace the film when Done has no creative changes',async()=>{
   const p={...project(),publicationToken:'existing-link'};
   const sourceFingerprint=await publicationFingerprint(p);
   expect(sourceFingerprint).toMatch(/^[0-9a-f]{64}$/);
   vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify([{id,recipient_token:'existing-link',published_at:'2026-01-01',published_project:{sourceFingerprint}}])));
   const result=await publishKeep({...p,draftSavedAt:999,memories:p.memories.map(m=>({...m,url:'blob:restored'}))},id,()=>{});
   expect(result).toEqual({keepId:id,token:'existing-link',unchanged:true});
   expect(fetch).toHaveBeenCalledTimes(1);
   expect(getBlob).not.toHaveBeenCalled();
 });
 it('creates different fingerprints for new crop, captions, media order, and audio',async()=>{
   const p=project();
   const original=await publicationFingerprint(p);
   expect(await publicationFingerprint({...p,memories:p.memories.map(m=>({...m,zoom:1.3}))})).not.toBe(original);
   expect(await publicationFingerprint({...p,captionPosition:'top'})).not.toBe(original);
   expect(await publicationFingerprint({...p,captionSize:125})).not.toBe(original);
   expect(await publicationFingerprint({...p,captionSize:undefined})).toBe(original);
   expect(await publicationFingerprint({...p,finalVoiceRecording:{...p.finalVoiceRecording,audioId:'new-voice'}})).not.toBe(original);
   expect(await publicationFingerprint({...p,memories:[...p.memories,{...p.memories[0]!,id:'another'}]})).not.toBe(original);
 });
 it('persists exact speaker handoff times for multi-contributor recordings without affecting solo or legacy Keeps',()=>{
   const times = speakerHandoffsFromParts([0,2.3,4.8,7.1],['a','a','b','a']);
   expect(times).toEqual([4.8,7.1]);
   const group = {...project(),voiceMode:'together' as const,finalVoiceRecording:{...project().finalVoiceRecording,speakerHandoffs:times}};
   const payload={...publicationSettings(group),voicePath:`${owner}/publications/${id}/version/voice`,
     memories:[{id:'photo',kind:'image',source:'upload',storagePath:`${owner}/publications/${id}/version/photo`}]};
   expect(manifestSchema.parse(JSON.parse(JSON.stringify(payload))).speakerHandoffs).toEqual(times);
   expect(manifestSchema.safeParse({...payload,speakerHandoffs:[7.1,4.8]}).success).toBe(false);
   expect(publicationSettings(project()).speakerHandoffs).toBeUndefined();
 });
 it.each([70, 73, 110, 135, 149])('preserves %i%% caption size and keeps older default publications unchanged',captionSize=>{
   const payload={...publicationSettings({...project(),captionSize}),voicePath:`${owner}/publications/${id}/version/voice`,
     memories:[{id:'photo',kind:'image',source:'upload',storagePath:`${owner}/publications/${id}/version/photo`}]};
   const published=manifestSchema.parse(payload);
   expect(published.captionSize).toBe(captionSize);
   expect(manifestSchema.parse(JSON.parse(JSON.stringify(published))).captionSize).toBe(captionSize);
   expect(manifestSchema.safeParse({...payload,captionSize:151}).success).toBe(false);
   expect(publicationSettings(project()).captionSize).toBeUndefined();
 });
 it('preserves the chosen voice treatment through server validation and recipient serialization',()=>{
   for(const voiceTone of [...KEEP_VOICE_CHOICES.map(c=>c.key), "clear", "studio"] as const){
     const edited={...project(),audioMix:{voiceMuted:false,musicMuted:false,fadeIn:2.5,fadeOut:3,ducking:true,voiceTone}};
     const payload={...publicationSettings(edited),voicePath:`${owner}/publications/${id}/version/voice`,
       memories:[{id:'photo',kind:'image',source:'upload',storagePath:`${owner}/publications/${id}/version/photo`}]};
     const published=manifestSchema.parse(payload);
     expect(published.audioMix?.voiceTone).toBe(voiceTone);
     const delivered=manifestSchema.parse(JSON.parse(JSON.stringify(published)));
     expect(delivered.audioMix?.voiceTone).toBe(voiceTone);
     expect(delivered.audioMix?.voiceTreatmentVersion).toBe(["warm","soft","vintage","radio"].includes(voiceTone)?2:undefined);
   }
 });
 it('persists all four optional engraving fields and their exact order without changing legacy positions', async()=>{
   const layout: CardEngravingLayout = {title:'HAPPY BIRTHDAY',order:['date','title','from','to']};
   const p={...project(),cardEngraving:['HANNAH','FROM ALEX','2026'],cardEngravingLayout:layout};
   const payload={...publicationSettings(p),voicePath:`${owner}/publications/${id}/version/voice`,memories:[{id:'photo',kind:'image',source:'upload',storagePath:`${owner}/publications/${id}/version/photo`}]};
   const saved=manifestSchema.parse(payload);
   const restored=manifestSchema.parse(JSON.parse(JSON.stringify(saved)));
   expect(restored.cardEngraving).toEqual(['HANNAH','FROM ALEX','2026']);
   expect(restored.cardEngravingLayout).toEqual(layout);
   expect(orderedEngravingLines(restored.cardEngraving,restored.cardEngravingLayout)).toEqual(['2026','HAPPY BIRTHDAY','FROM ALEX','HANNAH']);
   expect(await publicationFingerprint(p)).not.toBe(await publicationFingerprint({...p,cardEngravingLayout:{...layout,order:['title','date','from','to']}}));
   expect(manifestSchema.safeParse({...payload,cardEngravingLayout:{title:'',order:['title','to','to','date']}}).success).toBe(false);
   expect(manifestSchema.safeParse({...payload,cardEngraving:['','',''],cardEngravingLayout:{...layout,title:''}}).success).toBe(true);
   expect(manifestSchema.parse({...payload,cardEngravingLayout:undefined}).cardEngravingLayout).toBeUndefined();

 });
 it('uploads an independent treated narration for the selected effect while retaining the editable original',async()=>{
   const edited={...project(),audioMix:{...project().audioMix!,voiceMuted:false,musicMuted:false,fadeIn:2.5,fadeOut:3,ducking:true,voiceTone:'vintage' as const}};
   const treated=new Blob(['treated'],{type:'audio/wav'});
   vi.mocked(renderKeepVoice).mockResolvedValue(treated);
   await publishKeep(edited,id,()=>{});
   expect(renderKeepVoice).toHaveBeenCalledWith(expect.any(Blob),'vintage');
   const requests=vi.mocked(fetch).mock.calls;
   expect(requests[1]![0]).toMatch(/\/voice$/);
   expect(requests[2]![0]).toMatch(/\/voice-treated$/);
   expect(requests[2]![1]?.body).toBe(treated);
   const body=JSON.parse(requests[3]![1]!.body as string);
   const parsed=manifestSchema.parse(body.project);
   expect(parsed.voicePath).toMatch(/\/voice$/);
   expect(parsed.renderVoicePath).toMatch(/\/voice-treated$/);
   expect(ownedPaths(parsed,owner,id)).toContain(parsed.renderVoicePath);
   expect(()=>ownedPaths({...parsed,renderVoicePath:'other-owner/voice'},owner,id)).toThrow();
 });
 it('resumes confirmed publication uploads after interruption without uploading those files twice',async()=>{
   const p={...project(),draftOwnerId:owner};
   clearPendingPublication(owner,id);
   try {
     await markPendingPublication(p,id);
     vi.mocked(fetch)
       .mockResolvedValueOnce(new Response('[]'))
       .mockResolvedValueOnce(new Response('{}'))
       .mockRejectedValueOnce(new Error('connection lost'));
     await expect(publishKeep(p,id,()=>{},true)).rejects.toThrow('interrupted');
     const originalPhotoPath=String(vi.mocked(fetch).mock.calls[1]![0]).split('/keep-media/')[1];
     vi.mocked(fetch).mockReset();
     vi.mocked(fetch).mockImplementation(async(url)=>new Response(String(url).includes('/rest/v1/')?'[]':JSON.stringify({keepId:id,token:'permanent'})));
     const result=await publishKeep(p,id,()=>{},true);
     expect(result.token).toBe('permanent');
     const calls=vi.mocked(fetch).mock.calls;
     expect(calls).toHaveLength(3);
     expect(String(calls[1]![0])).toMatch(/\/voice$/);
     expect(JSON.parse(calls[2]![1]!.body as string).project.memories[0].storagePath).toBe(originalPhotoPath);
   }finally{clearPendingPublication(owner,id);}
 });
 it('does not publish metadata after a failed upload',async()=>{
   vi.mocked(fetch).mockResolvedValue(new Response('',{status:500}));
   await expect(publishKeep(project(),id,()=>{})).rejects.toThrow('could not upload');expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('does not publish with a missing recording',async()=>{
   vi.mocked(getBlob).mockImplementation(async key=>key==='voice'?null:new Blob(['image']));
   await expect(publishKeep(project(),id,()=>{})).rejects.toThrow('recording is missing');expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('rejects empty media before any upload or publication',async()=>{
   vi.mocked(getBlob).mockResolvedValue(new Blob([]));
   await expect(publishKeep(project(),id,()=>{})).rejects.toThrow('empty');
   expect(fetch).not.toHaveBeenCalled();
 });
 it('requires creator login before uploading',async()=>{
   vi.mocked(activeKeepSession).mockResolvedValue(null);
   await expect(publishKeep(project(),id,()=>{})).rejects.toThrow('Sign in');expect(fetch).not.toHaveBeenCalled();
 });
 it('uses a stable production URL rather than a preview hostname',()=>{expect(viewingLink('abc')).toBe('https://open.mykeepcard.com/recipient?keep=abc');});
 it('rejects cross-owner, cross-Keep and traversal storage paths',()=>{
   const valid=manifestSchema.parse({...publicationSettings(project()),voicePath:`${owner}/publications/${id}/version/voice`,memories:[{id:'photo',kind:'image',source:'upload',storagePath:`${owner}/publications/${id}/version/photo`}]});
   expect(ownedPaths(valid,owner,id)).toHaveLength(2);
   expect(()=>ownedPaths(valid,'other-owner',id)).toThrow();expect(()=>ownedPaths(valid,owner,'other-keep')).toThrow();
   expect(()=>ownedPaths({...valid,voicePath:`${owner}/publications/${id}/../voice`},owner,id)).toThrow();
 });
});

it("resolves an independent digital sender for old and new Keeps while preserving authored names", () => {
  const p = {...project(), cardEngraving: ["HANNAH", "", "2026"]};
  const payload = {...publicationSettings(p), voicePath: `${owner}/publications/${id}/version/voice`,
    memories:[{id:'photo',kind:'image',source:'upload',storagePath:`${owner}/publications/${id}/version/photo`}]};
  const legacy = manifestSchema.parse(payload);
  expect(authoredKeepSender(legacy)).toBe("");
  const senderName = accountSenderFirstName(" Alex Cottingham ");
  expect(senderName).toBe("Alex");
  const saved = manifestSchema.parse({...payload, senderName});
  expect(authoredKeepSender(saved)).toBe("Alex");
  expect(saved.cardEngraving).toEqual(p.cardEngraving);
  expect(authoredKeepSender({...saved, cardEngraving:["HANNAH", "FROM Dad", "2026"]})).toBe("Dad");
  expect(authoredKeepSender({...saved, cardEngraving:["HANNAH", "FROM", "2026"]})).toBe("Alex");
  expect(authoredKeepSender({...saved, voiceMode:"together",contributors:[{name:" Mom "},{name:"Dad"}]})).toBe("Mom & Dad");
  expect(accountSenderFirstName("", {given_name:"Alex", email:"private@example.com"})).toBe("Alex");
  expect(accountSenderFirstName("", {email:"private@example.com"})).toBe("");
  expect(accountSenderFirstName("private@example.com")).toBe("");
});
