// @vitest-environment jsdom
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {beforeEach,it,expect,vi} from 'vitest';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {DevelopmentPublishing} from './DevelopmentPublishing';
Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
const mocks=vi.hoisted(()=>({result:{connected:false,publication:null,units:[],missingFields:[] as string[],contactAgent:null as {name:string;phone:string|null}|null},send:vi.fn()}));
vi.mock('@tanstack/react-start',()=>({useServerFn:(f:unknown)=>f}));
vi.mock('@/lib/portals/storia/development.functions',()=>({getDevelopmentPublishing:async()=>mocks.result,requestDevelopmentPublishing:mocks.send}));
vi.mock('@/lib/developments/portal-selections.functions',()=>({getDevelopmentPortalSelections:async()=>({portals:[{id:'storia',name:'Storia'}],selections:[],activeJobs:[],job:null}),getDevelopmentPortalStates:async()=>({portals:[]}),setDevelopmentPortalSelections:vi.fn(),resumeDevelopmentPortalUnits:vi.fn()}));
beforeEach(()=>{mocks.result={connected:false,publication:null,units:[],missingFields:[],contactAgent:null};vi.clearAllMocks();});
async function renderPublishing(check:(c:HTMLDivElement)=>void){
 const c=document.createElement('div');document.body.append(c);const root=createRoot(c);const qc=new QueryClient({defaultOptions:{queries:{retry:false}}});
 try{
  await act(async()=>{root.render(<QueryClientProvider client={qc}><DevelopmentPublishing id="d" editable/></QueryClientProvider>);});
  await act(async()=>{await new Promise(r=>setTimeout(r,30));});
  check(c);
 }finally{await act(async()=>root.unmount());c.remove();qc.clear();}
}
it('cu contul agenției singur butonul investiției este dezactivat',async()=>{
 await renderPublishing(c=>{const b=[...c.querySelectorAll('button')].find(b=>b.textContent==='Publică pe Storia');expect(b?.disabled).toBe(true);expect(c.textContent).toContain('contul agenției nu poate publica ansambluri');});
});
it('afișează toate lipsurile și nota fără să blocheze butonul de publicare',async()=>{
 mocks.result.connected=true;
 mocks.result.missingFields=['Descriere','Suprafață minimă (m²)','Suprafață maximă (m²)','Preț minim pe m²'];
 await renderPublishing(c=>{expect(c.textContent).toContain('Storia va refuza ansamblul până completezi: Descriere, Suprafață minimă (m²), Suprafață maximă (m²), Preț minim pe m².');expect(c.textContent).toContain('Fără descriere și fotografie, unele portaluri nu afișează pagina ansamblului.');expect([...c.querySelectorAll('button')].find(b=>b.textContent==='Publică pe Storia')?.disabled).toBe(false);expect(mocks.send).not.toHaveBeenCalled();});
});
it('nota apare și când lipsește numai fotografia',async()=>{
 mocks.result.missingFields=['Fotografie'];
 await renderPublishing(c=>expect(c.textContent).toContain('Fără descriere și fotografie, unele portaluri nu afișează pagina ansamblului.'));
});
it('ansamblul complet nu afișează avertismente',async()=>{
 await renderPublishing(c=>{expect(c.textContent).not.toContain('Storia va refuza');expect(c.textContent).not.toContain('Fără descriere și fotografie');});
});
it("afișează contactul informativ fără a trimite publicări",async()=>{
 mocks.result.contactAgent={name:"Creator fictiv",phone:"0700000001"};
 await renderPublishing(c=>{expect(c.textContent).toContain("Contact pe portaluri: Creator fictiv, 0700000001");expect(mocks.send).not.toHaveBeenCalled();});
});

it('EX2: investiția și unitatea expirate apar ca „Expirat pe Storia”, nu „În așteptarea Storia”',async()=>{
 mocks.result.connected=true;
 Object.assign(mocks.result,{publication:{status:'expired',external_uuid:'inv',last_error:null},units:[{id:'u1',transaction_kind:'sale',status:'expired',last_error:null}]});
 await renderPublishing(c=>{
  expect(c.textContent).not.toContain('În așteptarea Storia');
  expect(c.querySelector('tbody tr')?.textContent).toContain('Expirat pe Storia');
  expect([...c.querySelectorAll('p')].some(p=>p.textContent==='Expirat pe Storia')).toBe(true);
  // Republicarea rămâne la cererea utilizatorului: butonul este activ, dar nimic nu pornește singur.
  expect([...c.querySelectorAll('button')].find(b=>b.textContent==='Publică pe Storia')?.disabled).toBe(false);
  expect(mocks.send).not.toHaveBeenCalled();
 });
});
