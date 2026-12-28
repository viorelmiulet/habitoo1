import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Ciorna de abordare pentru agentul apelant: comutatorul agenției, creditele și verificarea textului, la fel pentru site și telefon. Nu trimite nimic. */
export async function ownerApproachForUser(db:SupabaseClient<Database>,userId:string,id:string,kind:'map'|'argus'):Promise<{ok:true;text:string}|{ok:false;message:string}>{
  const {data:org,error}=await db.rpc('current_org');if(error || !org)return {ok:false,message:'Agenția nu este disponibilă.'};
  const {isAiFeatureEnabled}=await import('@/lib/ai/features/features.server');
  if(!await isAiFeatureEnabled(org,'ai_crm'))return {ok:false,message:'Funcția AI este dezactivată.'};
  if(kind==='map' && !UUID.test(id))return {ok:false,message:'Anunțul nu este disponibil.'};
  try{const {approachDraft}=await import('./approach.server');return {ok:true,text:await approachDraft(db,userId,org,id,kind)};}
  catch(error){const {safeAiProviderMessage}=await import('@/lib/ai/providers/types');return {ok:false,message:safeAiProviderMessage(error)};}
}
