import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireActiveOrgAuth } from '@/lib/org-access';
import { ACTION_ORDER } from './actions';
/** `cached`: doar lista calculată cel mai recent azi (sau null), fără nicio recalculare. */
export const getDailyBrief=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((d:unknown)=>z.object({refresh:z.boolean().optional(),agentId:z.string().uuid().optional(),cached:z.boolean().optional()}).parse(d)).handler(async({data,context})=>{
 const {dailyActions,cachedDailyActions}=await import('./service.server');
 if(data.cached)return cachedDailyActions(context.supabase,context.userId);
 return dailyActions(context.supabase,context.userId,{...(data.refresh?{refresh:true}:{}),...(data.agentId?{agentId:data.agentId}:{})});
});
export const setHomeActionPreference=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((d:unknown)=>z.object({actionId:z.string().min(1).max(150),mode:z.enum(['snooze','ignore']),agentId:z.string().uuid().optional()}).parse(d)).handler(async({data,context})=>{
 const {saveActionPreference}=await import('./preferences.server');
 return saveActionPreference(context.supabase,context.userId,{actionId:data.actionId,mode:data.mode,...(data.agentId?{agentId:data.agentId}:{})});
});
/** „Ignoră toate” pe un grup: aceeași preferință ca „Ignoră”, pentru acțiunile de tipul ales arătate în pagină. */
export const ignoreHomeActionGroup=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((d:unknown)=>z.object({kind:z.enum(ACTION_ORDER),actionIds:z.array(z.string().min(1).max(150)).max(5000).optional(),agentId:z.string().uuid().optional()}).parse(d)).handler(async({data,context})=>{
 const {ignoreActionGroup}=await import('./preferences.server');
 return ignoreActionGroup(context.supabase,context.userId,{kind:data.kind,...(data.actionIds?{actionIds:data.actionIds}:{}),...(data.agentId?{agentId:data.agentId}:{})});
});
