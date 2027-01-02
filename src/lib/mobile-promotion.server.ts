// MB2 — fila „Promovare” pentru aplicația de telefon. Fiecare operație cheamă nucleele pe care le cheamă site-ul
// (`property-promotion.server.ts`, `meta/post-handlers.server.ts`, `meta/instagram-handlers.server.ts`,
// `google-business/google-post.server.ts`, `marketingTurnForUser`); aici nu există o a doua regulă pentru drepturi,
// ofertă publică, pagini conectate sau jurnal. O postare pleacă numai cu `confirmed: true`, verificat aici.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { buildGooglePostText, type GooglePostCta } from "@/lib/google-business/google-post";
import { buildInstagramCaption } from "@/lib/meta/instagram-core";
import { canPostForProperty } from "@/lib/meta/post-core";
import { assertMobileOrgActive, signPhotoPaths, userMessage } from "@/lib/mobile-api.server";
import { phoneLinkBase, phonePageUrl } from "@/lib/mobile-links";
import {
  MOBILE_PROMO_BUCKET,
  MOBILE_PROMO_FILE_MAX_BYTES,
  MOBILE_PROMO_TEXT,
  PROMO_SHARE_ACTIONS,
  googleView,
  posterChoices,
  posterOptionRows,
  posterTransactions,
  promoFileBelongs,
  promoFilePath,
  promoFileType,
  promotionView,
  rewriteOutcome,
  rewriteRequest,
  type PromoFileKind,
  type PromoShareAction,
} from "@/lib/mobile-promotion";
import { cleanLocation } from "@/lib/property-location-label";
import { posterDefaults, type PosterListing } from "@/lib/social-poster-settings";
import type { SocialNetwork } from "@/lib/social-post";
import { AGENCY_LOGO_BUCKET, AVATAR_BUCKET } from "@/lib/storage";

type Db = SupabaseClient<Database>;
export type PromoCtx = { supabase: Db; userId: string };

/** Pagina site-ului care desenează posterul și pregătește imaginile pentru Instagram, ca în browser. */
export const PHONE_STUDIO_PATH = "/telefon/atelier";

const refuse = (problem: unknown, fallback: string) => apiError(400, userMessage(problem, fallback));
const meta = () => import("@/lib/meta/post.functions");

/** Proprietatea, citită cu drepturile celui care cere: altă agenție sau un anunț șters înseamnă „nu există”. */
async function visible(ctx: PromoCtx, id: string) {
  const { loadProperty } = await meta();
  try {
    return await loadProperty(ctx, id);
  } catch {
    throw apiError(404, MOBILE_PROMO_TEXT.notFound);
  }
}

async function mayPost(ctx: PromoCtx, property: { assigned_to: string | null }) {
  const { roleOf } = await meta();
  return canPostForProperty({ role: await roleOf(ctx), userId: ctx.userId, assignedTo: property.assigned_to });
}

async function poster(ctx: PromoCtx, id: string, request: Request) {
  const { data: p } = await ctx.supabase.from("properties").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  if (!p) throw apiError(404, MOBILE_PROMO_TEXT.notFound);
  const [{ data: images }, { data: org }, { data: agent }] = await Promise.all([
    ctx.supabase.from("property_images").select("url,storage_path,position").eq("property_id", id).eq("is_confidential", false).order("position"),
    ctx.supabase.from("organizations").select("logo_path").eq("id", p.organization_id).maybeSingle(),
    ctx.supabase.from("profiles").select("full_name,phone,avatar_url").eq("id", p.assigned_to ?? ctx.userId).maybeSingle(),
  ]);
  const paths = (images ?? []).map((row) => row.storage_path || row.url).filter((v): v is string => Boolean(v));
  const [signed, logo, avatar] = await Promise.all([
    signPhotoPaths(ctx.supabase, paths),
    org?.logo_path ? ctx.supabase.storage.from(AGENCY_LOGO_BUCKET).createSignedUrl(org.logo_path, 3600) : null,
    agent?.avatar_url ? ctx.supabase.storage.from(AVATAR_BUCKET).createSignedUrl(agent.avatar_url, 3600) : null,
  ]);
  const photos = paths.map((path) => signed.get(path)).filter((v): v is string => Boolean(v));
  const row = p as typeof p & { total_usable_surface?: number | null; surface?: number | null };
  const listing: PosterListing = {
    title: p.title ?? "",
    location: cleanLocation(p.district, p.city),
    rooms: p.rooms ?? null,
    surface: p.usable_surface ?? row.total_usable_surface ?? row.surface ?? null,
    floor: p.floor_label ?? (p.floor !== null && p.floor !== undefined ? String(p.floor) : null),
    forSale: Boolean(p.for_sale || p.transaction_kind === "sale"),
    forRent: Boolean(p.for_rent || p.transaction_kind === "rent"),
    salePrice: p.sale_price ?? (p.for_sale ? p.price : null),
    rentPrice: p.rent_price ?? (p.for_rent || p.transaction_kind === "rent" ? p.price : null),
    saleCurrency: p.sale_currency ?? p.currency ?? "EUR",
    rentCurrency: p.rent_currency ?? p.currency ?? "EUR",
    phone: agent?.phone ?? null,
    agentName: agent?.full_name ?? null,
  };
  const media = { logoUrl: logo?.data?.signedUrl ?? null, avatarUrl: avatar?.data?.signedUrl ?? null };
  return {
    pageUrl: phonePageUrl(phoneLinkBase(request), PHONE_STUDIO_PATH),
    listing,
    photos,
    ...media,
    settings: posterDefaults(listing),
    ...posterChoices(),
    options: posterOptionRows(listing, media),
    transactions: posterTransactions(listing),
    empty: photos.length === 0 ? MOBILE_PROMO_TEXT.posterNeedsPhoto : null,
  };
}

export async function mobilePromotion(ctx: PromoCtx, id: string, request: Request) {
  const property = await visible(ctx, id);
  const [{ propertyPromotionFor }, { metaPostingContextFor }, { isAiFeatureEnabled }] = await Promise.all([
    import("@/lib/property-promotion.server"),
    import("@/lib/meta/post-handlers.server"),
    import("@/lib/ai/features/features.server"),
  ]);
  const [promotion, context, canPost, aiRewrite, posterView] = await Promise.all([
    propertyPromotionFor(ctx.supabase, id),
    metaPostingContextFor(ctx, id),
    mayPost(ctx, property),
    isAiFeatureEnabled(property.organization_id, "ai_marketing"),
    poster(ctx, id, request),
  ]);
  const paths = new Map(promotion.photos.map((photo) => [photo.id, photo.storagePath || (photo.url?.startsWith("https://") ? photo.url : null)]));
  const signed = await signPhotoPaths(ctx.supabase, [...paths.values()].filter((v): v is string => Boolean(v)));
  const photoUrls = new Map<string, string>();
  for (const [photoId, path] of paths) {
    const url = path ? signed.get(path) : null;
    if (url) photoUrls.set(photoId, url);
  }
  return { ...promotionView({ promotion, meta: context, photoUrls, canPost, aiRewrite }), poster: posterView };
}

/** „Generează alt text”: aceeași cerere ca pe site; textul este doar propus. */
export async function mobilePromoRewrite(ctx: PromoCtx, id: string, network: SocialNetwork) {
  await assertMobileOrgActive(ctx.userId);
  await visible(ctx, id);
  const { marketingTurnForUser } = await import("@/lib/ai/assistant/cores.server");
  const outcome = rewriteOutcome(await marketingTurnForUser(ctx.userId, rewriteRequest(id, network)), network);
  if ("refusal" in outcome) throw apiError(400, outcome.refusal);
  return outcome;
}

/** Jurnalul proprietății, cu drepturile celui care cere, ca pe site; textul vine dintr-o listă închisă. */
export async function mobilePromoShared(ctx: PromoCtx, id: string, what: PromoShareAction) {
  const property = await visible(ctx, id);
  await ctx.supabase.from("audit_logs").insert({ organization_id: property.organization_id, actor_id: ctx.userId, action: PROMO_SHARE_ACTIONS[what], entity: "property", entity_id: id } as never);
  return { done: true };
}

// ---- Fișierul unei postări (poster sau fotografie pregătită pentru Instagram)
export async function mobileStartPromoFile(ctx: PromoCtx, id: string, kind: PromoFileKind) {
  await assertMobileOrgActive(ctx.userId);
  const property = await visible(ctx, id);
  if (!(await mayPost(ctx, property))) throw apiError(403, MOBILE_PROMO_TEXT.ownOnly);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const path = promoFilePath(property.organization_id, ctx.userId, crypto.randomUUID(), kind);
  const { data, error } = await supabaseAdmin.storage.from(MOBILE_PROMO_BUCKET).createSignedUploadUrl(path);
  if (error || !data?.signedUrl) throw apiError(400, "Încărcarea nu a putut fi pregătită. Încearcă din nou.");
  // Același registru ca la fișierele site-ului: se șterg singure după 24 de ore.
  await (supabaseAdmin as unknown as { from: (t: string) => { insert: (row: unknown) => Promise<unknown> } }).from("social_temp_files").insert({ path, organization_id: property.organization_id });
  return { path, uploadUrl: data.signedUrl };
}

async function promoFile(path: string, organizationId: string, userId: string): Promise<Blob> {
  if (!promoFileBelongs(path, organizationId, userId)) throw apiError(403, MOBILE_PROMO_TEXT.fileForeign);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.storage.from(MOBILE_PROMO_BUCKET).download(path);
  if (error || !data || data.size === 0) throw apiError(400, MOBILE_PROMO_TEXT.fileMissing);
  if (data.size > MOBILE_PROMO_FILE_MAX_BYTES) throw apiError(400, MOBILE_PROMO_TEXT.fileTooLarge);
  return new Blob([await data.arrayBuffer()], { type: promoFileType(path) });
}

type Confirmed = { confirmed: boolean };
const assertConfirmed = (input: Confirmed) => {
  if (input.confirmed !== true) throw apiError(400, MOBILE_PROMO_TEXT.confirmRequired);
};

export async function mobileFacebookPost(
  ctx: PromoCtx,
  input: Confirmed & { id: string; pageId: string; kind: "photos" | "poster" | "link"; message: string; photoIds: string[]; file?: string | undefined },
) {
  assertConfirmed(input);
  await assertMobileOrgActive(ctx.userId);
  const property = await visible(ctx, input.id);
  if (!(await mayPost(ctx, property))) throw apiError(403, MOBILE_PROMO_TEXT.ownOnly);
  if (input.kind === "poster" && !input.file) throw apiError(400, MOBILE_PROMO_TEXT.posterFirst);
  const file = input.kind === "poster" && input.file ? await promoFile(input.file, property.organization_id, ctx.userId) : null;
  const { publishMetaPostFor } = await import("@/lib/meta/post-handlers.server");
  const result = await publishMetaPostFor(ctx, {
    propertyId: input.id,
    pageId: input.pageId,
    kind: input.kind,
    message: input.message,
    photoIds: input.kind === "photos" ? input.photoIds : [],
    file,
    musicTrackId: null,
  }).catch((problem: unknown) => {
    throw refuse(problem, "Postarea nu a reușit.");
  });
  if (!result.ok) throw apiError(400, result.error);
  return { message: MOBILE_PROMO_TEXT.posted(result.pageName), url: result.permalink ?? null };
}

export async function mobileInstagramPost(
  ctx: PromoCtx,
  input: Confirmed & { id: string; accountId: string; kind: "ig_poster" | "ig_album" | "ig_photo" | "ig_story"; text: string; files: string[] },
) {
  assertConfirmed(input);
  await assertMobileOrgActive(ctx.userId);
  const property = await visible(ctx, input.id);
  if (!(await mayPost(ctx, property))) throw apiError(403, MOBILE_PROMO_TEXT.ownOnly);
  const [{ metaPostingContextFor }, { publishInstagramPostFor }] = await Promise.all([import("@/lib/meta/post-handlers.server"), import("@/lib/meta/instagram-handlers.server")]);
  const context = await metaPostingContextFor(ctx, input.id);
  const images = await Promise.all(input.files.map((path) => promoFile(path, property.organization_id, ctx.userId)));
  const result = await publishInstagramPostFor(ctx, {
    propertyId: input.id,
    igUserId: input.accountId,
    kind: input.kind,
    caption: buildInstagramCaption(input.text, context.agentPhone),
    images,
    video: null,
    musicTrackId: null,
  }).catch((problem: unknown) => {
    throw refuse(problem, "Postarea nu a reușit.");
  });
  if (!result.ok) throw apiError(400, result.error);
  return { message: MOBILE_PROMO_TEXT.posted(`@${result.username ?? ""}`), url: ("permalink" in result ? result.permalink : null) ?? null };
}

// ---- Google
async function google(ctx: PromoCtx, id: string) {
  const fns = await import("@/lib/google-business/google-post.functions");
  const [deps, who] = await Promise.all([fns.googlePostDeps(), fns.googlePostCaller(ctx, id)]);
  return { deps, who, server: await import("@/lib/google-business/google-post.server") };
}

async function googleRun<T>(work: () => Promise<T>): Promise<T> {
  const { GooglePostFailure } = await import("@/lib/google-business/google-post.server");
  try {
    return await work();
  } catch (problem) {
    if (problem instanceof GooglePostFailure) throw apiError(problem.kind === "disabled" ? 403 : 400, problem.message);
    throw problem;
  }
}

/** Cardul „Google”: `google: null` când funcția este oprită pentru agenție. */
export async function mobileGooglePost(ctx: PromoCtx, id: string) {
  await visible(ctx, id);
  const [{ deps, who, server }, { propertyPromotionFor }] = await Promise.all([google(ctx, id), import("@/lib/property-promotion.server")]);
  const context = await googleRun(() => server.googlePostingContext(deps, who));
  if (!context.available) return { google: null };
  const promotion = await propertyPromotionFor(ctx.supabase, id);
  return { google: googleView(context, { text: buildGooglePostText(promotion.post), photoIds: promotion.photos.map((p) => p.id) }) };
}

export async function mobileGooglePublish(ctx: PromoCtx, input: Confirmed & { id: string; text: string; cta: GooglePostCta; imageId: string; edit: boolean }) {
  assertConfirmed(input);
  await assertMobileOrgActive(ctx.userId);
  await visible(ctx, input.id);
  const { deps, who, server } = await google(ctx, input.id);
  const post = { text: input.text, cta: input.cta, imageId: input.imageId };
  const result = await googleRun(() => (input.edit ? server.editGooglePost(deps, who, post) : server.publishGooglePost(deps, who, post)));
  return { ...(await mobileGooglePost(ctx, input.id)), gone: result.gone };
}

export async function mobileGoogleDelete(ctx: PromoCtx, input: Confirmed & { id: string }) {
  assertConfirmed(input);
  await assertMobileOrgActive(ctx.userId);
  await visible(ctx, input.id);
  const { deps, who, server } = await google(ctx, input.id);
  const result = await googleRun(() => server.deleteGooglePost(deps, who));
  return { ...(await mobileGooglePost(ctx, input.id)), gone: result.gone };
}
