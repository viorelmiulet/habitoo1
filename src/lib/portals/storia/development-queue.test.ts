import {it,expect,vi,beforeEach} from 'vitest';
const sent=vi.hoisted(()=>[] as {method:string;path:string}[]);
vi.mock('./payload.server',()=>({buildStoriaPayload:vi.fn(async()=>({ok:true,listings:[{transaction:'sale',advert:{custom_fields:{},attributes:[]}}]}))}));
// Fără apeluri reale: clientul Storia este simulat.
vi.mock('./oauth.server',()=>({olxAuthorizedRequest:vi.fn(async(_org:string,method:string,path:string)=>{sent.push({method,path});return {status:200,body:{data:{uuid:'new-uuid'}}};})}));
vi.mock('./investment',()=>({mapInvestment:vi.fn(),investmentEventStatus:vi.fn(),withInvestmentParent:(advert:{custom_fields:Record<string,unknown>})=>({...advert,custom_fields:{...advert.custom_fields}})}));
import {runDevelopmentWorker} from './development.server';
import {storiaDevWaitDecision,storiaUnitMissingOnPortal,storiaDevNeedsActivation,STORIA_DEV_EXPIRED_LABEL,STORIA_DEV_UNCONFIRMED,STORIA_DEV_MAX_JOBS} from './development-queue';

type Row=Record<string,unknown>;
const HOUR=3_600_000;const ago=(h:number)=>new Date(Date.now()-h*HOUR).toISOString();
/** Bază simulată în memorie; preluarea oglindește `claim_storia_development_job` (testată separat pe SQL-ul real). */
function fakeDb(tables:Record<string,Row[]>){
 const maxRunning={value:0};
 const match=(row:Row,filters:[string,unknown][])=>filters.every(([k,v])=>row[k]===v);
 const db={
  rpc:async(name:string)=>{
   if(name!=='claim_storia_development_job')return {data:null,error:null};
   const jobs=tables['storia_development_jobs']??[];const now=Date.now();
   const job=[...jobs].sort((a,b)=>String(a['created_at']).localeCompare(String(b['created_at']))).find(j=>j['status']==='queued'&&(!j['not_before']||Date.parse(String(j['not_before']))<=now)&&!jobs.some(r=>r['development_id']===j['development_id']&&r['status']==='running'));
   if(!job)return {data:[],error:null};
   job['status']='running';
   const byDev=new Map<unknown,number>();for(const j of jobs)if(j['status']==='running')byDev.set(j['development_id'],(byDev.get(j['development_id'])??0)+1);
   maxRunning.value=Math.max(maxRunning.value,...byDev.values());
   return {data:[{...job}],error:null};
  },
  from:(table:string)=>{
   const filters:[string,unknown][]=[];let patch:Row|null=null;
   const rows=()=>(tables[table]??[]).filter(r=>match(r,filters));
   const run=()=>{const found=rows();if(patch)for(const r of found)Object.assign(r,patch);return found;};
   const q={select:()=>q,eq:(k:string,v:unknown)=>{filters.push([k,v]);return q;},update:(v:Row)=>{patch=v;return q;},
    single:async()=>({data:run()[0]?{...run()[0]}:null,error:null}),maybeSingle:async()=>({data:rows()[0]?{...rows()[0]}:null,error:null}),
    then:(resolve:(v:{data:Row[];error:null})=>unknown)=>resolve({data:run(),error:null})};
   return q;
  },
 };
 return {db:db as never,tables,maxRunning};
}
const job=(id:string,unit:string,minutes:number,extra:Row={}):Row=>({id,development_id:'d1',organization_id:'o',unit_id:unit,operation:'unit',status:'queued',created_at:new Date(Date.now()-minutes*60_000).toISOString(),not_before:null,requeued_at:null,last_error:null,...extra});
const unit=(id:string,extra:Row={}):Row=>({id,development_id:'d1',property_id:`p-${id}`,organization_id:'o',transaction_kind:'sale',status:'queued',external_uuid:null,updated_at:ago(1),last_event_at:null,last_error:null,...extra});
function world(units:Row[],jobs:Row[],developments=['d1']){
 return fakeDb({
  storia_development_jobs:jobs,storia_development_units:units,
  development_portal_publications:developments.map(d=>({id:`pub-${d}`,development_id:d,portal:'storia',connection_id:'c',status:'published',external_uuid:`parent-${d}`,desired_active:true,updated_at:ago(100),last_event_at:null})),
  portal_connections:[{id:'c',organization_id:'o',portal:'storia_developer',status:'connected'}],
  development_portal_selections:developments.map(d=>({development_id:d,portal_key:'storia',enabled:true})),
  properties:units.map(u=>({id:u['property_id'],development_id:u['development_id'],development_withdrawn_at:null,deleted_at:null,status:'active'})),
  portal_publications:units.map(u=>({property_id:u['property_id'],portal_key:'storia',enabled:true})),
 });
}
const row=(w:ReturnType<typeof fakeDb>,table:string,id:string)=>w.tables[table]?.find(r=>r['id']===id) as Row;
beforeEach(()=>{sent.length=0;});

it('operația repusă în coadă primește not_before și nu mai e luată; următoarea e procesată în aceeași rulare',async()=>{
 const w=world([unit('u1',{status:'pending',external_uuid:'x1'}),unit('u2')],[job('j1','u1',10),job('j2','u2',5)]);
 expect(await runDevelopmentWorker(w.db)).toBe(2);
 const j1=row(w,'storia_development_jobs','j1');
 expect(j1['status']).toBe('queued');
 expect(Date.parse(String(j1['not_before']))-Date.now()).toBeGreaterThan(9*60_000);
 expect(Date.parse(String(j1['not_before']))-Date.now()).toBeLessThanOrEqual(10*60_000);
 expect(j1['requeued_at']).toBeTruthy();
 expect(row(w,'storia_development_jobs','j2')['status']).toBe('done');
 expect(sent).toEqual([{method:'POST',path:'/advert/v1/'}]);
 // A doua rulare, înainte de not_before: operația amânată nu e preluată.
 expect(await runDevelopmentWorker(w.db)).toBe(0);
 expect(sent).toHaveLength(1);
});
it('unitate în sending cu uuid de peste 24 h trece în pending și se trimite PUT',async()=>{
 const w=world([unit('u1',{status:'sending',external_uuid:'x1',updated_at:ago(600),last_event_at:ago(140)})],[job('j1','u1',10)]);
 await runDevelopmentWorker(w.db);
 expect(sent).toEqual([{method:'PUT',path:'/advert/v1/x1'}]);
 expect(row(w,'storia_development_units','u1')['status']).toBe('pending');
 expect(row(w,'storia_development_jobs','j1')['status']).toBe('done');
});
it('unitate în sending cu uuid de sub 24 h doar se amână, fără apel',async()=>{
 const w=world([unit('u1',{status:'sending',external_uuid:'x1',updated_at:ago(2)})],[job('j1','u1',10)]);
 await runDevelopmentWorker(w.db);
 expect(sent).toEqual([]);expect(row(w,'storia_development_jobs','j1')['status']).toBe('queued');
 expect(row(w,'storia_development_units','u1')['status']).toBe('sending');
});
it('operație repusă de peste 48 h fără schimbare de stare se încheie cu eroarea clară',async()=>{
 const w=world([unit('u1',{status:'pending',external_uuid:'x1',updated_at:ago(60)})],[job('j1','u1',3000,{requeued_at:ago(49)})]);
 await runDevelopmentWorker(w.db);
 expect(STORIA_DEV_UNCONFIRMED).toBe('Storia nu a confirmat operația anterioară în 48 de ore; reia publicarea.');
 expect(row(w,'storia_development_jobs','j1')).toMatchObject({status:'error',last_error:STORIA_DEV_UNCONFIRMED});
 expect(row(w,'storia_development_units','u1')).toMatchObject({status:'error',last_error:STORIA_DEV_UNCONFIRMED});
 expect(sent).toEqual([]);
});
it('o schimbare de stare după prima repunere repornește cele 48 h',()=>{
 const now=Date.now();
 const d=storiaDevWaitDecision({status:'pending',external_uuid:'x',updated_at:ago(1),last_event_at:null},{requeued_at:ago(49)},now);
 expect(d.action).toBe('requeue');
 if(d.action==='requeue')expect(Date.parse(d.requeuedAt)).toBe(now);
 const first=new Date(now-47*HOUR).toISOString();
 expect(storiaDevWaitDecision({status:'pending',external_uuid:'x',updated_at:ago(60),last_event_at:null},{requeued_at:first},now)).toMatchObject({action:'requeue',requeuedAt:first});
 expect(storiaDevWaitDecision({status:'published',external_uuid:'x',updated_at:ago(60),last_event_at:null},{requeued_at:null},now)).toEqual({action:'proceed'});
 expect(storiaDevWaitDecision({status:'sending',external_uuid:null,updated_at:ago(60),last_event_at:null},{requeued_at:null},now).action).toBe('requeue');
});
it('ansamblu în sending cu uuid de peste 24 h: publicarea continuă, nu se mai amână',()=>{
 expect(storiaDevWaitDecision({status:'sending',external_uuid:'parent',updated_at:ago(25),last_event_at:null},{requeued_at:ago(20)},Date.now())).toEqual({action:'resume'});
});
it('cel mult 10 operații pe rulare și maximum un job running pe ansamblu',async()=>{
 const units=Array.from({length:14},(_,i)=>unit(`u${i}`,{development_id:i%2?'d1':'d2'}));
 const jobs=units.map((u,i)=>job(`j${i}`,String(u['id']),100-i,{development_id:u['development_id']}));
 const w=world(units,jobs,['d1','d2']);
 expect(await runDevelopmentWorker(w.db)).toBe(STORIA_DEV_MAX_JOBS);
 expect(sent).toHaveLength(10);
 expect(w.tables['storia_development_jobs']?.filter(j=>j['status']==='done')).toHaveLength(10);
 expect(w.tables['storia_development_jobs']?.filter(j=>j['status']==='queued')).toHaveLength(4);
 expect(w.maxRunning.value).toBe(1);
});
// ST2
const NOT_FOUND=(uuid:string)=>`Storia a respins anunțul: NotFoundException; Advert with specified external identifier ${uuid} not found for the user.`;
const TYPE_REFUSED='Storia a respins anunțul: AdvertsPostingException; Adding the ad failed.; urn:concept:type: Valoare invalida';
it('ST2: „not found” după creare refuzată — următoarea încercare creează, cu uuid nou',async()=>{
 const w=world([unit('u1',{status:'error',external_uuid:'old-uuid',last_error:NOT_FOUND('old-uuid')})],[job('j1','u1',10)]);
 await runDevelopmentWorker(w.db);
 expect(sent).toEqual([{method:'POST',path:'/advert/v1/'}]);
 expect(row(w,'storia_development_units','u1')).toMatchObject({status:'pending',external_uuid:'new-uuid',last_error:null});
 expect(row(w,'storia_development_jobs','j1')['status']).toBe('done');
 // Protecția împotriva dublurilor: până la notificarea Storia, o nouă operație doar așteaptă.
 w.tables['storia_development_jobs']?.push(job('j2','u1',1));
 await runDevelopmentWorker(w.db);
 expect(sent).toHaveLength(1);
 expect(row(w,'storia_development_jobs','j2')['status']).toBe('queued');
});
it('ST2: unitate publicată — următoarea încercare editează',async()=>{
 const w=world([unit('u1',{status:'published',external_uuid:'live-uuid'})],[job('j1','u1',10)]);
 await runDevelopmentWorker(w.db);
 expect(sent).toEqual([{method:'PUT',path:'/advert/v1/live-uuid'}]);
 expect(row(w,'storia_development_units','u1')).toMatchObject({status:'pending',external_uuid:'live-uuid'});
});
it('ST2: altă eroare sau „not found” pentru alt uuid rămâne editare',async()=>{
 const w=world([unit('u1',{status:'error',external_uuid:'x1',last_error:TYPE_REFUSED}),unit('u2',{status:'error',external_uuid:'x2',last_error:NOT_FOUND('other-uuid'),development_id:'d2'})],[job('j1','u1',10),job('j2','u2',5,{development_id:'d2'})],['d1','d2']);
 await runDevelopmentWorker(w.db);
 expect(sent).toEqual([{method:'PUT',path:'/advert/v1/x1'},{method:'PUT',path:'/advert/v1/x2'}]);
 expect(row(w,'storia_development_units','u1')['external_uuid']).toBe('x1');
 expect(row(w,'storia_development_units','u2')['external_uuid']).toBe('x2');
});
it('ST2: regula „anunțul nu există” cere stare de eroare și exact uuid-ul unității',()=>{
 expect(storiaUnitMissingOnPortal({status:'error',external_uuid:'a1b2',last_error:NOT_FOUND('a1b2')})).toBe(true);
 expect(storiaUnitMissingOnPortal({status:'published',external_uuid:'a1b2',last_error:NOT_FOUND('a1b2')})).toBe(false);
 expect(storiaUnitMissingOnPortal({status:'sending',external_uuid:'a1b2',last_error:NOT_FOUND('a1b2')})).toBe(false);
 expect(storiaUnitMissingOnPortal({status:'error',external_uuid:null,last_error:NOT_FOUND('a1b2')})).toBe(false);
 expect(storiaUnitMissingOnPortal({status:'error',external_uuid:'a1b2',last_error:TYPE_REFUSED})).toBe(false);
 expect(storiaUnitMissingOnPortal({status:'error',external_uuid:'a1b2',last_error:null})).toBe(false);
});
// EX2
it('EX2: reluarea unei unități expirate reactivează anunțul existent și îl editează, fără creare',async()=>{
 const w=world([unit('u1',{status:'expired',external_uuid:'old-uuid'})],[job('j1','u1',10)]);
 await runDevelopmentWorker(w.db);
 expect(sent).toEqual([{method:'POST',path:'/advert/v1/old-uuid/activate'},{method:'PUT',path:'/advert/v1/old-uuid'}]);
 expect(row(w,'storia_development_units','u1')).toMatchObject({status:'pending',external_uuid:'old-uuid',last_error:null});
 expect(row(w,'storia_development_jobs','j1')['status']).toBe('done');
});
it('EX2: fără o cerere a utilizatorului, o unitate expirată nu primește nimic',async()=>{
 const w=world([unit('u1',{status:'expired',external_uuid:'old-uuid'})],[]);
 expect(await runDevelopmentWorker(w.db)).toBe(0);
 expect(sent).toEqual([]);
 expect(row(w,'storia_development_units','u1')['status']).toBe('expired');
});
it('EX2: reactivarea privește doar anunțurile retrase sau expirate care au identificator',()=>{
 expect(STORIA_DEV_EXPIRED_LABEL).toBe('Expirat pe Storia');
 expect(storiaDevNeedsActivation({status:'expired',external_uuid:'x'})).toBe(true);
 expect(storiaDevNeedsActivation({status:'withdrawn',external_uuid:'x'})).toBe(true);
 expect(storiaDevNeedsActivation({status:'expired',external_uuid:null})).toBe(false);
 for(const status of ['published','pending','sending','error','queued'])expect(storiaDevNeedsActivation({status,external_uuid:'x'})).toBe(false);
});
