import { createClient } from '@supabase/supabase-js';
import { manifestSchema, ownedPaths, publishedCoverPhotoId } from './schema.ts';
import { authoredKeepSender, accountSenderFirstName } from './sender.ts';
import {renderRevisionHash, LEGACY_RENDER_COMPOSITION_VERSIONS} from './revision.ts';
import { issueVaultProof } from '../keep-vault/proof.ts';
import { issueViewingGrant, verifyViewingGrant, viewingMediaSeconds, type VerifiedViewingGrant } from './access.ts';
const endpoint=Deno.env.get('SUPABASE_URL')!;
const serviceSecret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const viewingSecret=Deno.env.get('KEEP_VIEWING_SIGNING_SECRET') || serviceSecret;
const expiredMessage='This viewing link has expired. Tap your Keep card or ask its creator for a new 10-minute link.';
const admin=createClient(endpoint,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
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
    const raw=await req.text();
    if(raw.length>2_000_000) return fail('This Keep is too large to publish.',413);
    let body;try {body=JSON.parse(raw);} catch{return fail('Invalid request');}
    const serviceRequest=req.headers.get('Authorization')==='Bearer '+serviceSecret;
    // Approval links are separate from viewing credentials. Previewing an email
    // or loading a URL never mutates the recipient's decision.
    if(body.action==='recipient-edit-contact') {
      const grant=await verifyViewingGrant(viewingSecret,body.token);
      if(!grant?.cardOrigin||grant.contributorId)return fail('Tap the physical Keep card to set up edit approvals.',403);
      const {data,error}=await admin.rpc('keep_recipient_edit_enroll',{p_keep:grant.keepId,p_email:typeof body.email==='string'?body.email:null});
      if(error)return fail('Unable to set up edit approvals. Check the email and try again.',400);
      return reply(data);
    }
    if(body.action==='recipient-edit-decision'){
      if(!['verify','review','approve','decline'].includes(body.decision))return fail('Invalid decision',400);
      const {data,error}=await admin.rpc('keep_recipient_edit_decide',{p_token:body.token,p_action:body.decision});
      if(error)return fail('Unable to process your approval. Please try again.',503);
      return reply(data);
    }
    if(['exchange-card','share','resolve','resolve-owner','validate-view'].includes(body.action)) {
      let grant:VerifiedViewingGrant|null=null;
      let ownerId:string|undefined;
      if(body.action==='share'||body.action==='resolve-owner'){
        const authorization=req.headers.get('Authorization');
        if(!authorization?.startsWith('Bearer '))return fail('Sign in to access your saved Keep.',401);
        const {data:{user},error:authError}=await admin.auth.getUser(authorization.slice(7));
        if(authError||!user)return fail('Sign in to access your saved Keep.',401);
        ownerId=user.id;
      }
      if(body.action==='validate-view'){
        if(!serviceRequest)return fail('Unauthorized',401);
        grant=await verifyViewingGrant(viewingSecret,body.token);
        return grant&&!grant.contributorId?reply({keepId:grant.keepId}):fail(expiredMessage,410);
      }
      if(body.action==='resolve'&&!serviceRequest){
        grant=await verifyViewingGrant(viewingSecret,body.token);
        if(!grant)return fail(expiredMessage,410);
      }
      const byId=body.action==='share'||(body.action==='resolve-owner'&&!!body.keepId)||!!grant;
      const lookup=grant?.keepId??(byId?body.keepId:body.token);
      if(!uuid(lookup))return fail('This viewing link is invalid.',404);
      let query=admin.from('keeps').select('id,owner_id,published_project,cover_photo_id').eq(byId?'id':'recipient_token',lookup).eq('status','ready').not('published_at','is',null);
      if(ownerId)query=query.eq('owner_id',ownerId);
      const {data:keep,error}=await query.maybeSingle();
      if(error||!keep) return fail('This Keep is unavailable. Ask its creator for the viewing link.',404);
      const parsed=manifestSchema.safeParse(keep.published_project);
      if(!parsed.success) return fail('This Keep needs to be published again by its creator.',409);
      const project=parsed.data;
      const requestedContributor=body.action==='share'?body.contributorId:grant?.contributorId;
      const contributor=requestedContributor&&project.voiceMode==='together'
        ?project.contributors?.slice(1).find(person=>person.id===requestedContributor):undefined;
      if(requestedContributor&&!contributor)return fail('This contributor is not part of this finished Keep.',404);
      if(body.action==='share'||body.action==='exchange-card'){
        const grant=await issueViewingGrant(viewingSecret,keep.id,Date.now(),contributor?.id,body.action==='exchange-card'&&body.supportsRecipientProtection===true);
        // The server-side NFC exchange sets this separate capability in an
        // HttpOnly browser cookie. The 10-minute URL itself cannot claim a vault.
        const proof=body.action==='exchange-card'&&body.supportsVaultProof===true&&grant.token.startsWith('v3.')?await issueVaultProof(viewingSecret,grant.token):undefined;
        return reply({...grant,...(proof?{vaultProof:proof}:{})});
      }
      const contributorView=contributor?{name:contributor.name,cardVariant:project.keepOrder?.tier==='basic'?'basic':'signature'}:undefined;
      const mediaSeconds=()=>grant?viewingMediaSeconds(grant.expiresAt):86400;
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
      return reply({...(grant?{expiresAt:grant.expiresAt,serverNow:Date.now()}:{}),...(contributorView?{contributor:contributorView}:{}),project:{...settings,...(senderName ? {senderName} : {}),coverPhotoId:publishedCoverPhotoId(memories,keep.cover_photo_id),voiceUrl:urls.get(voicePath),renderedVideoUrl,memories:memories.map(({storagePath,...m})=>({...m,url:urls.get(storagePath)}))}});
    }
    if(body.action!=='publish') return fail('Unknown action',404);
    const auth=req.headers.get('Authorization');
    if(!auth?.startsWith('Bearer ')) return fail('Sign in to publish your Keep.',401);
    const client=createClient(endpoint,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
    const {data:{user},error:authError}=await client.auth.getUser(auth.slice(7));
    if(authError||!user) return fail('Sign in to publish your Keep.',401);
    if(!uuid(body.keepId)) return fail('Invalid Keep ID');
    const parsed=manifestSchema.safeParse(body.project);
    if(!parsed.success) return fail('Some Keep details are missing or invalid. Return to the editor and try again.');
    const project=parsed.data;
    // Snapshot the default signature for new publications. An explicit sender
    // or contributor selection always takes precedence over the account name.
    if (!authoredKeepSender(project)) {
      const senderName = await accountSender(user.id, user.user_metadata);
      if (senderName) project.senderName = senderName;
    }
    let paths:string[];try {paths=ownedPaths(project,user.id,body.keepId);} catch{return fail('These memories do not belong to this Keep.',403);}
    // Paid package is authoritative even before the global launch flag is enabled.
    const {data:purchase,error:purchaseError}=await admin.from('keep_purchases')
      .select('id,status,package_tier,pricing_version,voice_count,extra_logo_cards,extra_engraved_cards,basic_engraving_upgrade')
      .eq('keep_id',body.keepId).eq('owner_id',user.id).not('stripe_checkout_session_id','is',null).maybeSingle();
    if(purchaseError)return fail('Could not verify your package. Try again.',503);
    const verified=!!purchase&&['reserved','approved','in_production','shipped'].includes(purchase.status)&&['basic','signature','deluxe'].includes(purchase.package_tier);
    if(!verified){
      if(purchase)return fail('A verified Stripe purchase is required before publishing.',402);
      if(Deno.env.get('KEEP_REQUIRE_STRIPE_PAYMENT')==='true'){
        // No checkout is needed for a verified administrator's own internal Keep.
        // The authenticated caller's RLS and database launch gate still apply.
        const {data:internalAdmin,error:adminError}=await client.rpc('keep_is_admin');
        if(adminError)return fail('Could not verify your internal creation access. Try again.',503);
        if(internalAdmin!==true)return fail('A verified Stripe purchase is required before publishing.',402);
      }
    }
    if(verified){
      project.keepOrder={tier:purchase!.package_tier,extraCards:purchase!.extra_logo_cards+purchase!.extra_engraved_cards,
        extraCardStyle:purchase!.extra_engraved_cards>0?'engraved':'classic',engravingUpgrade:purchase!.package_tier==='basic'&&purchase!.basic_engraving_upgrade,
        ...(purchase!.pricing_version?{pricingVersion:purchase!.pricing_version}:{})};
    }
    if(purchase?.status==='shipped'){
      const {data:existing,error:lookupError}=await admin.from('keeps').select('published_project').eq('id',body.keepId).eq('owner_id',user.id).maybeSingle();
      if(lookupError||!existing)return fail('Your existing Keep could not be found.',404);
      const previous=manifestSchema.safeParse(existing.published_project);
      if(!previous.success)return fail('Your current Keep needs assistance before editing.',409);
      project.cardEngraving=previous.data.cardEngraving;
      project.cardEngravingLayout=previous.data.cardEngravingLayout;
      project.engraveOpeningMessage=previous.data.engraveOpeningMessage;
    }
    const voices=project.voiceMode==='together'?Math.max(2,project.contributors?.length??2):1;
    const order=project.keepOrder;
    if(order?.pricingVersion==='2026-12-02'){
      const maxVoices=order.tier==='basic'?1:order.tier==='signature'?2:Infinity;
      const maxSeconds=order.tier==='basic'?60:order.tier==='signature'?180:Infinity;
      // Same timing as the recipient player: cinematic opening plus 6.5-second ending.
      const opening=Math.min(14,Math.max(7.5,5.5+(project.openingMessage??'').trim().length/26));
      if(voices>maxVoices)return fail('Upgrade your Keep before adding more contributors.',402);
      if(project.voiceDuration+opening+6.5>maxSeconds)return fail('Your finished film exceeds the package length. Shorten the narration or upgrade.',402);
      if(order.tier==='basic'){
        project.engraveOpeningMessage=false;
        if(purchase?.status!=='shipped'){
          project.cardEngraving=[];
          delete project.cardEngravingLayout;
        }
      }
    }else if(verified&&voices>(purchase!.package_tier==='basic'?1:purchase!.package_tier==='signature'?Math.max(2,purchase!.voice_count):Infinity))
      return fail('Your Keep includes voices that have not been purchased.',402);
    // Check every file with the owner's credentials before making the snapshot visible.
    const {data:signed,error:signError}=await client.storage.from('keep-media').createSignedUrls(paths,60);
    if(signError||!signed||signed.some(s=>s.error||!s.signedUrl)) return fail('A memory has not finished uploading. Please try publishing again.',409);
    // RLS checks ownership for both insert and update. Never replace recipient_token.
    const {data,error}=purchase?.status==='shipped' ? await admin.rpc('keep_publish_recipient_edit',{p_keep:body.keepId,p_owner:user.id,p_project:project}) : await client.from('keeps').upsert({id:body.keepId,owner_id:user.id,recipient_name:project.recipientName,occasion:project.occasion,status:'ready',published_project:project,message_paragraphs:project.messageParagraphs,music_mood:project.musicMood,caption_style:project.captionStyle,visual_style:project.visualStyle,published_at:new Date().toISOString(),updated_at:new Date().toISOString()},{onConflict:'id'}).select('id').single();
    if(error) return fail(purchase?.status==='shipped'?'Your recipient’s approval is required and must still be within the 24-hour edit window. Your existing Keep is safe.':'This Keep could not be published to your account. Please try again.',403);
    // The fully verified online Keep is ready. An existing opt-in notification
    // should not depend on an MP4 or block publishing if email is unavailable.
    if(project.voiceMode==='together'){
      const task=fetch(endpoint+'/functions/v1/keep-gift-events',{
        method:'POST',headers:{Authorization:'Bearer '+Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),'Content-Type':'application/json'},
        body:JSON.stringify({action:'notify-ready-worker',keepId:data.id}),
        signal:AbortSignal.timeout(20_000),
      }).then(response=>{if(!response.ok)throw new Error("Notification dispatch failed");}).catch(()=>console.error('Keep ready notification dispatch failed'));
      const runtime=(globalThis as unknown as {EdgeRuntime?:{waitUntil:(p:Promise<void>)=>void}}).EdgeRuntime;
      if(runtime)runtime.waitUntil(task);else await task;
    }
    // token is a legacy UI publication marker, not the NFC credential.
    return reply({keepId:data.id,token:data.id});
  } catch {return fail('Unable to complete this request. Please try again.',500);}
});
