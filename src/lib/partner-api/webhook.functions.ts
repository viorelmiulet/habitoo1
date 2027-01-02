import {createServerFn} from '@tanstack/react-start';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
import {z} from 'zod';
const input=z.object({portal:z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),environment:z.enum(['test','live'])});
export const partnerWebhookOverview=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator(input).handler(async({data,context})=>{
 const access=await context.supabase.rpc('is_superadmin');if(access.error||access.data!==true)throw new Error('Acces refuzat.');
 const {partnerWebhookOverviewCore}=await import('./webhook-admin.server');return partnerWebhookOverviewCore(data);
});
export const partnerWebhookAdminAction=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(input.extend({action:z.enum(['test','reactivate'])})).handler(async({data,context})=>{
 const access=await context.supabase.rpc('is_superadmin');if(access.error||access.data!==true)throw new Error('Acces refuzat.');
 const {partnerWebhookActionCore}=await import('./webhook-admin.server');return partnerWebhookActionCore(data);
});
