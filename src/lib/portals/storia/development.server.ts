import {createHash} from 'node:crypto';
import {mapInvestment,withInvestmentParent,investmentEventStatus} from './investment';
import {olxAuthorizedRequest} from './oauth.server';
import {buildStoriaPayload} from './payload.server';
import {storiaAgentPhotoUrl} from './agent-photo';
import {CRM_URL} from '@/lib/host';
import {readStoriaAdvertError} from './advert-errors';
import type {StoriaEventShape} from './leads.server';
import type {Tables} from '@/integrations/supabase/types';
import {readInvestmentData} from './investment-data.server';
import {readPortalRows} from '../paginated-read.server';
import {storiaDevWaitDecision,storiaUnitMissingOnPortal,storiaDevNeedsActivation,STORIA_DEV_MAX_JOBS,STORIA_DEV_BUDGET_MS,STORIA_DEV_UNCONFIRMED,type StoriaDevWaitEntity} from './development-queue';
type Db=(typeof import('@/integrations/supabase/client.server'))['supabaseAdmin'];
async function request(org:string,method:'POST'|'PUT',path:string,payload?:unknown,account:'agency'|'developer'='developer'){
 const r=await olxAuthorizedRequest(org,method,path,payload,false,account);if(r.status<200||r.status>=300)throw new Error(`Storia a refuzat operațiunea (HTTP ${r.status}).`);return r.body;
}
async function investmentPayload(db:Db,d:Tables<'developments'>){
 const [{images,agent,price,currency},{data:org}]=await Promise.all([readInvestmentData(db,d),db.from('organizations').select('*').eq('id',d.organization_id).single()]);
 const {publishableImageTarget}=await import('@/lib/site-feed/property-media.server');
 const urls:string[]=[];let floorPlan:string|null=null;for(const image of images??[]){const url=await publishableImageTarget(db,{...image,include_in_publish:true,is_confidential:false},{status:'active',publish_status:'published',deleted_at:null} as Tables<'properties'>,org);if(!url)continue;if(image.is_floor_plan&&!image.is_primary&&!floorPlan)floorPlan=url;else urls.push(url);}
 const warnings:string[]=[];
 const advert=mapInvestment(d,{images:urls,floorPlan,warnings,contact:{name:agent?.full_name??'',email:agent?.email??'',...(agent?.phone?{phone:agent.phone}:{}),...(storiaAgentPhotoUrl(CRM_URL,agent)?{photo:storiaAgentPhotoUrl(CRM_URL,agent) as string}:{})},price,currency});
 if(warnings.length)console.warn('[storia investment]',d.id,warnings.join(' '));
 return advert;
}
type UnitProperty={id:string;for_sale:boolean|null;for_rent:boolean|null};
type UnitRow=Tables<'storia_development_units'>;
const UNIT_STATUSES=['active','reserved','negotiation'] as const;
/** Părintele publicat, dorit activ și Storia bifat la ansamblu: singura stare în care se înscriu unități. */
async function investmentAcceptsUnits(db:Db,parent:Tables<'development_portal_publications'>):Promise<boolean>{
 if(parent.status!=='published'||!parent.external_uuid||!parent.desired_active)return false;
 const {data:choice,error:choiceError}=await db.from('development_portal_selections').select('enabled').eq('development_id',parent.development_id).eq('portal_key','storia').maybeSingle();if(choiceError)throw choiceError;
 return Boolean(choice?.enabled);
}
/** Înscrie o unitate deja verificată (bifată, activă), pentru tranzacțiile ei active; `existing` = rândurile ei din storia_development_units. */
async function queueInvestmentUnit(db:Db,parent:Tables<'development_portal_publications'>,p:UnitProperty,existingUnits:UnitRow[]){
 for(const tx of ['sale','rent'] as const){if(!(tx==='sale'?p.for_sale:p.for_rent))continue;
 const existing=existingUnits.find(u=>u.transaction_kind===tx);
 if(existing&&existing.development_id!==parent.development_id&&existing.status!=='withdrawn')throw new Error('Așteaptă confirmarea retragerii din ansamblul anterior.');
 const {data:u,error}=await db.from('storia_development_units').upsert({id:existing?.id,property_id:p.id,transaction_kind:tx,development_id:parent.development_id,organization_id:parent.organization_id,connection_id:parent.connection_id,...(existing?.development_id!==parent.development_id?{external_uuid:null,status:'queued'}:{})},{onConflict:'property_id,transaction_kind'}).select('id').single();if(error)throw error;
 if(u)await db.rpc('queue_storia_development',{_id:parent.development_id,_operation:'unit',_unit:u.id});
 }
}
/** ST1: toate unitățile bifate ale ansamblului, cu citiri grupate (pagini de 1.000), nu câte una pe unitate. */
export async function prepareInvestmentUnits(db:Db,parent:Tables<'development_portal_publications'>){
 if(!(await investmentAcceptsUnits(db,parent)))return;
 const dev=parent.development_id;
 const [{data:properties},{data:selected},{data:units}]=await Promise.all([
  readPortalRows<UnitProperty>(()=>db.from('properties').select('id,for_sale,for_rent').eq('development_id',dev).is('deleted_at',null).is('development_withdrawn_at',null).in('status',UNIT_STATUSES)),
  readPortalRows<{property_id:string}>(()=>db.from('portal_publications').select('id,property_id,properties!inner(development_id)').eq('portal_key','storia').eq('enabled',true).eq('properties.development_id',dev)),
  readPortalRows<UnitRow>(()=>db.from('storia_development_units').select('*,properties!inner(development_id)').eq('properties.development_id',dev)),
 ]);
 const ticked=new Set(selected.map(s=>s.property_id));
 const byProperty=new Map<string,UnitRow[]>();for(const u of units){const list=byProperty.get(u.property_id);if(list)list.push(u);else byProperty.set(u.property_id,[u]);}
 for(const p of properties){if(!ticked.has(p.id))continue;await queueInvestmentUnit(db,parent,p,byProperty.get(p.id)??[]);}
}
/** ST1: o singură unitate, cu aceleași condiții ca pregătirea întregului ansamblu. */
export async function prepareInvestmentUnit(db:Db,parent:Tables<'development_portal_publications'>,propertyId:string){
 if(!(await investmentAcceptsUnits(db,parent)))return;
 const {data:p}=await db.from('properties').select('id,for_sale,for_rent').eq('id',propertyId).eq('development_id',parent.development_id).is('deleted_at',null).is('development_withdrawn_at',null).in('status',UNIT_STATUSES).maybeSingle();if(!p)return;
 const {data:selected}=await db.from('portal_publications').select('enabled').eq('property_id',p.id).eq('portal_key','storia').maybeSingle();if(!selected?.enabled)return;
 const {data:units}=await db.from('storia_development_units').select('*').eq('property_id',p.id);
 await queueInvestmentUnit(db,parent,p,units??[]);
}
/** SD1: `true` = operația s-a încheiat aici (repusă în coadă sau expirată); `false` = continuă cu trimiterea. */
async function waitForPrevious(db:Db,job:Tables<'storia_development_jobs'>,table:'development_portal_publications'|'storia_development_units',entity:StoriaDevWaitEntity&{id:string}):Promise<boolean>{
 const decision=storiaDevWaitDecision(entity,job,Date.now());
 if(decision.action==='proceed')return false;
 const now=new Date().toISOString();
 if(decision.action==='resume'){await db.from(table).update({status:'pending',updated_at:now}).eq('id',entity.id).eq('status','sending');entity.status='pending';return false;}
 if(decision.action==='expire'){await db.from(table).update({status:'error',updated_at:now}).eq('id',entity.id).eq('status',entity.status);throw new Error(STORIA_DEV_UNCONFIRMED);}
 await db.from('storia_development_jobs').update({status:'queued',not_before:decision.notBefore,requeued_at:decision.requeuedAt,updated_at:now}).eq('id',job.id);return true;
}
/** Până la 10 operații pe rulare sau 40 s; preluarea păstrează o singură operație `running` pe ansamblu. */
export async function runDevelopmentWorker(db:Db):Promise<number>{
 const started=Date.now();let done=0;
 while(done<STORIA_DEV_MAX_JOBS&&(done===0||Date.now()-started<STORIA_DEV_BUDGET_MS)){
  const {data:jobs,error}=await db.rpc('claim_storia_development_job');if(error){if(done===0)throw error;break;}
  const job=jobs?.[0];if(!job)break;
  await runDevelopmentJob(db,job);done++;
 }
 return done;
}
async function runDevelopmentJob(db:Db,job:Tables<'storia_development_jobs'>){
 try{
 const {data:parent}=await db.from('development_portal_publications').select('*').eq('development_id',job.development_id).eq('portal','storia').single();if(!parent)throw new Error('Publicare negăsită.');
 const {data:connection}=await db.from('portal_connections').select('id').eq('organization_id',job.organization_id).eq('portal','storia_developer').eq('status','connected').maybeSingle();if(!connection||connection.id!==parent.connection_id)throw new Error('Conexiunea dezvoltatorului nu mai este disponibilă.');
 if(job.operation==='publish'||job.operation==='unit'){const {data:choice,error:e}=await db.from('development_portal_selections').select('enabled').eq('development_id',job.development_id).eq('portal_key','storia').maybeSingle();if(e)throw e;if(!choice?.enabled)throw new Error('Storia nu este bifat la ansamblu.');}
 if(job.operation==='publish'){
 if(!parent.desired_active)throw new Error('Publicarea a fost anulată.');
 const {data:d}=await db.from('developments').select('*').eq('id',job.development_id).single();if(!d||d.deleted_at||d.status!=='active')throw new Error('Ansamblul nu este activ.');
 if(parent.status==='sending'&&!parent.external_uuid)throw new Error('Crearea este neconfirmată; verifică notificarea Storia înainte de retrimitere.');
 if(await waitForPrevious(db,job,'development_portal_publications',parent))return;
 if(storiaDevNeedsActivation(parent))await request(job.organization_id,'POST',`/advert/v1/${parent.external_uuid}/activate`);
 const payload=await investmentPayload(db,d);const hash=createHash('sha256').update(JSON.stringify(payload)).digest('hex');
 await db.from('development_portal_publications').update({status:'sending',last_error:null,updated_at:new Date().toISOString()}).eq('id',parent.id);
 const body=await request(job.organization_id,parent.external_uuid?'PUT':'POST',parent.external_uuid?`/advert/v1/${parent.external_uuid}`:'/advert/v1/',payload);
 const responseData=body?.['data'] as {uuid?:string}|undefined;const uuid=parent.external_uuid??responseData?.uuid;if(!uuid)throw new Error('Storia nu a returnat UUID-ul investiției.');
 await db.from('development_portal_publications').update({external_uuid:uuid,status:'pending',payload_hash:hash,updated_at:new Date().toISOString()}).eq('id',parent.id).eq('status','sending');
 }else if(job.operation==='withdraw'){
 if(parent.external_uuid)await request(job.organization_id,'POST',`/advert/v1/${parent.external_uuid}/deactivate`);
 await db.from('development_portal_publications').update({status:'pending',desired_active:false}).eq('id',parent.id);
 }else if(job.unit_id){
 const {data:u}=await db.from('storia_development_units').select('*').eq('id',job.unit_id).single();if(!u)throw new Error('Unitate negăsită.');
 if(job.operation==='old_withdraw'){throw new Error('Operațiunea de mutare a fost eliminată: anunțul de agenție rămâne neatins.');
 }else if(job.operation==='unit_withdraw'){
 if(u.external_uuid)await request(job.organization_id,'POST',`/advert/v1/${u.external_uuid}/deactivate`);await db.from('storia_development_units').update({status:'pending'}).eq('id',u.id);
 }else{
 const {data:p}=await db.from('properties').select('development_id,development_withdrawn_at,deleted_at,status').eq('id',u.property_id).single();if(!p||p.development_id!==u.development_id||p.deleted_at||p.development_withdrawn_at)throw new Error('Unitatea a fost scoasă sau retrasă din ansamblu.');
 const {data:selection}=await db.from('portal_publications').select('enabled').eq('property_id',u.property_id).eq('portal_key','storia').maybeSingle();if(!selection?.enabled)throw new Error('Storia nu este bifat pentru unitate.');
 if(!parent.desired_active)throw new Error('Ansamblul este retras.');
 const build=await buildStoriaPayload({organizationId:job.organization_id,propertyId:u.property_id});if(!build.ok)throw new Error(build.reasons.join(' '));const listing=build.listings.find(l=>l.transaction===u.transaction_kind);if(!listing)throw new Error('Tranzacție nepublicabilă.');const payload=withInvestmentParent(listing.advert,parent);payload.custom_fields.id=`HBT-UNIT-${u.id}`;
 if(u.status==='sending'&&!u.external_uuid)throw new Error('Crearea unității este neconfirmată; așteaptă notificarea Storia.');
 if(await waitForPrevious(db,job,'storia_development_units',u))return;
 if(storiaDevNeedsActivation(u))await request(job.organization_id,'POST',`/advert/v1/${u.external_uuid}/activate`);
 // ST2: Storia a răspuns că anunțul cu acest uuid nu există (creare refuzată): uuid-ul se șterge odată cu `sending`, deci se creează din nou, iar o creare neconfirmată rămâne oprită de verificarea de mai sus.
 const target=storiaUnitMissingOnPortal(u)?null:u.external_uuid;
 await db.from('storia_development_units').update({status:'sending',...(target?{}:{external_uuid:null}),updated_at:new Date().toISOString()}).eq('id',u.id);
 const body=await request(job.organization_id,target?'PUT':'POST',target?`/advert/v1/${target}`:'/advert/v1/',payload);const data=body?.['data'] as {uuid?:string}|undefined;const uuid=target??data?.uuid;if(!uuid)throw new Error('Storia nu a returnat UUID-ul unității.');await db.from('storia_development_units').update({external_uuid:uuid,status:'pending',last_error:null,updated_at:new Date().toISOString()}).eq('id',u.id).eq('status','sending');
 }}
 await db.from('storia_development_jobs').update({status:'done',updated_at:new Date().toISOString()}).eq('id',job.id);
 }catch(e){const message=e instanceof Error?e.message:'Operațiunea Storia a eșuat.';await db.from('storia_development_jobs').update({status:'error',last_error:message,updated_at:new Date().toISOString()}).eq('id',job.id);if(!job.unit_id)await db.from('development_portal_publications').update({last_error:message}).eq('development_id',job.development_id).eq('portal','storia');else await db.from('storia_development_units').update({last_error:message}).eq('id',job.unit_id);}
}
export async function processDevelopmentLifecycle(db:Db,shape:StoriaEventShape):Promise<{processed:boolean;note:string}|null>{
 if(!shape.advertUuid)return null;const code=typeof shape.data['code']==='string'?shape.data['code']:typeof (shape.data['state'] as {code?:unknown}|undefined)?.code==='string'?(shape.data['state'] as {code:string}).code:null;
 const now=new Date(shape.eventTimestampMs??Date.now()).toISOString();const status=investmentEventStatus(code,shape.eventType);
 const portalError=status==='error'?readStoriaAdvertError(shape.data,shape.eventType).message:null;
 const queryParent=db.from('development_portal_publications').select('*').eq('portal','storia');
 const customParent=shape.customId?.match(/^HBT-DEV-([0-9a-f-]{36})$/i)?.[1];
 const {data:parent}=await (customParent?queryParent.eq('development_id',customParent):queryParent.eq('external_uuid',shape.advertUuid)).maybeSingle();
 if(parent){if(parent.external_uuid&&parent.external_uuid!==shape.advertUuid)return null;if(parent.last_event_at&&now<parent.last_event_at)return {processed:true,note:'Eveniment vechi ignorat.'};const wasExpired=parent.status==='expired';await db.from('development_portal_publications').update({external_uuid:shape.advertUuid,status,last_event_at:now,last_error:status==='error'?(portalError??'Storia a respins investiția.'):null,...(status==='published'?{published_at:now}:{})}).eq('id',parent.id);if(status==='published')await prepareInvestmentUnits(db,{...parent,status,external_uuid:shape.advertUuid});
 // EX2: investiția expirată doar anunță agentul; bifa ansamblului și unitățile rămân neatinse.
 if(status==='expired'&&!wasExpired){const {error}=await db.rpc('storia_investment_expired_notify',{p_development:parent.development_id});if(error)console.error('[storia] investment expiry notification failed',error.message);}
 return {processed:true,note:'Stare investiție actualizată; unitățile sunt înscrise numai după succes.'};}
 const customUnit=shape.customId?.match(/^HBT-UNIT-([0-9a-f-]{36})$/i)?.[1];const queryUnit=db.from('storia_development_units').select('*');
 const {data:u}=await (customUnit?queryUnit.eq('id',customUnit):queryUnit.eq('external_uuid',shape.advertUuid)).maybeSingle();if(!u)return null;if(u.external_uuid&&u.external_uuid!==shape.advertUuid)return null;if(u.last_event_at&&now<u.last_event_at)return {processed:true,note:'Eveniment vechi ignorat.'};
 // EX2: aceeași expirare livrată din nou nu debifează a doua oară o unitate rebifată între timp.
 if(status==='expired'&&u.last_event_at&&now<=u.last_event_at)return {processed:true,note:'Eveniment vechi ignorat.'};
 // EX2: la trecerea în „expirat”, bifa Storia se scoate numai dacă toate tranzacțiile unității sunt expirate; nimic nu pleacă la Storia.
 if(status==='expired'&&u.status!=='expired'){const {error}=await db.rpc('storia_unit_expired_deselect',{p_unit:u.id});if(error)throw new Error(`Debifarea unității expirate a eșuat: ${error.message}`);}
 await db.from('storia_development_units').update({external_uuid:shape.advertUuid,status,last_event_at:now,...(shape.publicUrl?.startsWith('https://')?{public_url:shape.publicUrl}:{}),last_error:status==='error'?(portalError??'Storia a respins unitatea.'):null}).eq('id',u.id);
 return {processed:true,note:status==='expired'?'Unitate expirată pe Storia; debifare numai după expirarea tuturor tranzacțiilor, fără retragere sau republicare.':'Stare unitate dezvoltator actualizată.'};
}

/** Clone side-effect only: the agency advert keeps its own normal publication; this never replaces it. */
export async function syncDevelopmentClone(db:Db,organizationId:string,propertyId:string,withdraw:boolean):Promise<'queued_withdraw'|'queued_publish'|'none'>{
 const {data:units}=await db.from('storia_development_units').select('*').eq('property_id',propertyId).eq('organization_id',organizationId);
 const relevant=(units??[]).filter(u=>u.status!=='withdrawn');
 if(withdraw){for(const u of relevant)await db.rpc('queue_storia_development',{_id:u.development_id,_operation:'unit_withdraw',_unit:u.id});return relevant.length?'queued_withdraw':'none';}
 const {data:p}=await db.from('properties').select('development_id').eq('id',propertyId).eq('organization_id',organizationId).maybeSingle();
 if(!p?.development_id)return 'none';
 const {data:parent}=await db.from('development_portal_publications').select('*').eq('development_id',p.development_id).eq('organization_id',organizationId).eq('portal','storia').maybeSingle();
 if(!parent?.desired_active||parent.status!=='published'||!parent.external_uuid)return 'none';
 await prepareInvestmentUnit(db,parent,propertyId);return 'queued_publish';
}
export async function queueDevelopmentClone(organizationId:string,propertyId:string,withdraw:boolean,live:boolean):Promise<void>{
 if(!live)return;
 try{const {supabaseAdmin}=await import('@/integrations/supabase/client.server');await syncDevelopmentClone(supabaseAdmin,organizationId,propertyId,withdraw);}catch(e){console.error('[storia] development clone sync failed',e instanceof Error?e.message:e);}
}

/** Storia selection for a development copy: saves the intent and drives only the developer-account unit. */
export async function applyDevelopmentCopyStoria(db:Db,input:{organizationId:string;propertyId:string;enabled:boolean;actorId:string|null;withdrawReason?:string|null}):Promise<{portalId:string;portalName:string;action:'selected'|'withdrawn';ok:boolean;message:string|null}>{
 const now=new Date().toISOString();
 const {error}=await db.from('portal_publications').upsert({organization_id:input.organizationId,property_id:input.propertyId,portal_key:'storia',enabled:input.enabled,status:input.enabled?'pending':'disabled',withdrawn_at:input.enabled?null:now,withdraw_reason:input.enabled?null:(input.withdrawReason??null),updated_by:input.actorId},{onConflict:'organization_id,property_id,portal_key'});
 if(error)return {portalId:'storia',portalName:'Storia',action:input.enabled?'selected':'withdrawn',ok:false,message:'Selecția Storia nu a putut fi salvată.'};
 try{const out=await syncDevelopmentClone(db,input.organizationId,input.propertyId,!input.enabled);
  return {portalId:'storia',portalName:'Storia',action:input.enabled?'selected':'withdrawn',ok:true,message:input.enabled?(out==='queued_publish'?'Unitatea se publică în contul de dezvoltator.':'Unitatea se publică în contul de dezvoltator după publicarea investiției.'):'Unitatea se retrage din contul de dezvoltator.'};
 }catch(e){return {portalId:'storia',portalName:'Storia',action:input.enabled?'selected':'withdrawn',ok:false,message:e instanceof Error?e.message:'Unitatea nu a putut fi actualizată.'};}
}
/** True when the property is a development copy: no agency-account Storia advert may be created or updated. */
export async function isDevelopmentCopy(organizationId:string,propertyId:string):Promise<boolean>{
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data}=await supabaseAdmin.from('properties').select('development_id').eq('id',propertyId).eq('organization_id',organizationId).maybeSingle();
 return Boolean(data?.development_id);
}
