/**
 * Floor Planner: verificarea și citirea schiței din stocarea privată `ai-media`.
 * Verificarea citește doar începutul fișierului (tip real + mărime), ca refuzul să vină
 * înaintea rezervării creditelor; pentru generare, schițele mari trec prin transformarea
 * din storage, ca Worker-ul să nu țină în memorie fișierul întreg.
 */
import { FLOOR_PLAN_MAX_BYTES, FLOOR_PLAN_MESSAGES, sniffFloorPlanMime, type FloorPlanMimeType } from "./floor-plan";
import { MediaProviderError } from "./providers.server";

const BUCKET = "ai-media";
const HEAD_BYTES = 32;
/** Sub acest prag schița pleacă neschimbată. */
const DIRECT_MAX_BYTES = 1_500_000;
/** Peste acest prag originalul nu mai e folosit nici ca rezervă. */
const FALLBACK_MAX_BYTES = 4 * 1024 * 1024;
/** Limita pentru imaginea redimensionată. */
const PREPARED_MAX_BYTES = 6 * 1024 * 1024;
export const FLOOR_PLAN_TRANSFORM = { width: 2048, height: 2048, resize: "contain", quality: 85 } as const;

type StorageClient = { storage: { from: (bucket: string) => { createSignedUrl: (path: string, ttl: number, options?: unknown) => PromiseLike<{ data: { signedUrl?: string } | null; error: unknown }> } } };

export function floorPlanPathAllowed(organizationId: string, path: string): boolean {
  return path.startsWith(`${organizationId}/`) && !path.split("/").some((part) => part === "" || part === "." || part === "..");
}

async function signed(supabase: StorageClient, path: string, transform?: unknown): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300, transform ? { transform } : undefined);
  return error || !data?.signedUrl ? null : data.signedUrl;
}

/** Citește cel mult `limit` octeți; `null` dacă fișierul e mai mare. */
async function readUpTo(response: Response, limit: number): Promise<Uint8Array | null> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) { await reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

export type FloorPlanSourceCheck = { ok: true; bytes: number; mimeType: FloorPlanMimeType } | { ok: false; message: string };

/** Refuză schița lipsă, străină, de alt tip sau peste 10 MB, fără să descarce fișierul întreg. */
export async function inspectFloorPlanSource(supabase: StorageClient, organizationId: string, path: string | null): Promise<FloorPlanSourceCheck> {
  if (!path) return { ok: false, message: FLOOR_PLAN_MESSAGES.missing };
  if (!floorPlanPathAllowed(organizationId, path)) return { ok: false, message: FLOOR_PLAN_MESSAGES.foreign };
  const url = await signed(supabase, path);
  if (!url) return { ok: false, message: FLOOR_PLAN_MESSAGES.unreadable };
  let response: Response;
  try { response = await fetch(url, { headers: { Range: `bytes=0-${HEAD_BYTES - 1}` }, signal: AbortSignal.timeout(15_000) }); }
  catch { return { ok: false, message: FLOOR_PLAN_MESSAGES.unreadable }; }
  if (!response.ok) return { ok: false, message: FLOOR_PLAN_MESSAGES.unreadable };
  // 206: mărimea totală vine în Content-Range; 200: serverul a ignorat intervalul și trimite tot fișierul.
  const ranged = response.status === 206 ? Number(response.headers.get("content-range")?.match(/\/(\d+)\s*$/)?.[1]) : NaN;
  const declared = Number.isFinite(ranged) ? ranged : Number(response.headers.get("content-length") ?? NaN);
  if (Number.isFinite(declared) && declared > FLOOR_PLAN_MAX_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    return { ok: false, message: FLOOR_PLAN_MESSAGES.size };
  }
  const body = await readUpTo(response, FLOOR_PLAN_MAX_BYTES).catch(() => new Uint8Array());
  if (body === null) return { ok: false, message: FLOOR_PLAN_MESSAGES.size };
  const total = Number.isFinite(ranged) ? ranged : body.length;
  if (total <= 0) return { ok: false, message: FLOOR_PLAN_MESSAGES.unreadable };
  const mimeType = sniffFloorPlanMime(body.subarray(0, HEAD_BYTES));
  if (!mimeType) return { ok: false, message: FLOOR_PLAN_MESSAGES.type };
  return { ok: true, bytes: total, mimeType };
}

async function fetchImage(url: string | null, limit: number): Promise<{ bytes: Uint8Array; mimeType: FloorPlanMimeType } | null> {
  if (!url) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) { await response.body?.cancel().catch(() => undefined); return null; }
    const bytes = await readUpTo(response, limit);
    const mimeType = bytes ? sniffFloorPlanMime(bytes.subarray(0, HEAD_BYTES)) : null;
    return bytes && mimeType ? { bytes, mimeType } : null;
  } catch { return null; }
}

/** Octeții trimiși modelului: originalul dacă e mic, altfel varianta redimensionată din storage. */
export async function loadFloorPlanSource(supabase: StorageClient, path: string, knownBytes: number | null): Promise<{ bytes: Uint8Array; mimeType: FloorPlanMimeType }> {
  const size = knownBytes ?? Number.POSITIVE_INFINITY;
  if (size > FLOOR_PLAN_MAX_BYTES && Number.isFinite(size)) throw new MediaProviderError("source_too_large", FLOOR_PLAN_MESSAGES.size);
  if (size <= DIRECT_MAX_BYTES) {
    const original = await fetchImage(await signed(supabase, path), DIRECT_MAX_BYTES);
    if (!original) throw new MediaProviderError("source_unreadable", FLOOR_PLAN_MESSAGES.unreadable);
    return original;
  }
  const prepared = await fetchImage(await signed(supabase, path, FLOOR_PLAN_TRANSFORM), PREPARED_MAX_BYTES);
  if (prepared) return prepared;
  if (size <= FALLBACK_MAX_BYTES) {
    const original = await fetchImage(await signed(supabase, path), FALLBACK_MAX_BYTES);
    if (original) return original;
  }
  throw new MediaProviderError("source_prepare_failed", FLOOR_PLAN_MESSAGES.tooDetailed);
}
