import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const propInput = z.object({ propertyId: z.string().uuid() });
const reportInput = z.object({ reportId: z.string().uuid() });

// Logica stă în `owner-reports.server.ts`, folosită și de aplicația de telefon.
export type { OwnerReportPanel, OwnerReportRow } from "./owner-reports.server";

export const getOwnerReportPanel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => propInput.parse(d))
  .handler(async ({ data, context }) => (await import("./owner-reports.server")).ownerReportPanelCore(context as never, data));
export const saveOwnerReportSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => propInput.extend({ enabled: z.boolean(), autoSend: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => (await import("./owner-reports.server")).saveOwnerReportSettingsCore(context as never, data));
export const sendOwnerReportNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => reportInput.parse(d))
  .handler(async ({ data, context }) => (await import("./owner-reports.server")).sendOwnerReportNowCore(context as never, data));
export const skipOwnerReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => reportInput.parse(d))
  .handler(async ({ data, context }) => (await import("./owner-reports.server")).skipOwnerReportCore(context as never, data));
export const getOwnerReportLinks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => reportInput.parse(d))
  .handler(async ({ data, context }) => (await import("./owner-reports.server")).ownerReportLinksCore(context as never, data));
export const markOwnerReportSentWhatsapp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => reportInput.parse(d))
  .handler(async ({ data, context }) => (await import("./owner-reports.server")).markOwnerReportSentWhatsappCore(context as never, data));
export const generateOwnerReportNow=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>propInput.parse(d)).handler(async ({ data, context }) => (await import("./owner-reports.server")).generateOwnerReportNowCore(context as never, data));
