// PR1 — operațiile de promovare pe contul de dezvoltator Storia, pentru ecranele din PR2. Regulile sunt în `promotions.server.ts` și în baza de date.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";

const org = z.string().uuid().optional();
const code = z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{1,40}$/);
const count = z.number().int().min(0).max(100_000).nullable();

export const getStoriaPromotionSettings = createServerFn({ method: "POST" }).middleware([requireActiveOrgAuth])
  .inputValidator((v: unknown) => z.object({ organizationId: org }).parse(v ?? {}))
  .handler(async ({ data, context }) => (await import("./promotions.server")).getStoriaPromotionSettingsCore(context, data));

export const saveStoriaPromotionSettings = createServerFn({ method: "POST" }).middleware([requireActiveOrgAuth])
  .inputValidator((v: unknown) => z.object({
    organizationId: org, agentsCanPromote: z.boolean(),
    types: z.array(z.object({ code, enabled: z.boolean(), agencyTotal: count })).max(100),
    allocations: z.array(z.object({ userId: z.string().uuid(), code, amount: count })).max(5000),
  }).parse(v))
  .handler(async ({ data, context }) => (await import("./promotions.server")).saveStoriaPromotionSettingsCore(context, data));

export const resetStoriaPromotionUsage = createServerFn({ method: "POST" }).middleware([requireActiveOrgAuth])
  .inputValidator((v: unknown) => z.object({ organizationId: org, userId: z.string().uuid(), code: code.nullish() }).parse(v))
  .handler(async ({ data, context }) => (await import("./promotions.server")).resetStoriaPromotionUsageCore(context, data));

export const startStoriaPromotion = createServerFn({ method: "POST" }).middleware([requireActiveOrgAuth])
  .inputValidator((v: unknown) => z.object({
    organizationId: org, unitIds: z.array(z.string().uuid()).min(1).max(500), code,
    durationDays: z.number().int().min(1).max(365).nullish(), key: z.string().trim().min(8).max(100),
  }).parse(v))
  .handler(async ({ data, context }) => (await import("./promotions.server")).startStoriaPromotionCore(context, data));

export const stopStoriaPromotion = createServerFn({ method: "POST" }).middleware([requireActiveOrgAuth])
  .inputValidator((v: unknown) => z.object({ requestId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => (await import("./promotions.server")).stopStoriaPromotionCore(context, data));

export const getStoriaPromotionRequest = createServerFn({ method: "POST" }).middleware([requireActiveOrgAuth])
  .inputValidator((v: unknown) => z.object({ requestId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => (await import("./promotions.server")).getStoriaPromotionRequestCore(context, data));

export const listStoriaUnitPromotions = createServerFn({ method: "POST" }).middleware([requireActiveOrgAuth])
  .inputValidator((v: unknown) => z.object({ propertyIds: z.array(z.string().uuid()).max(500) }).parse(v))
  .handler(async ({ data, context }) => (await import("./promotions.server")).listStoriaUnitPromotionsCore(context, data));

// PR2 — ecranele: anunțurile unui ansamblu cu promovările lor și pasul de verificare dinaintea pornirii.
export const listStoriaPromotionUnits = createServerFn({ method: "POST" }).middleware([requireActiveOrgAuth])
  .inputValidator((v: unknown) => z.object({ developmentId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => (await import("./promotions.server")).listStoriaPromotionUnitsCore(context, data));

export const previewStoriaPromotion = createServerFn({ method: "POST" }).middleware([requireActiveOrgAuth])
  .inputValidator((v: unknown) => z.object({
    organizationId: org, unitIds: z.array(z.string().uuid()).min(1).max(500), code, durationDays: z.number().int().min(1).max(365).nullish(),
  }).parse(v))
  .handler(async ({ data, context }) => (await import("./promotions.server")).previewStoriaPromotionCore(context, data));
