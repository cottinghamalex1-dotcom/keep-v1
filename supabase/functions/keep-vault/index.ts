import { createClient } from '@supabase/supabase-js';
import { issueViewingGrant, verifyViewingGrant } from '../keep-publish/access.ts';
import { manifestSchema, ownedPaths, publishedCoverPhotoId } from '../keep-publish/schema.ts';
import { authoredKeepSender } from '../keep-publish/sender.ts';
import { verifyVaultProof } from './proof.ts';
import { canSaveToVault, vaultPageOffset } from './policy.ts';

const endpoint=Deno.env.get('SUPABASE_URL')!;
const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const signingSecret=Deno.env.get('KEEP_VIEWING_SIGNING_SECRET') || secret;
const admin=createClient(endpoint,secret,{auth:{persistSession:false}});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
const fail=(error:string,status=400)=>reply({error},status);
const uuid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const pageSize=24;
const unavailable='This Keep is not available in this account. If you are its recipient, tap your physical card again or contact Keep support.';
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return fail('Method not allowed',405);
 try{
  const authorization=req.headers.get('Authorization');
  if(!authorization?.startsWith('Bearer '))return fail('Sign in to your private vault.',401);
  const {data:{user},error:authError}=await admin.auth.getUser(authorization.slice(7));
  if(authError||!user||user.is_anonymous)return fail('Sign in to your private vault.',401);
  if(!user.email_confirmed_at)return fail('Verify your email address before using your vault.',403);
  const raw=await req.text();
  if(raw.length>4000)return fail('Invalid request',413);
  let body;try{body=JSON.parse(raw);}catch{return fail('Invalid request');}
  if(!body||typeof body!=='object')return fail('Invalid request');
  if(body.action==='claim'){
   const grant=await verifyViewingGrant(signingSecret,body.token);
   if(!canSaveToVault(grant)||!await verifyVaultProof(signingSecret,body.token,body.proof))return fail('Tap your physical Keep card in this browser to save it. Temporary shared links cannot be saved.',403);
   const {data,error}=await admin.rpc('keep_vault_claim',{p_keep:grant!.keepId,p_recipient:user.id});
   if(error)return fail('We couldn’t save this Keep right now. Please try again.',503);
   if(data!=='saved')return fail(data==='verify_email'?'Verify your email before saving this Keep.':unavailable,403);
   return reply({saved:true});
  }
  if(body.action==='list'){
   const offset=vaultPageOffset(body.offset);
   if(offset===null)return fail('Invalid page');
   const {data:rows,error}=await admin.rpc('keep_vault_list',{p_recipient:user.id,p_offset:offset});
   if(error||!Array.isArray(rows))return fail('Your vault could not load. Please try again.',503);
   if(!rows.length)return reply({items:[],nextOffset:null});
   const items=await Promise.all(rows.map(async row=>{
    const parsed=manifestSchema.safeParse(row.published_project);
    if(!parsed.success)return {id:row.keep_id,savedAt:row.saved_at,unavailable:true};
    const project=parsed.data;
    let coverUrl:string|undefined;
    try{
     ownedPaths(project,row.owner_id,row.keep_id);
     const coverId=publishedCoverPhotoId(project.memories,row.cover_photo_id);
     const cover=project.memories.find(m=>m.kind==='image'&&m.id===coverId)??project.memories.find(m=>m.kind==='image');
     if(cover){const {data}=await admin.storage.from('keep-media').createSignedUrl(cover.storagePath,120);coverUrl=data?.signedUrl;}
    }catch{/* Private media is never made public, and a failed cover cannot block the collection. */}
    return {id:row.keep_id,savedAt:row.saved_at,recipientName:project.recipientName,senderName:authoredKeepSender(project),occasion:project.occasion,coverUrl};
   }));
   return reply({items,nextOffset:rows.length===pageSize?offset+pageSize:null});
  }
  if(body.action==='open'||body.action==='share'){
   if(!uuid(body.keepId))return fail('Invalid Keep');
   const {data:allowed,error}=await admin.rpc('keep_vault_can_open',{p_keep:body.keepId,p_recipient:user.id});
   if(error)return fail('Your vault could not load. Please try again.',503);
   if(allowed!==true)return fail(unavailable,404);
   // A vault never reveals the NFC credential or issues a claimable grant.
   return reply(await issueViewingGrant(signingSecret,body.keepId));
  }
  return fail('Unknown action',404);
 }catch{return fail('Something went wrong. Please try again.',503);}
});
