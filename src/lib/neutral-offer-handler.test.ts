import {describe,it,expect,vi,beforeEach} from 'vitest';
const mocks=vi.hoisted(()=>({send:vi.fn()}));
vi.mock('@tanstack/react-start',()=>({createServerFn:()=>{const b={middleware:()=>b,inputValidator:()=>b,handler:(h:unknown)=>h};return b;}}));
vi.mock('./org-access',()=>({requireActiveOrgAuth:{}}));
// ML1 — oferta către colaborator nu mai pleacă pe e-mail; dacă ar pleca, ar trece pe aici.
vi.mock('./service-email.server',()=>({sendServiceEmail:mocks.send}));
// IP4 — marcajul de agenție demonstrativă se citește cu clientul de serviciu; aici agenția inventată nu este marcată.
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{from:()=>{const b:any={select:()=>b,eq:()=>b,maybeSingle:async()=>({data:{review_demo:false},error:null})};return b;}}}));
import {sendCollaboratorOffer,previewCollaboratorOfferSend} from './neutral-offer.functions';
import {neutralOfferUrl,COLLABORATOR_CHANNELS,COLLABORATOR_EMAIL_RETIRED} from './neutral-offer';
const code='a'.repeat(48),userId='11111111-1111-4111-8111-111111111111';
const property={id:'22222222-2222-4222-8222-222222222222',organization_id:'org',status:'active',deleted_at:null,title:'Apartament'};
const input=(channel='copy')=>({propertyId:property.id,code,channel,recipient:channel==='email'?'client@example.com':'0722123456',recipientName:'Colaborator',message:neutralOfferUrl(code),sendKey:'33333333-3333-4333-8333-333333333333',confirmed:true});
function fake(status='active',revoked=false){let delivery:any=null;const writes=vi.fn(),rpc=vi.fn(async(name:string)=>({data:name==='collaborator_offer_recipients'?[]:'activity',error:null}));
const db={rpc,from:(table:string)=>{let result:any=table==='properties'?{...property,status}:table==='profiles'?{organization_id:'org',full_name:'Ana',email:'ana@example.com'}:table==='neutral_offer_links'?revoked?null:{id:'link',code}:delivery;const b:any={select:()=>b,eq:()=>b,is:()=>b,maybeSingle:async()=>({data:result,error:null}),insert:async(v:any)=>{writes(table,v);delivery=v;return {error:null};},update:(v:any)=>{writes(table,v);if(delivery)Object.assign(delivery,v);result=delivery;return b;},then:(r:any)=>Promise.resolve({data:result,error:null}).then(r)};return b;}};return {db,writes,rpc};}
const run=sendCollaboratorOffer as unknown as (v:any)=>Promise<any>,preview=previewCollaboratorOfferSend as unknown as (v:any)=>Promise<any>;
beforeEach(()=>{vi.clearAllMocks();mocks.send.mockResolvedValue({ok:true});});
describe('collaborator send boundary',()=>{
it('previews WhatsApp without writes or sending',async()=>{const f=fake();const result=await preview({data:input('whatsapp'),context:{supabase:f.db,userId}});expect(result.url).toContain('https://wa.me/40722123456?text=');expect(f.writes).not.toHaveBeenCalled();expect(mocks.send).not.toHaveBeenCalled();});
it('blocks inactive properties and revoked links before sending',async()=>{for(const f of [fake('sold'),fake('active',true)]){await expect(run({data:input(),context:{supabase:f.db,userId}})).rejects.toThrow();expect(f.writes).not.toHaveBeenCalled();}expect(mocks.send).not.toHaveBeenCalled();});
it('requires confirmation for external messaging',async()=>{const f=fake();await expect(run({data:{...input('sms'),confirmed:false},context:{supabase:f.db,userId}})).rejects.toThrow('Confirmă');expect(f.writes).not.toHaveBeenCalled();});
it('logs a copied link once, without any email',async()=>{const f=fake();const ctx={supabase:f.db,userId};await run({data:input(),context:ctx});await run({data:input(),context:ctx});expect(mocks.send).not.toHaveBeenCalled();expect(f.rpc).toHaveBeenCalledWith('finish_collaborator_offer_delivery',{_id:input().sendKey});});
it('the email channel is retired: refused before any write, with the other channels named',async()=>{const f=fake();expect(COLLABORATOR_CHANNELS).toEqual(['whatsapp','sms','copy']);for(const call of [run,preview]){await expect(call({data:{...input('email'),recipient:'colaborator@example.com'},context:{supabase:f.db,userId}})).rejects.toThrow(COLLABORATOR_EMAIL_RETIRED);}expect(COLLABORATOR_EMAIL_RETIRED).toContain('WhatsApp, SMS sau „Copiază linkul”');expect(f.writes).not.toHaveBeenCalled();expect(mocks.send).not.toHaveBeenCalled();});
it('rejects a recipient outside participating partner agencies',async()=>{const f=fake();await expect(run({data:{...input('whatsapp'),recipientAgentId:userId},context:{supabase:f.db,userId}})).rejects.toThrow('Colaboratorul');expect(mocks.send).not.toHaveBeenCalled();});
});