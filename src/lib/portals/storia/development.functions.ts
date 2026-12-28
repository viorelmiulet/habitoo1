import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import {requireActiveOrgAuth} from '@/lib/org-access';
export const getDevelopmentPublishing=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
 return (await import('./development-publishing.server')).getDevelopmentPublishingCore(context.supabase,data.id);
});
export const requestDevelopmentPublishing=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid(),withdraw:z.boolean().default(false)}).parse(v)).handler(async({data,context})=>{
 const {error}=await context.supabase.rpc('request_storia_development',{_id:data.id,_withdraw:data.withdraw});if(error)throw new Error(error.message);return {ok:true};
});
