import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { outreachSettingsSchema, outreachStatuses } from "@/lib/outreach";

export { outreachSettingsSchema };
export type { OutreachCampaign, OutreachCampaignStatus, OutreachPreviewRecipient, OutreachProgress } from "@/lib/outreach";

async function assertSuperadmin(context: { supabase: { rpc: (fn: "is_superadmin") => PromiseLike<{ data: boolean | null; error: unknown }> } }) {
  const { data, error } = await context.supabase.rpc("is_superadmin");
  if (error || data !== true) throw new Error("Acces permis exclusiv Superadminului.");
}
const cores = () => import("@/lib/outreach.server");

export const getOutreachLists = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertSuperadmin(context);
  return (await cores()).outreachListsCore(context.supabase);
});

export const importOutreachCsv = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ name: z.string().trim().min(1).max(160), csv: z.string().max(5_000_000), listId: z.string().uuid().optional() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    return (await cores()).outreachImportCore(context.supabase, data);
  });

export const getOutreachDetail = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ listId: z.string().uuid(), q: z.string().trim().max(200).default(""), status: z.enum(["", ...outreachStatuses]).default(""), city: z.string().max(2000).default(""), page: z.number().int().min(1).max(100000).default(1) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    return (await cores()).outreachDetailCore(context.supabase, data);
  });

export const excludeOutreachRecipient = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    return (await cores()).outreachExcludeCore(context.supabase, data.id);
  });
const campaignListInput = z.object({ listId: z.string().uuid() });

export const getOutreachCampaign = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => campaignListInput.parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    return (await cores()).outreachCampaignCore(context.supabase, data.listId);
  });

export const saveOutreachCampaign = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ listId: z.string().uuid(), id: z.string().uuid().nullable(), campaign: z.unknown() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    return (await cores()).outreachSaveCampaignCore(context.supabase, data);
  });

export const sendOutreachTest = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ campaignId: z.string().uuid(), to: z.string().max(254) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    return (await cores()).outreachTestCore(context.supabase, data);
  });

export const getOutreachProgress = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ campaignId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    return (await cores()).outreachProgressCore(context.supabase, data.campaignId);
  });

export const controlOutreachCampaign = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ campaignId: z.string().uuid(), action: z.enum(["start", "pause", "resume", "settings"]), settings: outreachSettingsSchema.optional() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    return (await cores()).outreachControlCore(context.supabase, data);
  });

export const outreachRecipientAction = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), action: z.enum(["retry", "bounce"]) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    return (await cores()).outreachRecipientActionCore(context.supabase, data);
  });
