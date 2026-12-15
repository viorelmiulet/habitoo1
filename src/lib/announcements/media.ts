/**
 * NL2 — materialele de marketing ale unei comunicări: copertă, imagini în text și fișiere de descărcat.
 * Reguli pure (fără rețea): tipuri, mărimi, căi și adrese. Fișierele nu se atașează niciodată la email;
 * ajung la destinatar ca linkuri către adresa publică Habitoo, cu o cale greu de ghicit.
 */
import { PUBLIC_SITE_URL } from "@/lib/host";

export const ANNOUNCEMENT_MEDIA_BUCKET = "announcement-media";
export const ANNOUNCEMENT_MATERIALS_MAX = 5;
export const ANNOUNCEMENT_MATERIAL_MAX_BYTES = 15 * 1024 * 1024;
export const ANNOUNCEMENT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const ANNOUNCEMENT_IMAGE_MAX_WIDTH = 600;

const TYPES: Record<string, { label: string; ext: string[]; image: boolean }> = {
  "application/pdf": { label: "PDF", ext: ["pdf"], image: false },
  "image/jpeg": { label: "JPG", ext: ["jpg", "jpeg"], image: true },
  "image/png": { label: "PNG", ext: ["png"], image: true },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": { label: "PPTX", ext: ["pptx"], image: false },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { label: "DOCX", ext: ["docx"], image: false },
};
export const ANNOUNCEMENT_MATERIAL_ACCEPT = ".pdf,.jpg,.jpeg,.png,.pptx,.docx";
export const ANNOUNCEMENT_IMAGE_ACCEPT = ".jpg,.jpeg,.png";

export type AnnouncementMaterial = { path: string; name: string; mime: string; size: number };
export type AnnouncementFileKind = "image" | "material";

const extOf = (name: string) => /\.([A-Za-z0-9]{1,5})$/.exec(name.trim())?.[1]?.toLowerCase() ?? "";
/** Tipul permis al unui fișier, după extensie (tipul declarat de browser trebuie să nu o contrazică); null = nepermis. */
export function announcementFileMime(name: string, type: string): string | null {
  const ext = extOf(name);
  const mime = Object.keys(TYPES).find((m) => TYPES[m]?.ext.includes(ext)) ?? null;
  if (!mime) return null;
  return !type || type === mime || type === "application/octet-stream" ? mime : null;
}
export const materialTypeLabel = (mime: string) => TYPES[mime]?.label ?? "Fișier";
export const isAnnouncementImageMime = (mime: string) => TYPES[mime]?.image === true;

export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) return "";
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/** Motivul pentru care un fișier ales nu poate fi încărcat; null = poate fi încărcat. */
export function announcementFileError(kind: AnnouncementFileKind, file: { name: string; type: string; size: number }): string | null {
  const mime = announcementFileMime(file.name, file.type);
  if (kind === "image") {
    if (!mime || !isAnnouncementImageMime(mime)) return `„${file.name}” nu e o imagine acceptată: alege un fișier JPG sau PNG.`;
    if (file.size > ANNOUNCEMENT_IMAGE_MAX_BYTES) return `Imaginea „${file.name}” are ${formatBytes(file.size)}; maximum 5 MB.`;
  } else {
    if (!mime) return `„${file.name}” nu e un tip de fișier acceptat: alege PDF, JPG, PNG, PPTX sau DOCX.`;
    if (file.size > ANNOUNCEMENT_MATERIAL_MAX_BYTES) return `Fișierul „${file.name}” are ${formatBytes(file.size)}; maximum 15 MB.`;
  }
  if (file.size <= 0) return `Fișierul „${file.name}” e gol.`;
  return null;
}

/** `<id comunicare>/<32 hex aleatoriu>-<nume sigur>`: greu de ghicit, fără caractere speciale. */
export const ANNOUNCEMENT_MEDIA_PATH_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/[0-9a-f]{32}-[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
export const isAnnouncementMediaPath = (path: unknown): path is string => typeof path === "string" && ANNOUNCEMENT_MEDIA_PATH_RE.test(path);

export function announcementMediaPath(announcementId: string, fileName: string, randomHex: string): string {
  const ext = extOf(fileName);
  const stem = fileName.trim().replace(/\.[A-Za-z0-9]{1,5}$/, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "fisier";
  return `${announcementId.toLowerCase()}/${randomHex.toLowerCase()}-${stem}.${ext}`;
}

/** Adresa publică a unui fișier; în email e mereu site-ul Habitoo, în aplicație adresa curentă. */
export function announcementMediaUrl(path: string, opts: { base?: string | undefined; download?: boolean } = {}): string {
  return `${(opts.base ?? PUBLIC_SITE_URL).replace(/\/+$/, "")}/api/public/announcements/media/${path}${opts.download ? "?download=1" : ""}`;
}

/** Tipul fișierului, din calea lui (pentru răspunsul public). */
export function announcementMediaMime(path: string): string | null {
  return isAnnouncementMediaPath(path) ? announcementFileMime(path, "") : null;
}

/** Materialele salvate, citite defensiv din baza de date; intrările nevalide sunt ignorate. */
export function parseAnnouncementMaterials(value: unknown): AnnouncementMaterial[] {
  if (!Array.isArray(value)) return [];
  const out: AnnouncementMaterial[] = [];
  for (const v of value) {
    if (!v || typeof v !== "object") continue;
    const m = v as Record<string, unknown>;
    const path = m["path"], name = m["name"], mime = m["mime"], size = m["size"];
    if (typeof path === "string" && typeof name === "string" && typeof mime === "string" && typeof size === "number")
      out.push({ path, name, mime, size });
  }
  return out;
}

/** Un material e afișabil doar dacă are cale validă, tip permis care se potrivește cu extensia și mărime permisă. */
export function isValidMaterial(m: AnnouncementMaterial): boolean {
  return isAnnouncementMediaPath(m.path) && TYPES[m.mime] !== undefined && announcementMediaMime(m.path) === m.mime
    && m.name.trim() !== "" && m.name.length <= 200 && m.size > 0 && m.size <= ANNOUNCEMENT_MATERIAL_MAX_BYTES;
}
