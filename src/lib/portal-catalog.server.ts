/**
 * Rulează `work` cu lista completă de portaluri: cele din cod plus cele adăugate din SuperAdmin (feed și Partner API).
 * Funcțiile de server ale site-ului o primesc deja de la `src/start.ts`; operațiile telefonului (`/api/public/mobile/*`)
 * nu, așa că fără acest pas portalurile adăugate din SuperAdmin (DealAlert, cauta.ro, vand.ro, propri.ro) lipsesc din
 * `PORTALS` și din orice stare calculată pe telefon.
 */
export async function withCompletePortalCatalog<T>(work: () => Promise<T>): Promise<T> {
  const { scopedFeedDefinitions, withFeedDefinitions } = await import("./feed-registry-scope.server");
  if (scopedFeedDefinitions().length > 0) return work();
  const { dynamicRegistryDefinitions } = await import("./dynamic-feed-portals.server");
  return withFeedDefinitions(await dynamicRegistryDefinitions(), work);
}
