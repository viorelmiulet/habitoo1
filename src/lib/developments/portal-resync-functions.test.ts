// RS1: funcția de server a resincronizării — drepturile se citesc ca utilizator, iar lucrul îl face un singur RPC privilegiat.
import {beforeEach,it,expect,vi} from 'vitest';

const USER='00000000-0000-4000-8000-000000000010';const ORG='00000000-0000-4000-8000-000000000001';const DEV='00000000-0000-4000-8000-000000000030';
const mocks=vi.hoisted(()=>({caller:vi.fn(),write:vi.fn(),activated:vi.fn(),state:{org:null as string|null,admin:false,perm:null as null|{can_create:boolean;allowed_portals:string[]}}}));
vi.mock('@tanstack/react-start',()=>({createServerFn:()=>{
 let validate:(v:unknown)=>unknown=v=>v;
 const builder={middleware:()=>builder,inputValidator:(v:(x:unknown)=>unknown)=>{validate=v;return builder;},handler:(handler:(v:unknown)=>unknown)=>async(input:{data:unknown})=>handler({data:validate(input.data),context:{userId:USER,supabase:{rpc:mocks.caller,from:()=>{
  const chain={select:()=>chain,eq:()=>chain,maybeSingle:async()=>({data:mocks.state.perm,error:null})};return chain;
 }}}})};return builder;
}}));
vi.mock('@/lib/org-access',()=>({requireActiveOrgAuth:{}}));
vi.mock('@/lib/portals.functions',()=>({activatedPortalIds:mocks.activated}));
vi.mock('@/lib/feed-registry',()=>({feedDefinitions:()=>[]}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:mocks.write}}));
import {resyncDevelopments} from './resync.functions';
const raw=(started:boolean)=>({started,developments:[
 {id:DEV,name:'MRM',align:{copies:3,content:2,texts:1,images:1},remove:1,publish:{storia:141,clickimob:4},storiaRetried:2,skipped:[{portal:'imobli',units:5,reason:'O operație este deja în curs pe acest portal.'}]},
 {id:'00000000-0000-4000-8000-000000000031',name:'Renew',align:{copies:0,content:0,texts:0,images:0},remove:0,publish:{},storiaRetried:0,skipped:[{portal:null,units:null,reason:'O operație pe unități este deja în curs pentru acest ansamblu.'},{portal:'storia',units:1,reason:'Ansamblul nu este publicat pe Storia.',storiaErrors:true}]},
]});
beforeEach(()=>{
 vi.clearAllMocks();mocks.state.org=ORG;mocks.state.admin=true;mocks.state.perm=null;
 mocks.caller.mockImplementation(async(name:string)=>({data:name==='current_org'?mocks.state.org:name==='has_role'?mocks.state.admin:false,error:null}));
 mocks.activated.mockResolvedValue(new Set(['clickimob','imobli']));
 mocks.write.mockImplementation(async(_name:string,args:{_start:boolean})=>({data:raw(args._start),error:null}));
});
it('„verifică” face un singur apel, fără pornire, pe agenția utilizatorului, și întoarce numerele pe ansamblu cu numele portalurilor',async()=>{
 const result=await resyncDevelopments({data:{mode:'check'}});
 expect(mocks.write).toHaveBeenCalledTimes(1);
 expect(mocks.write).toHaveBeenCalledWith('development_resync',{_actor_id:USER,_organization_id:ORG,_eligible_portals:expect.arrayContaining(['clickimob','imobli','storia']),_allowed_portals:null,_start:false});
 expect(result.mode).toBe('check');
 expect(result.developments[0]).toEqual({id:DEV,name:'MRM',align:{copies:3,content:2,texts:1,images:1},remove:1,
  publish:[{portalKey:'clickimob',portalName:'ClickImob',units:4},{portalKey:'storia',portalName:'Storia.ro',units:141}].sort((a,b)=>a.portalName.localeCompare(b.portalName,'ro')),
  storiaRetried:2,skipped:[{portalKey:'imobli',portalName:expect.any(String),units:5,reason:'O operație este deja în curs pe acest portal.',storiaErrors:false}],
  // SV2: un răspuns fără cazurile noi (forma veche a bazei de date) le primește goale.
  toOriginal:[],unresolved:[]});
 expect(result.developments[1]?.skipped).toEqual([
  {portalKey:null,portalName:null,units:null,reason:'O operație pe unități este deja în curs pentru acest ansamblu.',storiaErrors:false},
  {portalKey:'storia',portalName:'Storia.ro',units:1,reason:'Ansamblul nu este publicat pe Storia.',storiaErrors:true},
 ]);
 expect(result.totals).toEqual({developments:2,align:3,remove:1,publish:145,storiaRetried:2,skipped:3});
});
it('„pornește” trimite aceleași date cu pornire; agentul trimite doar portalurile permise lui',async()=>{
 mocks.state.admin=false;mocks.state.perm={can_create:false,allowed_portals:['clickimob','neeligibil']};
 const result=await resyncDevelopments({data:{mode:'start'}});
 expect(mocks.write).toHaveBeenCalledTimes(1);
 expect(mocks.write).toHaveBeenCalledWith('development_resync',expect.objectContaining({_actor_id:USER,_organization_id:ORG,_allowed_portals:['clickimob'],_start:true}));
 expect(result.mode).toBe('start');
 mocks.state.perm=null;await resyncDevelopments({data:{mode:'start'}});
 expect(mocks.write).toHaveBeenLastCalledWith('development_resync',expect.objectContaining({_allowed_portals:[]}));
});
it('fără agenție sau cu alt mod nu se ajunge la apelul privilegiat',async()=>{
 mocks.state.org=null;await expect(resyncDevelopments({data:{mode:'start'}})).rejects.toThrow('Agenția nu este configurată.');
 mocks.state.org=ORG;await expect(resyncDevelopments({data:{mode:'sterge'} as never})).rejects.toThrow();
 expect(mocks.write).not.toHaveBeenCalled();
});
it('eroarea bazei de date nu ajunge la utilizator în forma ei brută',async()=>{
 mocks.write.mockResolvedValue({data:null,error:{message:'canceling statement due to statement timeout'}});
 const quiet=vi.spyOn(console,'error').mockImplementation(()=>undefined);
 await expect(resyncDevelopments({data:{mode:'check'}})).rejects.toThrow('Resincronizarea ansamblurilor nu a putut fi verificată.');
 await expect(resyncDevelopments({data:{mode:'start'}})).rejects.toThrow('Resincronizarea ansamblurilor nu a putut fi pornită.');
 quiet.mockRestore();
});
