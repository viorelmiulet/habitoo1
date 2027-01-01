import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { agencyFieldsPrinted } from './agency-readiness';
import { commissionText } from './c5';
import { compareContractValues,checkContractBody,type CheckValue,type ContractCheckIssue } from './check';
import { fullPropertyAddress,printedCommission } from './printed';
import { sameCui } from '@/lib/company-vat';
import { templateVariables } from './templates';
const object=(v:unknown):Record<string,unknown>=>v && typeof v==='object' && !Array.isArray(v)?v as Record<string,unknown>:{};
const value=(v:unknown):string|number|null=>typeof v==='string' || typeof v==='number'?v:null;
const fold=(v:string|number|null)=>String(v??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[\s,.;]+/g,' ').trim();
/** Valoarea din contract este una dintre formele în care aplicația însăși scrie valoarea sursei: atunci se compară cu ea însăși. */
const oneOf=(contract:string|number|null,forms:(string|null|undefined)[],fallback:string|number|null)=>{
  const found=forms.find(form=>form && fold(form)!=='' && fold(form)===fold(contract));
  return found??fallback;
};
const blanks=(text:string)=>(text.replace(/\{\{[^}]*\}\}/g,'').match(/_{3,}/g)??[]).length;
/**
 * CR4: ce tipărește textul acestui contract. Reprezentarea exclusivă și închirierea își scriu textul din date; celelalte
 * tipuri îl iau din șablon, deci o valoare pe care șablonul nu o tipărește nu este căutată în text.
 */
function printed(kind:string,template:string|null){
  if(kind==='exclusive_representation')return {price:true,commission:true,address:false,agencyCui:true,staticBlanks:0};
  if(kind==='rent_agreement')return {price:true,commission:false,address:false,agencyCui:false,staticBlanks:0};
  if(template===null)return {price:false,commission:false,address:false,agencyCui:false,staticBlanks:null};
  const used=new Set(templateVariables(template));
  return {price:used.has('contract.pret'),commission:used.has('contract.comision'),address:used.has('proprietate.adresa'),
    agencyCui:agencyFieldsPrinted({kind,templateBody:template}).includes('cui'),staticBlanks:blanks(template)};
}
export async function checkContractSources(db:SupabaseClient<Database>,c:Database['public']['Tables']['contracts']['Row']):Promise<{issues:ContractCheckIssue[];checked:number}>{
  const d=object(c.data),fields=object(d['fields']),exclusive=object(d['exclusiveProperty']),rental=object(d['rental']);
  const {data:template}=c.template_id?await db.from('contract_templates').select('body').eq('id',c.template_id).maybeSingle():{data:null};
  const prints=printed(c.kind,template?.body??null);
  const values:CheckValue[]=[];
  const bodyValues:{field:string;label:string;value:string|number|null}[]=[];
  if(prints.price)bodyValues.push({field:'bodyPrice',label:'Preț',value:c.price});
  if(prints.commission)bodyValues.push({field:'bodyCommission',label:'Comision',value:c.commission});
  const issues:ContractCheckIssue[]=[];
  // Fișa de vizionare are lista ei de imobile, nu o singură proprietate asociată.
  const viewingList=c.kind==='viewing' && Array.isArray(d['viewingProperties']) && d['viewingProperties'].length>0;
  if(c.property_id){
    const {data:p,error}=await db.from('properties').select('address,street,street_number,city,county,surface,usable_surface,price,commission,currency').eq('id',c.property_id).eq('organization_id',c.organization_id).is('deleted_at',null).maybeSingle();
    if(error || !p)issues.push({field:'property',source:'proprietate',kind:'unavailable',message:'Proprietatea asociată nu este accesibilă.'});
    else{
      const address=value(fields['propertyAddress']??rental['propertyAddress']);
      const surface=value(exclusive['usableSurface']??exclusive['surface']??fields['surface'])??bodyNumber(c.body,/(?:suprafa[tț]a(?:\s+util[aă])?)\s*(?:de|:)?\s*([\d.,]+)/i);
      const commission=p.commission==null?null:printedCommission(p.commission);
      values.push(
        {field:'price',label:'Preț',contract:c.price,reference:p.price,source:'proprietatea asociată'},
        {field:'currency',label:'Monedă',contract:c.currency,reference:p.currency,source:'proprietatea asociată'},
        // Comisionul proprietății, în formele în care îl scrie fereastra „Document nou” („3%”, „3% + TVA din prețul de vânzare”).
        {field:'commission',label:'Comision',contract:c.commission,reference:oneOf(c.commission,[commission,commissionText(commission,'vânzare'),commissionText(commission,'închiriere')],commission),source:'proprietatea asociată',required:['commission','exclusive_representation'].includes(c.kind)},
        // Adresa: cu sau fără localitate și județ. Unde contractul nu are adresa lui, textul o ia din proprietate.
        {field:'propertyAddress',label:'Adresă proprietate',contract:address,reference:oneOf(address,[p.address,fullPropertyAddress(p),[p.address,p.city,p.county].filter(Boolean).join(', ')],rental['propertyAddress']?fullPropertyAddress(p):p.address),source:'proprietatea asociată',required:false},
        {field:'surface',label:'Suprafață',contract:surface,reference:p.usable_surface??p.surface,source:'proprietatea asociată',required:c.kind==='exclusive_representation'}
      );
      if(address===null && prints.address)bodyValues.push({field:'bodyPropertyAddress',label:'Adresă proprietate',value:p.address});
      if(c.kind==='exclusive_representation')values.push({field:'street',label:'Stradă proprietate',contract:value(exclusive['street']),reference:p.street,source:'proprietatea asociată'},{field:'streetNumber',label:'Număr stradă',contract:value(exclusive['streetNumber']),reference:p.street_number,source:'proprietatea asociată'},{field:'city',label:'Localitate proprietate',contract:value(exclusive['locality']),reference:p.city,source:'proprietatea asociată'});
    }
  }else if(!viewingList && c.kind!=='reservation')issues.push({field:'property',source:'proprietate',kind:'unavailable',message:'Contractul nu are o proprietate asociată.'});
  const {data:parties,error:pe}=await db.from('contract_parties').select('id,role,contact_id,full_name,address,cnp_enc').eq('contract_id',c.id).eq('organization_id',c.organization_id);
  if(pe)throw new Error('Părțile contractului nu au putut fi citite.');
  const {decryptPii}=await import('./crypto.server');
  for(const party of parties??[]){
    // Agentul semnează pentru agenție: nu este un contact și numele lui nu face parte din text.
    if(party.role==='agent')continue;
    bodyValues.push({field:`bodyName:${party.id}`,label:'Nume semnatar',value:party.full_name});
    if(!party.contact_id){issues.push({field:`party:${party.id}`,source:'contact',kind:'unavailable',message:'Partea contractului nu are un contact asociat.'});continue;}
    const {data:contact}=await db.from('contacts').select('first_name,last_name,company').eq('id',party.contact_id).eq('organization_id',c.organization_id).maybeSingle();
    values.push({field:`name:${party.id}`,label:'Nume semnatar',contract:party.full_name,reference:contact?[contact.first_name,contact.last_name].filter(Boolean).join(' '):null,source:'contactul asociat'});
    const {data:access,error:ae}=await db.rpc('can_access_contact_identity',{_contact_id:party.contact_id});
    if(ae || access!==true){issues.push({field:`identity:${party.id}`,source:'act scanat',kind:'unavailable',message:'Identitatea din act nu este accesibilă.'});continue;}
    bodyValues.push({field:`bodyId:${party.id}`,label:'CNP/CUI semnatar',value:decryptPii(party.cnp_enc)});
    const {data:identity}=await db.from('contact_identities').select('full_name,address,cnp_enc,extracted_at').eq('contact_id',party.contact_id).maybeSingle();
    values.push({field:`idName:${party.id}`,label:'Nume semnatar',contract:party.full_name,reference:identity?.full_name??null,source:'identitatea confirmată din act'},
      {field:`idAddress:${party.id}`,label:'Adresă semnatar',contract:party.address,reference:identity?.address??null,source:'identitatea confirmată din act'},
      {field:`cnp:${party.id}`,label:'CNP/CUI semnatar',contract:decryptPii(party.cnp_enc),reference:identity?.cnp_enc?decryptPii(identity.cnp_enc):null,source:'identitatea confirmată din act'});
    if(!identity?.extracted_at)issues.push({field:`scan:${party.id}`,source:'act scanat',kind:'unavailable',message:'Nu există un act scanat confirmat pentru această parte.'});
  }
  const {data:org}=await db.from('organizations').select('cui').eq('id',c.organization_id).maybeSingle();
  // TV2: „RO123” și „123” sunt același CUI; forma tipărită depinde de starea de TVA de la data contractului.
  const agencyCui=value(object(d['agency'])['cui']);
  values.push({field:'agencyCui',label:'CUI agenție',contract:agencyCui,reference:sameCui(agencyCui,org?.cui)?agencyCui:org?.cui??null,source:'datele agenției'});
  if(prints.agencyCui)bodyValues.push({field:'bodyAgencyCui',label:'CUI agenție',value:value(object(d['agency'])['cui'])});
  // Numărul tipărit se pune la generarea documentului; nu este un câmp necompletat.
  const placeholders=(c.body.match(/\{\{[^}]+\}\}/g)??[]).filter(found=>!/^\{\{\s*contract\.(serie|numar|serie_numar|numar_intern)\s*\}\}$/i.test(found));
  if(placeholders.length)issues.push({field:'body',source:'contract',kind:'missing',message:'Documentul conține câmpuri de șablon necompletate.'});
  // Liniile de completat de mână scrise în șablon sunt intenționate; se semnalează doar cele rămase din valori lipsă.
  if(prints.staticBlanks!==null && blanks(c.body)>prints.staticBlanks)issues.push({field:'bodyBlanks',source:'contract',kind:'missing',message:'Textul documentului conține spații necompletate.'});
  return {issues:[...issues,...compareContractValues(values),...checkContractBody(c.body,bodyValues)],checked:values.length+bodyValues.length};
}
function bodyNumber(text:string,pattern:RegExp):number|null{const match=pattern.exec(text)?.[1];if(!match)return null;const n=Number(match.replace(',','.'));return Number.isFinite(n)?n:null;}
