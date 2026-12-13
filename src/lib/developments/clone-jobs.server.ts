import { runCloneJobOnce, type CloneJobItem, type CloneJobRow } from "./clone-jobs";
import {runUnitOperationOnce, type UnitOperationItem, type UnitOperationJob} from './unit-operations';
import {runDevelopmentPortalJob,applyDevelopmentPortalChanges,developmentPortalJobChanges,type DevelopmentPortalJob,type DevelopmentPortalItem} from './portal-jobs';
import {readDevelopmentPortals} from './portal-selections.server';

/** Production worker: admin client for the job RPCs (which recheck the requester's rights) and storage copies. */
export async function runDevelopmentCloneJobs(): Promise<{ runs: number; processed: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { activatedPortalIds, applyPortalSelectionForOrg } = await import("@/lib/portals.functions");
  const { allPortals } = await import("@/lib/portals/registry");
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (n: string, p?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  const call = async (n: string, p?: Record<string, unknown>) => { const r = await rpc(n, p); if (r.error) throw new Error(r.error.message); return r.data; };
  let requestedBy = "";
  const db = {
    claim: async () => {
      const rows = (await call("claim_development_clone_job", { _lease_seconds: 120 })) as (CloneJobRow & { requested_by: string })[] | null;
      const j = rows?.[0] ?? null; requestedBy = j?.requested_by ?? ""; return j;
    },
    step: async (id: string) => (await call("development_clone_job_step", { _job_id: id })) as CloneJobItem | null,
    advance: async (id: string, index: number, ps: unknown[], pe: number) => { await call("development_clone_job_advance", { _job_id: id, _index: index, _portal_skipped: ps, _photo_errors: pe }); },
    release: async (id: string) => { await call("development_clone_job_release", { _job_id: id }); },
    finish: async (id: string, error: string | null) => { await call("development_clone_job_finish", { _job_id: id, _error: error }); },
    fail: async (id: string, error: string) => (await call("development_clone_job_fail", { _job_id: id, _error: error })) as "retry" | "error" | "closed",
  };
  const deps = {
    developmentPortals:(id:string,org:string)=>readDevelopmentPortals(supabaseAdmin,id,org),
    copyFile: async (from: string, to: string) => {
      const { error } = await supabaseAdmin.storage.from("property-media").copy(from, to);
      return !error || /exist/i.test(error.message); // resumed run: file already copied
    },
    removeImage: async (copyId: string, path: string) => { await supabaseAdmin.from("property_images").delete().eq("property_id", copyId).eq("storage_path", path); },
    activatedPortals: activatedPortalIds,
    definitions: allPortals,
    applySelection: async (orgId: string, propertyId: string, portals: string[]) => (await applyPortalSelectionForOrg({
      organizationId: orgId, superadmin: false, actorId: requestedBy,
      data: { propertyId, syncExisting: false, selections: portals.map((portalId) => ({ portalId, enabled: true })) },
    })).results,
  };
  const unitDb = {
    step: async (id: string) => await call('development_unit_operation_step', {_job_id:id}) as UnitOperationItem | null,
    advance: async (id: string, index: number, reason: string | null) => { await call('development_unit_operation_advance', {_job_id:id,_index:index,_reason:reason}); },
    release: async (id: string) => { await db.release(id); await call('development_clone_kick'); },
    finish: async (id: string, reason: string | null) => { await call('development_unit_operation_finish', {_job_id:id,_error:reason}); },
  };
  const started = Date.now();
  let runs = 0, processed = 0;
  const portalRows=await call('claim_development_portal_job') as DevelopmentPortalJob[];
  const portalJob=portalRows?.[0];
  if(portalJob){
    // HC1: Housera publică doar ansamblul. Se face o singură dată, înaintea primei unități; unitățile nu sunt atinse.
    const houseraChange=developmentPortalJobChanges(portalJob).find(c=>c.portal_key==='housera');
    if(houseraChange&&((portalJob as DevelopmentPortalJob&{processed?:number}).processed??0)===0){
      const {applyHouseraDevelopmentSelection}=await import('@/lib/portals/housera/complex.server');
      await applyHouseraDevelopmentSelection(portalJob.development_id,houseraChange.enabled);
    }
    const r=await runDevelopmentPortalJob(portalJob,{
      step:async id=>await call('development_portal_job_step',{_job_id:id}) as DevelopmentPortalItem|null,
      advance:async(id,index,reason)=>{await call('development_portal_job_advance',{_job_id:id,_index:index,_reason:reason});},
      release:async id=>{await call('development_portal_job_release',{_job_id:id});},
      finish:async(id,reason)=>{await call('development_portal_job_finish',{_job_id:id,_error:reason});},
    },(j,item)=>applyDevelopmentPortalChanges(j,item,applyPortalSelectionForOrg));
    return {runs:1,processed:r.processed};
  }
  while (Date.now() - started < 20_000 && runs < 5) {
    const job = await db.claim() as (CloneJobRow & {requested_by:string; operation:string; total:number}) | null;
    if (!job) break;
    const r = job.operation && job.operation !== 'clone'
      ? await runUnitOperationOnce(job as UnitOperationJob, unitDb, {
          activatedPortals: activatedPortalIds, definitions: allPortals,
          developmentPortals:()=>readDevelopmentPortals(supabaseAdmin,job.development_id,job.organization_id),
          applySelection: async (j, item, selections) => (await applyPortalSelectionForOrg({organizationId:j.organization_id, actorId:j.requested_by,
            // Withdrawal must also handle integrations that were subsequently deactivated for the agency.
            superadmin:j.operation !== 'republish', data:{propertyId:item.propertyId,syncExisting:false,selections}})).results,
          enqueueDeletion: async (j, propertyId) => {
            const {enqueueStatusWithdrawals}=await import('@/lib/portals/status-withdraw.server');
            const {logOperation}=await import('@/lib/portals.functions');
            await enqueueStatusWithdrawals({from:supabaseAdmin.from.bind(supabaseAdmin),rpc},{organizationId:j.organization_id,propertyIds:[propertyId],reason:'deleted',actorId:j.requested_by},{logOperation:async i=>void(await logOperation(i))});
          },
        })
      : await runCloneJobOnce({...db,claim:async()=>job}, deps);
    if (!r.jobId) break;
    runs += 1; processed += r.processed;
    if (!r.finished) break; // lease released; next tick continues this job
  }
  return { runs, processed };
}
