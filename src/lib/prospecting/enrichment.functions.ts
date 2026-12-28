import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireActiveOrgAuth } from '@/lib/org-access';
const ref=z.object({id:z.string().min(1).max(100),kind:z.enum(['map','argus'])});
export const generateOwnerApproach=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((d:unknown)=>ref.parse(d)).handler(async({data,context}):Promise<{ok:true;text:string}|{ok:false;message:string}>=>{
  const {ownerApproachForUser}=await import('./approach-for-user.server');
  return ownerApproachForUser(context.supabase,context.userId,data.id,data.kind);
});
export const findPossiblePropertyDuplicates=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((d:unknown)=>z.object({id:z.string().uuid(),kind:z.enum(['map','property'])}).parse(d)).handler(async({data,context})=>{
  const {data:org,error}=await context.supabase.rpc('current_org');if(error || !org)throw new Error('Agenția nu este disponibilă.');
  const {isAiFeatureEnabled}=await import('@/lib/ai/features/features.server');
  if(!await isAiFeatureEnabled(org,'ai_crm'))return null;
  const {data:admin,error:roleError}=await context.supabase.rpc('is_org_admin');if(roleError)throw new Error('Accesul nu a putut fi verificat.');
  const {findPropertyDuplicates}=await import('./property-duplicates.server');
  return findPropertyDuplicates(context.supabase,org,admin===true?null:context.userId,data.kind,data.id);
});