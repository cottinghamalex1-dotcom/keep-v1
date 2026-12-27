import { createClient } from '@supabase/supabase-js';
import { manifestSchema, ownedPaths, publishedCoverPhotoId } from '../keep-publish/schema.ts';
import { authoredKeepSender, accountSenderFirstName } from '../keep-publish/sender.ts';
import {renderRevisionHash, LEGACY_RENDER_COMPOSITION_VERSIONS} from '../keep-publish/revision.ts';
import { issuePrivateCardSession, verifyPrivateCardSession, privatePlaybackSeconds } from '../keep-publish/private-playback.ts';
import { issueVaultProof } from '../keep-vault/proof.ts';
import { issueViewingGrant, viewingMediaSeconds, type VerifiedViewingGrant } from '../keep-publish/access.ts';
const endpoint=Deno.env.get('SUPABASE_URL')!;
const serviceSecret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const viewingSecret=Deno.env.get('KEEP_VIEWING_SIGNING_SECRET') || serviceSecret;
const expiredMessage='This viewing link has expired. Tap your Keep card or ask its creator for a new 10-minute link.';
const admin=createClient(endpoint,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
const fail=(message:string,status=400)=>reply({error:message},status);
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
// Only look up the owner of a verified Keep (or the authenticated publisher).
// Only the first-name attribution is returned; never profile or account details.
async function accountSender(ownerId: string, metadata?: unknown) {
  try {
    const {data} = await admin.from('keep_profiles').select('display_name').eq('user_id',ownerId).maybeSingle();
    const name = accountSenderFirstName(data?.display_name, metadata);
    if (name || metadata) return name;
    const {data:account} = await admin.auth.admin.getUserById(ownerId);
    return accountSenderFirstName(undefined, account.user?.user_metadata);
  } catch {
    return accountSenderFirstName(undefined, metadata);
  }
}
Deno.serve(async(req:Request)=>{
  if(req.method==='OPTIONS') return new Response(null,{headers:cors});
  if(req.method!=='POST') return fail('Method not allowed',405);
  try {
    // Dedicated sandbox endpoint; no publish, edit, share, or owner actions.
    const raw=await req.text();
    if(raw.length>4000) return fail('Invalid request.',413);
    let body;try {body=JSON.parse(raw);} catch{return fail('Invalid request');}
    if(!['exchange-card','resolve-private-card','renew-private-card','resolve-private-vault'].includes(body.action))return fail('Unknown action',404);
    if(['exchange-card','resolve-private-card','renew-private-card','resolve-private-vault'].includes(body.action)) {
      let grant:VerifiedViewingGrant|null=null;
      let privateView=false;
      let privateVault=false;
      if(body.action==='resolve-private-card'||body.action==='renew-private-card'){
        grant=await verifyPrivateCardSession(viewingSecret,body.token,body.privateProof);
        if(!grant)return fail('Tap your physical Keep card again to open this private viewing session.',403);
        privateView=true;
      }
      if(body.action==='resolve-private-vault'){
        const authorization=req.headers.get('Authorization');
        if(!authorization?.startsWith('Bearer ')||!uuid(body.keepId))return fail('Sign in to your private vault.',401);
        const {data:{user},error:authError}=await admin.auth.getUser(authorization.slice(7));
        if(authError||!user||user.is_anonymous||!user.email_confirmed_at)return fail('Sign in to your private vault.',401);
        const {data:allowed,error}=await admin.rpc('keep_vault_can_open',{p_keep:body.keepId,p_recipient:user.id});
        if(error||allowed!==true)return fail('This Keep is not available in your private vault.',404);
        privateView=true;privateVault=true;
        // Lifetime assigned below using the authoritative published duration.
        grant={keepId:body.keepId,expiresAt:0};
      }
      const byId=!!grant;
      const lookup=grant?.keepId??(byId?body.keepId:body.token);
      if(!uuid(lookup))return fail('This viewing link is invalid.',404);
      const query=admin.from('keeps').select('id,owner_id,published_project,cover_photo_id').eq(byId?'id':'recipient_token',lookup).eq('status','ready').not('published_at','is',null);
      const {data:keep,error}=await query.maybeSingle();
      if(error||!keep) return fail('This Keep is unavailable. Ask its creator for the viewing link.',404);
      const parsed=manifestSchema.safeParse(keep.published_project);
      if(!parsed.success) return fail('This Keep needs to be published again by its creator.',409);
      const project=parsed.data;
      if(privateVault&&grant)grant.expiresAt=Date.now()+privatePlaybackSeconds(project.voiceDuration)*1000;
      if(body.action==='renew-private-card'){
        // Fresh short-lived action/claim grant; never expose the private proof.
        if(!grant||viewingMediaSeconds(grant.expiresAt)<10)return fail('Tap your card again.',410);
        const short=await issueViewingGrant(viewingSecret,keep.id,Date.now(),undefined,true);
        return reply({...short,vaultProof:await issueVaultProof(viewingSecret,short.token)});
      }
      if(body.action==='exchange-card'){
        const grant=await issueViewingGrant(viewingSecret,keep.id,Date.now(),undefined,body.supportsRecipientProtection===true);
        // The server-side NFC exchange sets this separate capability in an
        // HttpOnly browser cookie. The 10-minute URL itself cannot claim a vault.
        const proof=body.action==='exchange-card'&&body.supportsVaultProof===true&&grant.token.startsWith('v3.')?await issueVaultProof(viewingSecret,grant.token):undefined;
        const privateSession=body.action==='exchange-card'&&body.supportsPrivatePlayback===true&&grant.token.startsWith('v3.')
          ?await issuePrivateCardSession(viewingSecret,grant.token,project.voiceDuration):undefined;
        return reply({...grant,...(proof?{vaultProof:proof}:{}),...(privateSession?{privateSession}: {})});
      }
      if(!grant||!privateView)return fail('Sign in or tap your card.',403);
      const mediaSeconds=()=>viewingMediaSeconds(grant!.expiresAt);
      if(!mediaSeconds())return fail(expiredMessage,410);
      // Resolve older Keeps with an empty engraving without changing the saved
      // manifest, film revision, recipient link or the physical card.
      const senderName = authoredKeepSender(project) || await accountSender(keep.owner_id);
      const paths=ownedPaths(project,keep.owner_id,keep.id);
      const secondsForMedia=mediaSeconds();
      if(!secondsForMedia)return fail(expiredMessage,410);
      const {data:signed,error:signError}=await admin.storage.from('keep-media').createSignedUrls(paths,secondsForMedia);
      if(signError||!signed||signed.some(s=>s.error||!s.signedUrl)) return fail('A memory could not load. Please try again.',503);
      const urls=new Map(signed.map(s=>[s.path,s.signedUrl]));
      const {voicePath,renderVoicePath:_renderVoicePath,memories,sourceFingerprint:_sourceFingerprint,keepOrder:_checkoutPreferences,...settings}=project;
      // Only expose a completed video for the exact published revision.
      // A previous film must not be shown after the creator edits the Keep.
      let renderedVideoUrl:string|undefined;
      if(body.includeArchive!==false)try {
        const revision=await renderRevisionHash(keep.published_project);
        const findFilm=(hash:string)=>admin.from('keep_render_jobs').select('render_path')
          .eq('keep_id',keep.id).eq('owner_id',keep.owner_id)
          .eq('revision_hash',hash).eq('status','ready').maybeSingle();
        let {data:film}=await findFilm(revision);
        // Keep the same published snapshot's prior MP4 available until a new
        // corrected render is ready. Never return a different snapshot.
        for(const version of LEGACY_RENDER_COMPOSITION_VERSIONS) {
          if(film) break;
          ({data:film}=await findFilm(await renderRevisionHash(keep.published_project,version)));
        }
        if(film?.render_path){
          const seconds=mediaSeconds();
          if(!seconds)return fail(expiredMessage,410);
          const {data:movie,error:movieError}=await admin.storage.from('keep-media').createSignedUrl(film.render_path,seconds);
          if(!movieError&&movie?.signedUrl)renderedVideoUrl=movie.signedUrl;
        }
      } catch { /* An unavailable archive must not block online playback. */ }
      // The cover is resolved from the same owner-selected ID as the library
      // thumbnails. It is not part of the immutable film revision above.
      if(grant&&!mediaSeconds())return fail(expiredMessage,410);
      const actionGrant=await issueViewingGrant(viewingSecret,keep.id,Date.now(),undefined,!privateVault);
      return reply({expiresAt:grant.expiresAt,serverNow:Date.now(),privateView:true,actionToken:actionGrant.token,project:{...settings,...(senderName ? {senderName} : {}),coverPhotoId:publishedCoverPhotoId(memories,keep.cover_photo_id),voiceUrl:urls.get(voicePath),renderedVideoUrl,memories:memories.map(({storagePath,...m})=>({...m,url:urls.get(storagePath)}))}});
    }
    return fail('Unknown action',404);
  } catch { return fail('Your Keep could not open. Please try again.',503); }
});
