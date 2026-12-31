/**
 * Înscrierea joburilor de publicare: un job per portal, răspuns imediat.
 * Validările rapide aici; validarea completă (date curente, sloturi) se
 * reface la execuție în worker.
 */
import { getPortalDefinition, portalCanPublish, publishUnavailableMessage, portalDisplayName, type PortalId } from "./registry";
import { imobiliarePortalDecidesSlots, type ImobiliarePublicationMode } from "./imobiliare/card-promotions";
import { DEADLOCK_BUSY_MESSAGE, withDeadlockRetry, type DeadlockRetryOptions } from "@/lib/db-deadlock";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

export type EnqueueInput = {
  organizationId: string;
  superadmin: boolean;
  actorId: string;
  data: {
    propertyId: string;
    selections: { portalId: string; enabled: boolean; promoted?: boolean; /** Bifă de promovare apăsată pe card: limita atinsă oprește cererea înainte de coadă. */ promotionToggle?: boolean; oferaIntent?: "activate" | "resend"; imobiliarePromotions?: import("./imobiliare/card-promotions").ImobiliarePromotionChanges; imobiliareMode?: ImobiliarePublicationMode }[];
    syncExisting: boolean;
  };
  loadAdmin: () => Promise<Admin>;
  activatedPortalIds: (organizationId: string) => Promise<Set<string>>;
  /** Pornit de o programare: nu anulează programarea care rulează. */
  fromSchedule?: boolean;
  /** Limita de promovări pentru bifa „Promovat”; mesajul blochează cererea. Implicit: limitele reale. */
  checkPromotedLimit?: (input: { organizationId: string; propertyId: string; portalKey: string; portalName: string }) => Promise<string | null>;
  /** Pauza și hazardul reîncercării la blocaj reciproc (pentru teste). */
  deadlockRetry?: DeadlockRetryOptions;
};

async function defaultPromotedLimit(input: { organizationId: string; propertyId: string; portalKey: string; portalName: string }): Promise<string | null> {
  const limits = await import("./promotions/limits.server");
  const { PROMOTED_FLAG_SERVICE } = await import("./promotions/limits");
  return limits.ensurePromotionWithinLimit(await limits.promotionLimitDeps(), { ...input, serviceKey: PROMOTED_FLAG_SERVICE, typeLabel: "Promovat" });
}

/**
 * Preferința imoradar24 a anunțului. Pe un rând existent se schimbă numai preferința;
 * `enabled` se scrie doar la crearea rândului, ca nebifat.
 */
export async function saveImoradarPreference(admin: Admin, input: { organizationId: string; propertyId: string; actorId: string; optOut: boolean; exists: boolean }): Promise<boolean> {
  const update = async () => {
    const { error } = await admin.from("portal_publications").update({ imoradar_opt_out: input.optOut, updated_by: input.actorId })
      .eq("organization_id", input.organizationId).eq("property_id", input.propertyId).eq("portal_key", "imobiliare_ro");
    return Boolean(error);
  };
  if (input.exists) return update();
  const { error } = await admin.from("portal_publications").insert({
    organization_id: input.organizationId, property_id: input.propertyId, portal_key: "imobiliare_ro",
    enabled: false, imoradar_opt_out: input.optOut, created_by: input.actorId, updated_by: input.actorId,
  });
  // Rândul a apărut între timp (altă cerere): rămâne cum este, doar preferința se actualizează.
  return error ? update() : false;
}

/** Răspunsul `start_portal_publish_jobs_detailed`: chei de portal pe fiecare rezultat. */
type EnqueueAnswer = { queued?: string[]; covered?: string[]; later_off?: string[]; later_on?: string[] };

/** BF2: alegerea făcută cât portalul lucrează se aplică singură după operațiunea în curs. */
export function laterChoiceMessage(portalName: string, publish: boolean): string {
  return publish
    ? `${portalName}: se publică imediat ce se termină retragerea în curs.`
    : `${portalName}: se retrage imediat ce se termină publicarea în curs.`;
}

export async function enqueuePublishJobsForOrg(input: EnqueueInput) {
  const admin = await input.loadAdmin();
  // IP4: agenția demonstrativă nu bifează, nu programează și nu promovează nimic; retragerile trec mai departe.
  const { reviewDemoRefusal } = await import("@/lib/review-demo.server");
  const demoRefusal = await reviewDemoRefusal(input.organizationId, "publish", admin);
  const allowed = input.superadmin ? null : await input.activatedPortalIds(input.organizationId);
  const { data: publications } = await admin
    .from("portal_publications")
    .select("portal_key, enabled, imobiliare_mode, promoted")
    .eq("organization_id", input.organizationId)
    .eq("property_id", input.data.propertyId);
  const previous = new Map<string, boolean>(
    ((publications ?? []) as { portal_key: string; enabled: boolean }[]).map((p) => [
      p.portal_key,
      p.enabled === true,
    ]),
  );

  const results: { portalId: string; portalName: string; queued: boolean; message: string | null }[] = [];
  const pending: {
    portalId: string;
    name: string;
    row: Record<string, unknown>;
    wanted: EnqueueInput["data"]["selections"][number];
    wasEnabled: boolean;
    /** Debifare repetată a unui portal deja debifat: contează doar dacă mai are o publicare activă. */
    onlyIfActive: boolean;
  }[] = [];

  for (const wanted of input.data.selections) {
    const definition = getPortalDefinition(wanted.portalId);
    if (!definition) continue;
    const name = portalDisplayName(definition.id as PortalId);
    const wasEnabled = previous.get(definition.id) ?? false;
    // BF2/BF3: un portal deja debifat mai poate avea o publicare în coadă sau în lucru; baza de date hotărăște.
    const onlyIfActive = !wanted.enabled && !wasEnabled;

    if (wanted.enabled && demoRefusal) {
      results.push({ portalId: definition.id, portalName: name, queued: false, message: demoRefusal });
      continue;
    }
    if (wanted.enabled && allowed !== null && !allowed.has(definition.id)) {
      results.push({ portalId: definition.id, portalName: name, queued: false, message: `${name} nu este activat pentru agenția ta.` });
      continue;
    }
    if (wanted.enabled && !portalCanPublish(definition.id)) {
      results.push({ portalId: definition.id, portalName: name, queued: false, message: publishUnavailableMessage(definition.id) });
      continue;
    }
    if (wanted.enabled && definition.status !== "available") {
      results.push({ portalId: definition.id, portalName: name, queued: false, message: `Integrarea ${name} nu este încă disponibilă.` });
      continue;
    }
    // Bifa „Promovat” apăsată pe card: limita agentului atinsă blochează bifarea, fără nicio cerere către portal.
    if (wanted.enabled && wanted.promotionToggle && wanted.promoted === true && definition.supports_promoted_flag === true
      && (publications ?? []).find((p: { portal_key: string }) => p.portal_key === definition.id)?.promoted !== true) {
      let blocked: string | null;
      try {
        blocked = await (input.checkPromotedLimit ?? defaultPromotedLimit)({ organizationId: input.organizationId, propertyId: input.data.propertyId, portalKey: definition.id, portalName: definition.display_name });
      } catch {
        blocked = `Limita de promovări pe ${definition.display_name} nu a putut fi verificată, deci anunțul nu a fost promovat.`;
      }
      if (blocked) {
        results.push({ portalId: definition.id, portalName: name, queued: false, message: blocked });
        continue;
      }
    }
    const savedMode = (publications ?? []).find((p: { portal_key: string }) => p.portal_key === definition.id)?.imobiliare_mode;
    const mode = wanted.imobiliareMode ?? (savedMode === "imoradar_only" ? "imoradar_only" : undefined);
    if (wanted.enabled && !wasEnabled && !imobiliarePortalDecidesSlots(definition.id, mode, wanted.imobiliarePromotions)) {
      const { ensurePortalSlotAvailable } = await import("./slots.server");
      const guard = await ensurePortalSlotAvailable(admin, {
        organizationId: input.organizationId,
        portalKey: definition.id,
        portalName: name,
        propertyId: input.data.propertyId,
        actorId: input.actorId,
      });
      if (!guard.ok) {
        results.push({ portalId: definition.id, portalName: name, queued: false, message: guard.message });
        continue;
      }
    }

    pending.push({
      portalId: definition.id,
      name,
      row: {
        portal_key: definition.id,
        enabled: wanted.enabled,
        ...(onlyIfActive ? { only_if_active: true } : {}),
        promoted: wanted.promoted ?? null,
        ...(definition.id === "ofera" ? { ofera_intent: wanted.oferaIntent ?? null } : {}),
        imobiliare_promotions: definition.id === "imobiliare_ro" ? wanted.imobiliarePromotions ?? null : null,
        imobiliare_mode: definition.id === "imobiliare_ro" ? mode ?? null : null,
      },
      wanted,
      wasEnabled,
      onlyIfActive,
    });
  }

  // O singură tranzacție: toate joburile portalurilor și armarea workerului.
  if (pending.length > 0) {
    // Blocajul reciproc (40P01) se reîncearcă; utilizatorul vede un singur mesaj doar la epuizare.
    let answer: EnqueueAnswer | null = null;
    let error: unknown = null;
    // Portalurile deja debifate nu sunt o cerere a agentului: nu primesc mesaj de eroare.
    const asked = pending.filter((p) => !p.onlyIfActive);
    try {
      const out = await withDeadlockRetry<{ data: EnqueueAnswer | null; error: unknown }>(() => admin.rpc("start_portal_publish_jobs_detailed", {
        _org: input.organizationId,
        _property: input.data.propertyId,
        _actor: input.actorId,
        _superadmin: input.superadmin,
        _sync_existing: input.data.syncExisting,
        // Aceeași ordine la fiecare apel: portalurile sortate după cheie.
        _jobs: pending.map((p) => p.row).sort((a, b) => String(a["portal_key"]).localeCompare(String(b["portal_key"]))),
        // Debifarea se salvează în aceeași tranzacție cu jobul de retragere.
        _deselect_now: true,
      }), input.deadlockRetry);
      // Forma veche a răspunsului (listă de chei) rămâne înțeleasă.
      answer = Array.isArray(out.data) ? { queued: out.data as string[] } : out.data;
      error = out.error;
    } catch (e) {
      if (!(e instanceof Error) || e.message !== DEADLOCK_BUSY_MESSAGE) throw e;
      for (const p of asked) results.push({ portalId: p.portalId, portalName: p.name, queued: false, message: DEADLOCK_BUSY_MESSAGE });
      return { results };
    }
    if (error) {
      for (const p of asked) results.push({ portalId: p.portalId, portalName: p.name, queued: false, message: `${p.name}: nu a putut fi pus în coadă.` });
      return { results };
    }
    const queuedKeys = new Set<string>([...(answer?.queued ?? []), ...(answer?.covered ?? [])]);
    const laterOff = new Set<string>(answer?.later_off ?? []);
    const laterOn = new Set<string>(answer?.later_on ?? []);
    for (const p of pending) {
      // BF2: alegerea e salvată; operațiunea pornește singură după cea aflată în lucru.
      if (laterOff.has(p.portalId) || laterOn.has(p.portalId)) {
        results.push({ portalId: p.portalId, portalName: p.name, queued: true, message: laterChoiceMessage(p.name, laterOn.has(p.portalId)) });
        continue;
      }
      if (!queuedKeys.has(p.portalId)) {
        if (!p.onlyIfActive) results.push({ portalId: p.portalId, portalName: p.name, queued: false, message: `${p.name}: se sincronizează deja.` });
        continue;
      }
      if (p.portalId === "imobiliare_ro" && typeof p.wanted.imobiliarePromotions?.promote_imoradar === "boolean") {
        // Persist the explicit per-listing preference with publication, not on checkbox clicks.
        // BF3: only the preference is written; the tick of an existing row is never touched.
        const preferenceError = await saveImoradarPreference(admin, {
          organizationId: input.organizationId, propertyId: input.data.propertyId, actorId: input.actorId,
          optOut: !p.wanted.imobiliarePromotions.promote_imoradar,
          exists: (publications ?? []).some((row: { portal_key: string }) => row.portal_key === p.portalId),
        });
        if (preferenceError) console.error("[portal-publish] imoradar preference could not be persisted");
      }
      results.push({ portalId: p.portalId, portalName: p.name, queued: true, message: null });
    }
  }

  // Publicarea manuală sau debifarea anulează programarea activă a portalului.
  if (!input.fromSchedule) {
    const touched = results.filter((r) => r.queued).map((r) => r.portalId);
    const unchecked = input.data.selections.filter((s) => !s.enabled).map((s) => s.portalId);
    const keys = [...new Set([...touched, ...unchecked])];
    if (keys.length > 0) {
      const { cancelActiveSchedules } = await import("./publish-schedule.server");
      await cancelActiveSchedules(admin, {
        organizationId: input.organizationId,
        propertyId: input.data.propertyId,
        portalKeys: keys,
        actorId: input.actorId,
        reason: unchecked.length > 0 && touched.length === 0 ? "Portal debifat înainte de oră." : "Publicat manual înainte de oră.",
      }).catch((e: unknown) => console.error("[portal-schedule] anularea a eșuat", String(e).slice(0, 200)));
    }
  }

  return { results };
}
