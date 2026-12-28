/** IP-ul utilizatorului, trimis Argus ca `client_ip` (doar IPv4 valid). Pur: primește antetele cererii. */
export function argusClientIpFrom(header: (name: string) => string | null | undefined): string | null {
  const cf = header("cf-connecting-ip")?.trim();
  const forwarded = header("x-forwarded-for")?.split(",")[0]?.trim();
  const candidate = cf || forwarded || "";
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(candidate) ? candidate : null;
}
