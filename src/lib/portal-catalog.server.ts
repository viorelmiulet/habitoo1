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
  return withFeedDefinitions(await dynamicRegistryDefinitions({ agency: true }), work);
}

/**
 * PI2 — lista cu tot cu portalurile ascunse agențiilor. Numai pentru ecranele SuperAdmin care lucrează cu cererile
 * unui astfel de portal; cel care cheamă a verificat deja rolul.
 */
export async function withHiddenPortalCatalog<T>(work: () => Promise<T>): Promise<T> {
  const { withFeedDefinitions } = await import("./feed-registry-scope.server");
  const { dynamicRegistryDefinitions } = await import("./dynamic-feed-portals.server");
  return withFeedDefinitions(await dynamicRegistryDefinitions(), work);
}

/**
 * Rulează o cerere cu lista de portaluri potrivită adresei ei (`portalCatalogScope`). Chemată de `src/start.ts` pentru
 * fiecare cerere, deci și pentru operațiile telefonului: MP4.
 */
export async function withRequestPortalCatalog<T>(pathname: string, next: () => T): Promise<Awaited<T>> {
  const { portalCatalogScope, portalCatalogShowsHidden } = await import("./portal-catalog-scope");
  const scope = portalCatalogScope(pathname);
  if (scope === "none") return await next();
  const { withFeedDefinitions } = await import("./feed-registry-scope.server");
  if (scope === "complete") {
    const { dynamicRegistryDefinitions } = await import("./dynamic-feed-portals.server");
    // PI2: funcțiile site-ului, telefonul și Habi nu primesc portalurile ascunse agențiilor; lucrătorii de publicare, da.
    return await withFeedDefinitions(await dynamicRegistryDefinitions({ agency: !portalCatalogShowsHidden(pathname) }), next);
  }
  // Paginile publice văd numai portalurile cu afișare publică.
  const { loadPublicDynamicFeedPortals } = await import("./public-feed-portals.server");
  const { publicRead } = await import("./public-read");
  return await withFeedDefinitions(await publicRead("public_feed_registry", loadPublicDynamicFeedPortals, []), next);
}
