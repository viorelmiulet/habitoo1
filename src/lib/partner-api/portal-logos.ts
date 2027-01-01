// Adresele siglelor pentru lista „Portaluri API” din SuperAdmin. Fără dependențe de server: semnarea vine de la apelant.
export const PARTNER_LOGO_BUCKET = "feed-portal-logos";
/** Cât rămâne valabilă adresa unei sigle din listă; lista se recitește la fiecare deschidere și după „Editează”. */
export const PARTNER_LOGO_URL_SECONDS = 3600;

export type PartnerLogoSigner = (paths: string[]) => Promise<{ path: string | null; signedUrl: string | null }[]>;

/**
 * Adaugă `logo_url` fiecărui portal care are siglă, indiferent dacă este activ, public sau vizibil agențiilor:
 * SuperAdmin le vede pe toate. Un eșec la semnare lasă `null` (cardul arată inițialele) și nu oprește lista;
 * adresele și căile nu se scriu în jurnal.
 */
export async function withPartnerLogoUrls<T extends { logo_path: string | null }>(rows: T[], sign: PartnerLogoSigner): Promise<(T & { logo_url: string | null })[]> {
  const paths = [...new Set(rows.map((r) => r.logo_path).filter((p): p is string => Boolean(p)))];
  const urls = new Map<string, string>();
  if (paths.length) {
    try {
      for (const item of await sign(paths)) if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
    } catch {
      console.warn("[partner-api/listPartnerPortals] siglele nu au putut fi pregătite");
    }
  }
  return rows.map((r) => ({ ...r, logo_url: r.logo_path ? (urls.get(r.logo_path) ?? null) : null }));
}
