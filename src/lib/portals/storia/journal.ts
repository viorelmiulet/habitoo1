/**
 * What a Storia advert send leaves in `portal_operation_logs` (pure).
 * Only response status, the OLX transaction id and a gallery summary: never
 * the payload, contact data, tokens or request headers.
 */
import type { StoriaTransaction } from "./taxonomy";

export type StoriaSendTrace = { status: number; transactionId: string | null };
export type StoriaSendAction = "create" | "update";
export type StoriaSendEntry = {
  transaction: StoriaTransaction;
  action: StoriaSendAction;
  /** null = the request never got a response (timeout, network). */
  http_status: number | null;
  transaction_id: string | null;
  images_count: number;
  floor_plan: boolean;
  image_urls: string[];
};

const LOGGED_IMAGE_URLS = 3;

/** OLX returns `transaction_id` at the top level or inside `data`. */
export function storiaTransactionId(body: Record<string, unknown> | null): string | null {
  const read = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  const data = body?.["data"];
  return read(body?.["transaction_id"])
    ?? (data && typeof data === "object" ? read((data as Record<string, unknown>)["transaction_id"]) : null);
}

/** Query strings and fragments are dropped: public media paths carry no capability. */
function logUrl(url: string): string {
  return url.split(/[?#]/)[0] ?? "";
}

export function storiaSendEntry(
  transaction: StoriaTransaction,
  action: StoriaSendAction,
  advert: { images?: { url: string }[]; floor_plan?: string },
): StoriaSendEntry {
  const images = advert.images ?? [];
  return {
    transaction,
    action,
    http_status: null,
    transaction_id: null,
    images_count: images.length,
    floor_plan: Boolean(advert.floor_plan),
    image_urls: images.slice(0, LOGGED_IMAGE_URLS).map((image) => logUrl(image.url)),
  };
}

/** Journal fields for the adapter result; empty when nothing was sent. */
export function storiaJournal(
  sends: StoriaSendEntry[],
  error?: { httpStatus: number | null; message: string | null } | null,
): { httpStatus?: number | null; portalResponse?: unknown } {
  if (!sends.length && !error) return {};
  const last = sends.at(-1) ?? null;
  const httpStatus = error ? (error.httpStatus ?? last?.http_status ?? null) : (last?.http_status ?? null);
  return {
    httpStatus,
    portalResponse: {
      ...(last ? { images_count: last.images_count, floor_plan: last.floor_plan, image_urls: last.image_urls } : {}),
      ...(last?.transaction_id ? { transaction_id: last.transaction_id } : {}),
      sends,
      ...(error ? { error: { http_status: error.httpStatus, message: error.message } } : {}),
    },
  };
}

/** Failure variant: the status goes to the journal only, never to retry decisions. */
export function storiaFailureJournal(
  sends: StoriaSendEntry[],
  error: { httpStatus: number | null; message: string | null },
): { journalHttpStatus?: number | null; portalResponse?: unknown } {
  const { httpStatus, portalResponse } = storiaJournal(sends, error);
  return { ...(httpStatus == null ? {} : { journalHttpStatus: httpStatus }), portalResponse };
}
