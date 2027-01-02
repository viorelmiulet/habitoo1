import { createServerFn } from '@tanstack/react-start';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Database } from '@/integrations/supabase/types';
import { requireActiveOrgAuth } from './org-access';
import type { NeutralOffer } from './neutral-offer';
import { publicRead } from './public-read';
// Logica stă în `neutral-offer.server.ts`, folosită și de aplicația de telefon.
const propertyInput=z.object({propertyId:z.string().uuid()});
const codeSchema=z.string().regex(/^[a-f0-9]{48}$/);
const sendInput=propertyInput.extend({code:codeSchema,recipientAgentId:z.string().uuid().nullable().optional(),recipientName:z.string().trim().max(200),channel:z.enum(['whatsapp','email','sms','copy']),recipient:z.string().trim().max(320),message:z.string().trim().min(1).max(10000),sendKey:z.string().uuid(),confirmed:z.boolean().optional()});
export type CollaboratorSendInput=z.infer<typeof sendInput>;
export const getCollaboratorOfferDraft=createServerFn({method:'GET'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>propertyInput.parse(v)).handler(async ({ data, context }) => (await import("./neutral-offer.server")).collaboratorOfferDraftCore(context as never, data));
export const createCollaboratorOfferLink=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>propertyInput.parse(v)).handler(async ({ data, context }) => (await import("./neutral-offer.server")).createCollaboratorOfferLinkCore(context as never, data));
export const revokeCollaboratorOfferLink=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>propertyInput.extend({code:codeSchema}).parse(v)).handler(async ({ data, context }) => (await import("./neutral-offer.server")).revokeCollaboratorOfferLinkCore(context as never, data));
export const previewCollaboratorOfferSend=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>sendInput.parse(v)).handler(async ({ data, context }) => (await import("./neutral-offer.server")).previewCollaboratorOfferCore(context as never, data));
export const sendCollaboratorOffer=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>sendInput.parse(v)).handler(async ({ data, context }) => (await import("./neutral-offer.server")).sendCollaboratorOfferCore(context as never, data));
export const getNeutralOffer=createServerFn({method:'GET'}).inputValidator((v:unknown)=>z.object({code:z.string().max(100)}).parse(v)).handler(async({data}):Promise<NeutralOffer|null>=>{
 if(!codeSchema.safeParse(data.code).success)return null;
 const key=process.env['SUPABASE_PUBLISHABLE_KEY'];const url=process.env['SUPABASE_URL'];if(!key||!url)return null;
 const db=createClient<Database>(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>{const headers=new Headers(init?.headers);if(key.startsWith('sb_')&&headers.get('Authorization')===`Bearer ${key}`)headers.delete('Authorization');headers.set('apikey',key);return fetch(input,{...init,headers});}}});
 return publicRead('neutral offer',async()=>{const {data:offer,error}=await db.rpc('public_neutral_offer',{_code:data.code});if(error)throw error;return offer as NeutralOffer|null;},null);
});
