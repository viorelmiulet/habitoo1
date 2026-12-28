// Starea Storia a unui ansamblu (cont dezvoltator), citită cu drepturile apelantului: aceeași citire pentru site și telefon.
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Database} from '@/integrations/supabase/types';
import {missingInvestmentFields} from './investment-readiness';
export async function getDevelopmentPublishingCore(supabase:SupabaseClient<Database>,id:string){
 const context={supabase};const data={id};
 const {data:d,error}=await context.supabase.from('developments').select('*').eq('id',data.id).single();if(error||!d)throw new Error('Ansamblu inaccesibil.');
 const {readInvestmentData}=await import('./investment-data.server');
 const investment=await readInvestmentData(context.supabase,d);
 const missingFields=missingInvestmentFields(d,{imageCount:investment.imageCount,price:investment.price,currency:investment.currency,email:investment.agent?.email??null});
 const {loadStoriaTokens}=await import('./oauth.server');
 const connected=Boolean(await loadStoriaTokens(d.organization_id,'developer'));
 const {data:publication}=await context.supabase.from('development_portal_publications').select('*').eq('development_id',d.id).eq('portal','storia').maybeSingle();
 const {data:units}=await context.supabase.from('storia_development_units').select('*').eq('development_id',d.id);
 return {connected,publication,units:units??[],missingFields,contactAgent:investment.agent?{name:investment.agent.full_name,phone:investment.agent.phone}:null};
}
