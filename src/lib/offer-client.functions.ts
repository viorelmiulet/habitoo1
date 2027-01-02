import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "./org-access";
// Logica stă în `offer-client.server.ts` (e-mailul pleacă prin `service-email.server`), folosită și de aplicația de telefon.
const inputSchema=z.object({propertyId:z.string().uuid(),contactId:z.string().uuid().nullable().optional(),leadId:z.string().uuid().nullable().optional(),channel:z.enum(['whatsapp','email','sms','copy']),recipient:z.string().trim().max(320),message:z.string().trim().min(1).max(10000),sendKey:z.string().uuid(),confirmed:z.boolean().optional()});
export type OfferSendInput=z.infer<typeof inputSchema>;
export type { OfferRecipient } from './offer-client.server';
export const getOfferClientDraft=createServerFn({method:'GET'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>z.object({propertyId:z.string().uuid()}).parse(v)).handler(async ({ data, context }) => (await import("./offer-client.server")).offerClientDraftCore(context as never, data));
export const previewOfferClientSend=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>inputSchema.parse(v)).handler(async ({ data, context }) => (await import("./offer-client.server")).previewOfferClientCore(context as never, data));
export const sendOfferClient=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>inputSchema.parse(v)).handler(async ({ data, context }) => (await import("./offer-client.server")).sendOfferClientCore(context as never, data));
