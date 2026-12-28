import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import {requireActiveOrgAuth} from '@/lib/org-access';
/**
 * RS1: resynchronises every development of the caller's agency that the caller may edit.
 * "check" only counts; "start" enqueues the same work in the existing queues. Started only by the user, never by code.
 */
export const resyncDevelopments=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>z.object({mode:z.enum(['check','start'])}).parse(v)).handler(async({data,context})=>{
 return (await import('./resync.server')).resyncDevelopmentsCore(context,data.mode);
});
