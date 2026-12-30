// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionData, HomeAction } from '@/lib/daily-brief/actions';
// Semnalul de oprire se ține separat, ca testele să compare doar datele cererii.
const mocks=vi.hoisted(()=>{
 const signals:(AbortSignal|undefined)[]=[];const load=vi.fn();const prices=vi.fn();
 const withoutSignal=(fn:(input:unknown)=>unknown)=>({signal,...input}:{signal?:AbortSignal;data:unknown})=>{signals.push(signal);return fn(input);};
 return {load,prices,save:vi.fn(),ignoreGroup:vi.fn(),signals,getDailyBrief:withoutSignal(load),getDailyBriefPrices:withoutSignal(prices)};
});
vi.mock('@/lib/daily-brief/daily-brief.functions',()=>({getDailyBrief:mocks.getDailyBrief,getDailyBriefPrices:mocks.getDailyBriefPrices,setHomeActionPreference:mocks.save,ignoreHomeActionGroup:mocks.ignoreGroup}));
vi.mock('@tanstack/react-start',()=>({useServerFn:(fn:unknown)=>fn}));
vi.mock('@tanstack/react-router',async()=>{const React=await import('react');return {Link:({to,children}: {to:string;children:React.ReactNode})=>React.createElement('a',{href:to},children)};});
import { DailyBriefCard } from './DailyBriefCard';
(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let root:ReturnType<typeof createRoot>|null=null;
const rows:HomeAction[]=Array.from({length:7},(_,i)=>({id:`lead:${i}`,entityKey:`lead:${i}`,kind:'new_lead',title:`Lead ${i}`,reason:'Storia, primit acum 3 h, necontactat',to:'/app/leads',button:'Deschide lead',at:'2026-11-23',agentId:'agent',source:'Storia',propertyTitle:null,ageHours:3}));
const data=(actions=rows):ActionData=>({version:2,actions,computedAt:'2026-11-23',agents:[],isAdmin:false});
async function render(){
 const host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
 const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 await act(async()=>{root?.render(<QueryClientProvider client={client}><DailyBriefCard userId="agent" organizationId="org"/></QueryClientProvider>);});
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,30));});
 return host;
}
async function click(host:HTMLElement,text:string){const button=[...host.querySelectorAll('button')].find(b=>b.textContent?.includes(text));if(!button)throw new Error(`Button not found: ${text}`);await act(async()=>{button.click();await new Promise(resolve=>setTimeout(resolve,30));});}
afterEach(()=>{act(()=>root?.unmount());root=null;document.body.innerHTML='';vi.clearAllMocks();mocks.signals.length=0;});
const mapRows:HomeAction[]=Array.from({length:3},(_,i)=>({id:`map:${i}`,entityKey:`map:${i}`,kind:'map',title:`Particular ${i}`,reason:'Anunț particular nou în Cluj.',to:'/app/anunturi-particulari',button:'Deschide anunț',at:'2026-11-23',agentId:'agent',source:'olx',propertyTitle:null,ageHours:1}));
const mixed=[...mapRows,...rows];
const headers=(host:HTMLElement)=>[...host.querySelectorAll('button[aria-expanded]')].map(b=>b.textContent?.trim());
const group=(host:HTMLElement,kind:string)=>{const el=host.querySelector<HTMLElement>(`[data-action-group="${kind}"]`);if(!el)throw new Error(`Grup lipsă: ${kind}`);return el;};
describe('Top acțiuni grupat pe tip',()=>{
 it('arată câte un rând pe tip, cu numărul de acțiuni, în ordinea priorității și închis implicit',async()=>{
  mocks.load.mockResolvedValue({data:data(mixed),sentence:null});const host=await render();
  expect(headers(host)).toEqual(['Lead-uri necontactate (7)','Anunțuri particulari noi (3)']);
  expect([...host.querySelectorAll('button[aria-expanded]')].every(b=>b.getAttribute('aria-expanded')==='false')).toBe(true);
  expect(host.querySelectorAll('li')).toHaveLength(0);
  for(const kind of ['new_lead','map']){expect(group(host,kind).textContent).toContain('Vezi toate');expect(group(host,kind).textContent).toContain('Ignoră toate');}
 });
 it('un click deschide grupul cu primele acțiuni, iar „Vezi toate” arată lista completă fără o nouă citire',async()=>{
  mocks.load.mockResolvedValue({data:data(mixed),sentence:null});const host=await render();
  await click(host,'Lead-uri necontactate');
  expect(group(host,'new_lead').querySelectorAll('li')).toHaveLength(5);
  expect(group(host,'map').querySelectorAll('li')).toHaveLength(0);
  const first=group(host,'new_lead').querySelector('li');
  expect(first?.textContent).toContain('Lead 0');
  for(const text of ['Deschide lead','Amână 1 zi','Ignoră'])expect(first?.textContent).toContain(text);
  await click(group(host,'new_lead'),'Vezi toate');
  expect(group(host,'new_lead').querySelectorAll('li')).toHaveLength(7);
  expect([...group(host,'new_lead').querySelectorAll('li')].map(li=>li.textContent?.match(/Lead \d/)?.[0])).toEqual(rows.map(r=>r.title));
  // Doar cele două citiri de la deschidere: lista păstrată și lista nouă.
  expect(mocks.load.mock.calls.map(c=>c[0])).toEqual([{data:{cached:true}},{data:{}}]);
 });
 it('„Ignoră toate” ignoră doar grupul ales, o singură dată, apoi recitește lista',async()=>{
  mocks.load.mockResolvedValue({data:data(mixed),sentence:null});mocks.ignoreGroup.mockImplementation(async()=>{mocks.load.mockResolvedValue({data:data(rows),sentence:null});return {ok:true,ignored:3};});
  const host=await render();await click(group(host,'map'),'Ignoră toate');
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,30));});
  expect(mocks.ignoreGroup).toHaveBeenCalledExactlyOnceWith({data:{kind:'map',actionIds:['map:0','map:1','map:2']}});
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.load).toHaveBeenLastCalledWith({data:{refresh:true}});
  expect(headers(host)).toEqual(['Lead-uri necontactate (7)']);
 });
});
describe('Home actions controls',()=>{
 it.each(['snooze','ignore'] as const)('saves %s for the current user and reads the refreshed list back',async(mode)=>{
  mocks.load.mockResolvedValue({data:data(),sentence:null});mocks.save.mockImplementation(async()=>{mocks.load.mockResolvedValue({data:data(rows.slice(1)),sentence:null});return {ok:true};});
  const host=await render();await click(host,'Lead-uri necontactate');
  const first=host.querySelector('li');if(!first)throw new Error('Acțiune lipsă');
  await click(first,mode==='snooze'?'Amână 1 zi':'Ignoră');
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,30));});
  expect(mocks.save).toHaveBeenCalledExactlyOnceWith({data:{actionId:'lead:0',mode}});
  expect(host.querySelector('li')?.textContent).toContain('Lead 1');
  expect(headers(host)).toEqual(['Lead-uri necontactate (6)']);
  expect(mocks.load).toHaveBeenLastCalledWith({data:{refresh:true}});
 });
 it('refresh reads changed facts without a new initial-generation request',async()=>{
  mocks.load.mockResolvedValue({data:data(),sentence:null});const host=await render();
  mocks.load.mockResolvedValue({data:data([]),sentence:null});await click(host,'Actualizează');
  expect(mocks.load).toHaveBeenLastCalledWith({data:{refresh:true}});
  expect(headers(host)).toEqual([]);
  expect(host.textContent).toContain('Nimic de rezolvat acum.');
 });
});

describe('TA1 — listă imediată, încărcare parțială și rânduri care dispar pe loc',()=>{
 const later=<T,>()=>{let resolve!:(v:T)=>void;let reject!:(e:Error)=>void;const promise=new Promise<T>((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
 const settle=()=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,30));});
 it('arată imediat lista de azi păstrată, marcată „Se actualizează…”, apoi o înlocuiește cu cea nouă',async()=>{
  const fresh=later<{data:ActionData;sentence:null}>();
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean}})=>input.cached?Promise.resolve({data:data(rows.slice(0,3)),sentence:null}):fresh.promise);
  const host=await render();
  expect(headers(host)).toEqual(['Lead-uri necontactate (3)']);
  expect(host.textContent).toContain('Se actualizează…');
  expect(host.querySelector('[data-testid="home-actions-skeleton"]')).toBeNull();
  await act(async()=>{fresh.resolve({data:data(rows),sentence:null});await new Promise(resolve=>setTimeout(resolve,30));});
  expect(headers(host)).toEqual(['Lead-uri necontactate (7)']);
  expect(host.textContent).not.toContain('Se actualizează…');
 });
 it('fără listă păstrată arată scheletul, iar eroarea nu ascunde lista păstrată',async()=>{
  const fresh=later<{data:ActionData;sentence:null}>();
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean}})=>input.cached?Promise.resolve(null):fresh.promise);
  const host=await render();
  expect(host.querySelector('[data-testid="home-actions-skeleton"]')).not.toBeNull();
  expect(host.textContent).not.toContain('Se actualizează…');
  act(()=>root?.unmount());root=null;document.body.innerHTML='';
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean}})=>input.cached?Promise.resolve({data:data(rows.slice(0,2)),sentence:null}):Promise.reject(new Error('timeout')));
  const failed=await render();
  expect(headers(failed)).toEqual(['Lead-uri necontactate (2)']);
  expect(failed.querySelector('[role="alert"]')?.textContent).toContain('Acțiunile nu au putut fi actualizate');
 });
 it('o încărcare parțială arată acțiunile găsite, nota scurtă și „Reîncearcă”',async()=>{
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean;refresh?:boolean}})=>Promise.resolve(input.cached?null:{data:{...data(rows.slice(0,4)),...(input.refresh?{}:{partial:true})},sentence:null}));
  const host=await render();
  expect(headers(host)).toEqual(['Lead-uri necontactate (4)']);
  const note=host.querySelector('[data-testid="home-actions-partial"]');
  expect(note?.textContent).toContain('O parte din acțiuni nu s-a putut încărca.');
  expect(host.querySelector('[role="alert"]')).toBeNull();
  await click(note as HTMLElement,'Reîncearcă');
  expect(mocks.load).toHaveBeenLastCalledWith({data:{refresh:true}});
  expect(host.querySelector('[data-testid="home-actions-partial"]')).toBeNull();
 });
 it.each(['Ignoră','Amână 1 zi'])('„%s”: rândul dispare înainte de răspunsul serverului și revine dacă salvarea eșuează',async(label)=>{
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean}})=>Promise.resolve(input.cached?null:{data:data(),sentence:null}));
  const pending=later<{ok:true}>();mocks.save.mockReturnValue(pending.promise);
  const host=await render();await click(host,'Lead-uri necontactate');
  const first=host.querySelector('li');if(!first)throw new Error('Acțiune lipsă');
  await click(first,label);
  expect(host.querySelector('li')?.textContent).toContain('Lead 1');
  expect(headers(host)).toEqual(['Lead-uri necontactate (6)']);
  // Lista nu este recitită cât timp salvarea e în curs.
  expect(mocks.load.mock.calls.some(c=>c[0].data.refresh)).toBe(false);
  await act(async()=>{pending.reject(new Error('refuzat'));await new Promise(resolve=>setTimeout(resolve,30));});
  expect(host.querySelector('li')?.textContent).toContain('Lead 0');
  expect(headers(host)).toEqual(['Lead-uri necontactate (7)']);
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  expect(mocks.load.mock.calls.some(c=>c[0].data.refresh)).toBe(false);
 });
 it('două rânduri ignorate repede rămân ascunse chiar dacă o listă mai veche sosește între timp',async()=>{
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean}})=>Promise.resolve(input.cached?null:{data:data(),sentence:null}));
  mocks.save.mockResolvedValue({ok:true});
  const host=await render();await click(host,'Lead-uri necontactate');
  const items=host.querySelectorAll('li');
  await click(items[0] as HTMLElement,'Ignoră');
  await click(host.querySelector('li') as HTMLElement,'Ignoră');
  await settle();
  expect(mocks.save.mock.calls.map(c=>c[0].data.actionId)).toEqual(['lead:0','lead:1']);
  // Serverul întoarce încă lista veche (mock), dar rândurile ignorate nu reapar.
  expect(host.querySelector('li')?.textContent).toContain('Lead 2');
  expect(headers(host)).toEqual(['Lead-uri necontactate (5)']);
 });
 it('„Ignoră toate”: grupul dispare imediat și revine dacă salvarea eșuează',async()=>{
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean}})=>Promise.resolve(input.cached?null:{data:data(mixed),sentence:null}));
  const pending=later<{ok:true;ignored:number}>();mocks.ignoreGroup.mockReturnValue(pending.promise);
  const host=await render();await click(group(host,'map'),'Ignoră toate');
  expect(headers(host)).toEqual(['Lead-uri necontactate (7)']);
  await act(async()=>{pending.reject(new Error('refuzat'));await new Promise(resolve=>setTimeout(resolve,30));});
  expect(headers(host)).toEqual(['Lead-uri necontactate (7)','Anunțuri particulari noi (3)']);
 });
});

describe('TA2 — lista nu așteaptă prețurile',()=>{
 const later=<T,>()=>{let resolve!:(v:T)=>void;let reject!:(e:Error)=>void;const promise=new Promise<T>((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
 const settle=()=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,30));});
 const price=(n:number,entityKey=`property:${n}`):HomeAction=>({id:`price_review:${n}`,entityKey,kind:'price_review',title:`Apartament ${n}`,reason:'Preț cu peste 10% peste mediana ofertelor comparabile.',to:'/app/properties/x',button:'Revizuiește prețul',at:`2026-11-0${n}`,agentId:'agent',source:null,propertyTitle:`Apartament ${n}`,ageHours:900});
 const owner:HomeAction={id:'owner:2',entityKey:'property:2',kind:'owner',title:'Apartament 2',reason:'Fără activitate cu proprietarul.',to:'/app/properties/x',button:'Deschide anunț',at:'2026-10-01',agentId:'agent',source:null,propertyTitle:'Apartament 2',ageHours:900};
 const waitingPrices=(input:{cached?:boolean})=>Promise.resolve(input.cached?null:{data:{...data([...rows,owner]),pricesPending:true},sentence:null});
 it('lista apare imediat, iar acțiunile de preț se adaugă când sunt gata',async()=>{
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean}})=>waitingPrices(input));
  const pending=later<{actions:HomeAction[];pending:boolean}>();mocks.prices.mockReturnValue(pending.promise);
  const host=await render();
  expect(headers(host)).toEqual(['Lead-uri necontactate (7)','Proprietari de contactat (1)']);
  expect(host.textContent).toContain('Se actualizează…');
  expect(host.querySelector('[data-testid="home-actions-skeleton"]')).toBeNull();
  expect(mocks.prices).toHaveBeenCalledExactlyOnceWith({data:{}});
  await act(async()=>{pending.resolve({actions:[price(1),price(2)],pending:false});await new Promise(resolve=>setTimeout(resolve,30));});
  // Pe anunțul 2, acțiunea de preț ia locul celei cu prioritate mai mică, la fel ca în lista calculată întreagă.
  expect(headers(host)).toEqual(['Lead-uri necontactate (7)','Prețuri de revizuit (2)']);
  expect(host.textContent).not.toContain('Se actualizează…');
  expect(host.querySelector('[data-testid="home-actions-partial"]')).toBeNull();
  expect(mocks.prices).toHaveBeenCalledTimes(1);
 });
 it('fără estimări de făcut, cardul nu cere prețurile',async()=>{
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean}})=>Promise.resolve(input.cached?null:{data:data(),sentence:null}));
  await render();
  expect(mocks.prices).not.toHaveBeenCalled();
 });
 it('prețurile căzute lasă lista pe ecran, cu nota scurtă; „Reîncearcă” cere doar prețurile',async()=>{
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean}})=>waitingPrices(input));
  mocks.prices.mockRejectedValueOnce(new Error('timeout')).mockResolvedValue({actions:[price(1)],pending:false});
  const host=await render();
  expect(headers(host)).toEqual(['Lead-uri necontactate (7)','Proprietari de contactat (1)']);
  expect(host.querySelector('[role="alert"]')).toBeNull();
  const note=host.querySelector('[data-testid="home-actions-partial"]');
  expect(note?.textContent).toContain('O parte din acțiuni nu s-a putut încărca.');
  const lists=mocks.load.mock.calls.length;
  await click(note as HTMLElement,'Reîncearcă');
  expect(mocks.load.mock.calls.length).toBe(lists);
  expect(mocks.prices).toHaveBeenCalledTimes(2);
  expect(headers(host)).toEqual(['Lead-uri necontactate (7)','Prețuri de revizuit (1)','Proprietari de contactat (1)']);
  expect(host.querySelector('[data-testid="home-actions-partial"]')).toBeNull();
 });
 it('prețurile întârziate se cer din nou, de un număr limitat de ori, apoi rămâne nota',async()=>{
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean}})=>waitingPrices(input));
  mocks.prices.mockResolvedValueOnce({actions:[price(1)],pending:true}).mockResolvedValueOnce({actions:[price(1),price(3)],pending:false});
  const host=await render();
  expect(mocks.prices).toHaveBeenCalledTimes(2);
  expect(headers(host)).toEqual(['Lead-uri necontactate (7)','Prețuri de revizuit (2)','Proprietari de contactat (1)']);
  act(()=>root?.unmount());root=null;document.body.innerHTML='';mocks.prices.mockReset();
  mocks.prices.mockResolvedValue({actions:[price(1)],pending:true});
  const slow=await render();
  expect(mocks.prices).toHaveBeenCalledTimes(5);
  expect(headers(slow)).toEqual(['Lead-uri necontactate (7)','Prețuri de revizuit (1)','Proprietari de contactat (1)']);
  expect(slow.querySelector('[data-testid="home-actions-partial"]')?.textContent).toContain('O parte din acțiuni nu s-a putut încărca.');
 });
 it('„Actualizează” reface estimările; reîmprospătarea de după „Ignoră” le păstrează pe cele de azi',async()=>{
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean}})=>waitingPrices(input));
  mocks.prices.mockResolvedValue({actions:[price(1)],pending:false});mocks.save.mockResolvedValue({ok:true});
  const host=await render();await click(host,'Lead-uri necontactate');
  await click(host.querySelector('li') as HTMLElement,'Ignoră');await settle();
  expect(mocks.prices).toHaveBeenLastCalledWith({data:{}});
  await click(host,'Actualizează');await settle();
  expect(mocks.prices).toHaveBeenLastCalledWith({data:{refresh:true}});
 });
 it('la părăsirea paginii, cererile în curs sunt oprite',async()=>{
  mocks.load.mockImplementation(({data:input}:{data:{cached?:boolean}})=>input.cached?Promise.resolve(null):new Promise(()=>undefined));
  await render();
  const sent=mocks.signals.filter((signal):signal is AbortSignal=>!!signal);
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.every(signal=>!signal.aborted)).toBe(true);
  act(()=>root?.unmount());root=null;await settle();
  expect(sent.at(-1)?.aborted).toBe(true);
 });
});
