// SA4 — uneltele de sistem ale administratorului de platformă în aplicația de telefon. Fiecare operație întreabă întâi
// baza de date dacă cel care cheamă este superadmin (`assertPlatformAdmin`), apoi cheamă nucleele paginilor SuperAdmin
// de pe site: aceleași citiri, aceleași schimbări, același jurnal. O acțiune care are întrebare se face numai cu
// `confirmed`.
//
// Furnizorul AI: de aici se schimbă numai furnizorul pentru text și modelele, prin `saveAiModelSettingsCore`. Actele
// de identitate și contractele rămân pe Gemini prin cod; nicio valoare primită de la telefon nu ajunge la acea regulă.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/integrations/supabase/types";
import { aiModelSaveSchema, aiModelTestSchema } from "@/lib/ai/model-settings";
import { apiError } from "@/lib/api-route";
import { DEFAULT_CALCULATOR_CONFIG, calculatorFormToConfig, resolveCalculatorConfig, type CalculatorConfig } from "@/lib/home-calculator";
import type { LocalityHit, MusicRow, NomenclatureData, ToolAct, ToolView } from "@/lib/mobile-platform-system";
import {
  AI_PROVIDER_FORM_KEYS, AI_TEXT, CALCULATOR_TEXT, DELETION_TEXT, MUSIC_TEXT, NOMENCLATURE_TEXT, SYSTEM_CONFIRM_FIRST, SYSTEM_GONE,
  adsDays, adsView, aiAgenciesView, aiAgencyView, aiBonusForm, aiCostsForm, aiCreditsForm, aiModelsForm, aiProviderForm, aiView, calculatorForm, calculatorFormValues, calculatorView,
  collectorRan, creditsWithValues, deletionRequestsView, indexSynced, isAiFeature, isAiSlot, liveSourceForm, liveSourceValues, localitySearch, musicEditForm, musicGenerateForm,
  musicItemView, musicLicense, musicMove, musicView, nomenclatureView, postalDone, sirutaImported, switchTarget, wholeNumber,
} from "@/lib/mobile-platform-system";
import { assertPlatformAdmin, refusal } from "@/lib/mobile-platform.server";
import { AI_FEATURE_KEYS } from "@/lib/ai/features/keys";
import { AI_CREDIT_MAX } from "@/lib/ai/credits/settings";
import { MUSIC_BUCKET, MUSIC_SIGNED_SECONDS, MUSIC_STYLES, validateTrackInput } from "@/lib/video-music";
import { MUSIC_AI_MAX_SECONDS, MUSIC_AI_MIN_SECONDS, validateAiMusicInput } from "@/lib/video-music-ai";

type Db = SupabaseClient<Database>;
export type SystemAsk = { tool: ToolView["tool"]; id?: string | undefined; search?: string | undefined; offset?: number | undefined; filters?: Record<string, string> | undefined; form?: string | undefined };
export type SystemActAsk = { tool: ToolView["tool"]; id?: string | undefined; filters?: Record<string, string> | undefined; action: string; target?: string | undefined; confirmed?: boolean | undefined; typed?: string | undefined; values?: Record<string, string> | undefined };
/** Ce poartă un ecran între cererea unei acțiuni și răspunsul ei (rezultatul unui lot de coduri poștale). */
type Carry = { postal?: NomenclatureData["postal"] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOf = (id: string | undefined, gone: string): string => {
  if (!id || !UUID.test(id)) throw apiError(404, gone);
  return id;
};
const must = (confirmed: boolean | undefined) => {
  if (confirmed !== true) throw apiError(400, SYSTEM_CONFIRM_FIRST);
};
/** Cât timp administratorul lucrează pe site în contul unui utilizator, nicio acțiune administrativă nu trece (ca pe site). */
async function noImpersonation(userId: string): Promise<void> {
  const { assertNoActiveImpersonation } = await import("@/lib/impersonation.functions");
  await assertNoActiveImpersonation(userId).catch(refusal);
}
/** Propoziția regulii încălcate ajunge la administrator ca refuz, nu ca eroare de server. */
const rule = (problem: unknown): never => {
  if (problem instanceof Error && !("status" in problem) && problem.message.trim() && problem.message.length <= 400 && /^[A-ZĂÂÎȘȚ„]/.test(problem.message.trim())) throw apiError(400, problem.message.trim());
  return refusal(problem);
};

/* ------------------------------ Citiri ------------------------------ */

const MUSIC_COLUMNS = "id,title,style,artist,source_url,license,storage_path,duration_sec,certificate_path,active,position,original_filename,file_size_bytes";
async function musicRows(db: Db): Promise<MusicRow[]> {
  const { data, error } = await db.from("video_music_tracks").select(MUSIC_COLUMNS).order("position").order("created_at");
  if (error) throw error;
  return (data ?? []) as MusicRow[];
}
async function calculatorConfig(db: Db): Promise<{ config: CalculatorConfig; fallback: boolean }> {
  const { data, error } = await db.from("home_calculator_settings").select("config").eq("id", true).maybeSingle();
  if (error) throw error;
  return resolveCalculatorConfig(data?.config ?? null);
}
async function localityHits(db: Db, search: string): Promise<LocalityHit[]> {
  const { data, error } = await db
    .from("ro_localities")
    .select("id,name,type,postal_code,siruta_code,ro_uats(name),ro_counties(name)")
    .ilike("name", `%${search}%`)
    .eq("active", true)
    .order("name")
    .order("siruta_code")
    .limit(30);
  if (error) throw error;
  type Hit = { id: string; name: string; type: string; postal_code: string | null; siruta_code: number; ro_uats: { name: string } | null; ro_counties: { name: string } | null };
  return ((data ?? []) as unknown as Hit[]).map((r) => ({ id: r.id, name: r.name, type: r.type, county: r.ro_counties?.name ?? null, uat: r.ro_uats?.name ?? null, postalCode: r.postal_code, sirutaCode: r.siruta_code }));
}
const liveSources = async () => (await import("@/lib/acp/market-query/sources-admin.server")).listMarketQuerySourcesCore();
async function nomenclatureData(db: Db, search: string | undefined, carry: Carry): Promise<NomenclatureData> {
  const wanted = localitySearch(search);
  const [stats, imobiliare, index, collector, live, hits] = await Promise.all([
    (await import("@/lib/siruta-admin.server")).nomenclatureStatsCore(db),
    (await import("@/lib/imobiliare-locations-admin.server")).imobiliareLocationStatsCore(db).catch(() => null),
    (await import("@/lib/market/indices/indices-admin.server")).marketIndexOverviewCore().catch(() => null),
    (await import("@/lib/collector/collector-admin.server")).listCollectorSourcesCore().catch(() => null),
    liveSources().catch(() => null),
    wanted ? localityHits(db, wanted) : Promise.resolve(null),
  ]);
  return { stats, imobiliare, index, collector, live, hits, postal: carry.postal ?? null };
}
const aiAgencies = async () => (await import("@/lib/ai/features/features-admin.server")).listOrganizationAiFeaturesCore();
async function aiAgency(id: string | undefined) {
  const organizationId = uuidOf(id, AI_TEXT.agencyGone);
  const row = (await aiAgencies()).find((r) => r.organizationId === organizationId);
  if (!row) throw apiError(404, AI_TEXT.agencyGone);
  return row;
}
const aiModels = async (db: Db) => (await import("@/lib/ai/models.server")).getAiModelSettingsCore(db);
const aiCredits = async (db: Db) => (await import("@/lib/ai/credits/credits-admin.server")).getAiCreditSettingsCore(db);
const agencyCredits = async (db: Db, organizationId: string) => (await import("@/lib/superadmin-agency-admin.server")).readOrganizationAiCredits(db as never, organizationId);

async function screen(db: Db, base: string, input: SystemAsk, carry: Carry = {}): Promise<ToolView> {
  switch (input.tool) {
    case "ai": {
      const [models, credits, speed, agencies] = await Promise.all([
        aiModels(db), aiCredits(db),
        (await import("@/lib/ai/assistant/habi-speed.server")).loadHabiSpeed().catch(() => null),
        aiAgencies(),
      ]);
      return aiView({ models, credits, speed, agencies: agencies.length }, Date.now());
    }
    case "ai-agencies": {
      const [rows, usage] = await Promise.all([aiAgencies(), (await import("@/lib/ai/credits/credits-admin.server")).listAiCreditUsageCore(db).catch(() => [])]);
      return aiAgenciesView(rows, usage, input.search);
    }
    case "ai-agency": {
      const row = await aiAgency(input.id);
      return aiAgencyView(row, await agencyCredits(db, row.organizationId).catch(() => null));
    }
    case "ads": {
      const days = adsDays(input.filters);
      const { readAdsDashboard } = await import("@/lib/ads-dashboard.server");
      // Cheile conexiunii se citesc aici și nu pleacă spre telefon.
      const result = await readAdsDashboard(days, {
        bearerToken: process.env["LOVABLE_API_KEY"],
        connectionApiKey: process.env["GOOGLE_ADS_API_KEY"],
        customerId: process.env["GOOGLE_ADS_CUSTOMER_ID"],
        loginCustomerId: process.env["GOOGLE_ADS_LOGIN_CUSTOMER_ID"],
      }).catch(() => null);
      return adsView(result, days, base);
    }
    case "music":
      return musicView(await musicRows(db), input.search, base);
    case "music-item": {
      const found = musicItemView(await musicRows(db), uuidOf(input.id, MUSIC_TEXT.gone));
      if (!found) throw apiError(404, MUSIC_TEXT.gone);
      return found;
    }
    case "nomenclature":
      return nomenclatureView(await nomenclatureData(db, input.search, carry), input.search, base);
    case "calculator": {
      const stored = await calculatorConfig(db);
      return calculatorView(stored.config, stored.fallback);
    }
    case "deletion-requests":
      return deletionRequestsView(await (await import("@/lib/account-deletion-requests.server")).listAccountDeletionRequestsCore());
  }
}

async function formOf(db: Db, input: SystemAsk): Promise<ToolView["form"]> {
  const name = input.form ?? "";
  switch (input.tool) {
    case "ai":
      if (name === "provider") return aiProviderForm(await aiModels(db));
      if (name === "models") return aiModelsForm(await aiModels(db));
      if (name === "credits") return aiCreditsForm(await aiCredits(db));
      if (name === "costs") return aiCostsForm(await aiCredits(db));
      break;
    case "ai-agency":
      if (name === "bonus") {
        const row = await aiAgency(input.id);
        return aiBonusForm(row.organizationName, (await agencyCredits(db, row.organizationId).catch(refusal)).bonus);
      }
      break;
    case "music":
      if (name === "generate") return musicGenerateForm();
      break;
    case "music-item":
      if (name === "edit") {
        const row = (await musicRows(db)).find((r) => r.id === input.id);
        if (row) return musicEditForm(row);
      }
      break;
    case "nomenclature":
      if (name.startsWith("live:")) {
        const source = (await liveSources()).find((l) => l.key === name.slice(5));
        if (source) return liveSourceForm(source);
      }
      break;
    case "calculator":
      if (name === "rates") return calculatorForm((await calculatorConfig(db)).config);
      break;
    default:
      break;
  }
  throw apiError(404, SYSTEM_GONE);
}

/** Un ecran al uneltelor de sistem. Doar superadmin: verificarea este prima, înaintea oricărei citiri. */
export async function mobilePlatformSystemTool(db: Db, base: string, input: SystemAsk): Promise<ToolView> {
  await assertPlatformAdmin(db);
  if (input.form) {
    const found = await formOf(db, input);
    return { ...(await screen(db, base, { ...input, form: undefined })), form: found };
  }
  return screen(db, base, input);
}

/* ------------------------------ Acțiuni ------------------------------ */

export async function mobilePlatformSystemToolAct(db: Db, caller: { userId: string; origin: string }, base: string, input: SystemActAsk): Promise<ToolAct> {
  await assertPlatformAdmin(db);
  await noImpersonation(caller.userId);
  const again = async (carry: Carry = {}) => screen(db, base, { tool: input.tool, id: input.id, filters: input.filters }, carry);
  const answer = async (done: boolean, message: string, over: Partial<ToolAct> = {}, carry: Carry = {}): Promise<ToolAct> => ({ done, message, gone: false, view: await again(carry), open: null, go: null, ...over });
  const left = (message: string): ToolAct => ({ done: true, message, gone: true, view: null, open: null, go: null });
  const values = input.values ?? {};

  switch (input.tool) {
    case "ai": {
      const models = await import("@/lib/ai/models.server");
      switch (input.action) {
        case "provider":
        case "models": {
          const current = await models.getAiModelSettingsCore(db);
          // Formularul furnizorului poartă numai furnizorul pentru text și modelul Muse; orice altă cheie este lăsată deoparte.
          const next =
            input.action === "provider"
              ? { ...current.saved, ...Object.fromEntries(AI_PROVIDER_FORM_KEYS.filter((k) => values[k] !== undefined).map((k) => [k, values[k]])) }
              : { ...current.saved, ...Object.fromEntries(Object.keys(current.saved).filter((k) => values[k] !== undefined).map((k) => [k, values[k]])) };
          const parsed = aiModelSaveSchema.safeParse(next);
          if (!parsed.success) throw apiError(400, parsed.error.issues[0]?.message || "Numele modelului nu este valid.");
          await models.saveAiModelSettingsCore(db, caller.userId, parsed.data).catch(rule);
          return answer(true, AI_TEXT.modelsSaved);
        }
        case "test": {
          const current = await models.getAiModelSettingsCore(db);
          const slot = input.target === "muse" ? "muse" : isAiSlot(input.target) ? input.target : null;
          if (!slot) break;
          // Se testează modelul salvat; gol înseamnă modelul implicit, ca la câmpul gol de pe site.
          const parsed = aiModelTestSchema.safeParse({ slot, model: slot === "muse" ? current.text.museModel : current.saved[slot] });
          if (!parsed.success) throw apiError(400, "Numele modelului nu este valid.");
          const result = await models.testAiModelCore(db, parsed.data).catch(rule);
          return answer(result.ok, result.message);
        }
        case "credits":
        case "costs": {
          const cores = await import("@/lib/ai/credits/credits-admin.server");
          const next = creditsWithValues(await cores.getAiCreditSettingsCore(db), input.action, values);
          if (!next) throw apiError(400, AI_TEXT.wholeNumber);
          await cores.saveAiCreditSettingsCore(db, caller.userId, next).catch(rule);
          return answer(true, AI_TEXT.creditsSaved);
        }
        default:
          break;
      }
      break;
    }
    case "ai-agency": {
      const row = await aiAgency(input.id);
      const cores = await import("@/lib/ai/features/features-admin.server");
      switch (input.action) {
        case "feature": {
          const wanted = switchTarget(input.target);
          if (!wanted || !isAiFeature(wanted.key)) break;
          await cores.setOrganizationAiFeatureCore(caller.userId, { organizationId: row.organizationId, featureKey: wanted.key, enabled: wanted.on }).catch(rule);
          return answer(true, wanted.on ? AI_TEXT.on : AI_TEXT.off);
        }
        case "all": {
          const wanted = switchTarget(input.target);
          if (!wanted || wanted.key !== "all") break;
          if (!wanted.on) must(input.confirmed);
          for (const featureKey of AI_FEATURE_KEYS) await cores.setOrganizationAiFeatureCore(caller.userId, { organizationId: row.organizationId, featureKey, enabled: wanted.on }).catch(rule);
          return answer(true, wanted.on ? AI_TEXT.allOn : AI_TEXT.allOff);
        }
        case "bonus": {
          const bonus = wholeNumber(values["bonus"], 0, AI_CREDIT_MAX);
          if (bonus === null) throw apiError(400, AI_TEXT.wholeNumber);
          const { setOrganizationBonusCreditsCore } = await import("@/lib/superadmin-agency-admin.server");
          await setOrganizationBonusCreditsCore(db as never, caller.userId, { organizationId: row.organizationId, bonus }).catch(rule);
          return answer(true, AI_TEXT.bonusSaved);
        }
        default:
          break;
      }
      break;
    }
    case "music": {
      if (input.action !== "generate") break;
      must(input.confirmed);
      const durationSec = wholeNumber(values["durationSec"], MUSIC_AI_MIN_SECONDS, MUSIC_AI_MAX_SECONDS);
      const data = { title: (values["title"] ?? "").trim(), style: values["style"] ?? "", description: (values["description"] ?? "").trim(), durationSec: durationSec ?? Number.NaN };
      const problem = validateAiMusicInput(data);
      if (problem || durationSec === null || !(MUSIC_STYLES as readonly string[]).includes(data.style)) throw apiError(400, problem ?? `Durata trebuie să fie între ${MUSIC_AI_MIN_SECONDS} și ${MUSIC_AI_MAX_SECONDS} de secunde.`);
      const { generateVideoMusicCore } = await import("@/lib/video-music-ai-admin.server");
      const result = await generateVideoMusicCore(db as never, caller.userId, data);
      return result.ok ? answer(true, MUSIC_TEXT.generated) : answer(false, result.message);
    }
    case "music-item": {
      const id = uuidOf(input.id, MUSIC_TEXT.gone);
      const rows = await musicRows(db);
      const row = rows.find((r) => r.id === id);
      if (!row) throw apiError(404, MUSIC_TEXT.gone);
      switch (input.action) {
        case "listen":
        case "certificate": {
          const path = input.action === "listen" ? row.storage_path : row.certificate_path;
          if (!path) break;
          // Adresa trăiește cinci minute și pleacă numai spre ecranul care a cerut-o.
          const { data } = await db.storage.from(MUSIC_BUCKET).createSignedUrl(path, MUSIC_SIGNED_SECONDS);
          return data?.signedUrl ? answer(true, row.title, { open: data.signedUrl }) : answer(false, MUSIC_TEXT.openFailed);
        }
        case "active": {
          const wanted = switchTarget(input.target);
          if (!wanted || wanted.key !== "active") break;
          const { error } = await db.from("video_music_tracks").update({ active: wanted.on }).eq("id", id);
          if (error) return refusal(error);
          return answer(true, wanted.on ? MUSIC_TEXT.on : MUSIC_TEXT.off);
        }
        case "move": {
          const swap = musicMove(rows, id, input.target === "up" ? -1 : 1);
          if (!swap || (input.target !== "up" && input.target !== "down")) return answer(false, "Piesa este deja la capătul listei.");
          const first = await db.from("video_music_tracks").update({ position: swap.a.position }).eq("id", swap.a.id);
          const second = first.error ? first : await db.from("video_music_tracks").update({ position: swap.b.position }).eq("id", swap.b.id);
          if (first.error || second.error) return refusal(first.error ?? second.error);
          return answer(true, MUSIC_TEXT.moved);
        }
        case "edit": {
          const license = musicLicense(values);
          const problem = validateTrackInput({ title: values["title"] ?? "", style: values["style"] ?? "", sourceUrl: values["sourceUrl"] ?? "", license, requireFile: false });
          if (problem) throw apiError(400, problem);
          const { error } = await db.from("video_music_tracks").update({ title: (values["title"] ?? "").trim(), style: values["style"] ?? "", artist: (values["artist"] ?? "").trim() || null, source_url: (values["sourceUrl"] ?? "").trim(), license }).eq("id", id);
          if (error) return refusal(error);
          return answer(true, MUSIC_TEXT.saved);
        }
        case "delete": {
          must(input.confirmed);
          const { error } = await db.from("video_music_tracks").delete().eq("id", id);
          if (error) return refusal(error);
          await db.storage.from(MUSIC_BUCKET).remove([row.storage_path, ...(row.certificate_path ? [row.certificate_path] : [])]);
          return left(MUSIC_TEXT.deleted);
        }
        default:
          break;
      }
      break;
    }
    case "nomenclature": {
      switch (input.action) {
        case "import": {
          must(input.confirmed);
          // Importul citește fișierul oficial prin adresa la care a venit cererea, ca pe site.
          const { importSirutaCore } = await import("@/lib/siruta-admin.server");
          return answer(true, sirutaImported(await importSirutaCore(caller.userId, caller.origin).catch(rule)));
        }
        case "index-sync": {
          const { syncMarketIndicesCore } = await import("@/lib/market/indices/indices-admin.server");
          const result = await syncMarketIndicesCore(caller.userId, true).catch(rule);
          return answer(result.status !== "failed", indexSynced(result));
        }
        case "postal": {
          must(input.confirmed);
          const { backfillPostalCodesCore } = await import("@/lib/geo/postal-code-backfill.server");
          const result = await backfillPostalCodesCore({ limit: 25 }).catch(rule);
          return answer(true, postalDone(result.processed), {}, { postal: result.items });
        }
        case "collector": {
          const wanted = switchTarget(input.target);
          if (!wanted) break;
          const { setCollectorSourceEnabledCore } = await import("@/lib/collector/collector-admin.server");
          await setCollectorSourceEnabledCore({ key: wanted.key, enabled: wanted.on }).catch(rule);
          return answer(true, wanted.on ? NOMENCLATURE_TEXT.sourceOn : NOMENCLATURE_TEXT.sourceOff);
        }
        case "collector-run": {
          must(input.confirmed);
          if (!input.target) break;
          const { runCollectorSourceCore } = await import("@/lib/collector/collector-admin.server");
          const result = await runCollectorSourceCore(caller.userId, input.target).catch(rule);
          return answer(result.status !== "failed", collectorRan(result));
        }
        case "live": {
          const wanted = switchTarget(input.target);
          if (!wanted) break;
          const { setMarketQuerySourceCore } = await import("@/lib/acp/market-query/sources-admin.server");
          await setMarketQuerySourceCore({ key: wanted.key, enabled: wanted.on }).catch(rule);
          return answer(true, wanted.on ? NOMENCLATURE_TEXT.sourceOn : NOMENCLATURE_TEXT.sourceOff);
        }
        default: {
          if (!input.action.startsWith("live:")) break;
          const key = input.action.slice(5);
          if (!(await liveSources()).some((l) => l.key === key)) throw apiError(404, SYSTEM_GONE);
          const settings = liveSourceValues(values);
          if (!settings) throw apiError(400, "Verifică valorile: timpul între 500 și 20000 ms, raza până la 200 km, banda între 5 și 200%.");
          const { setMarketQuerySourceCore } = await import("@/lib/acp/market-query/sources-admin.server");
          await setMarketQuerySourceCore({ key, ...settings }).catch(rule);
          return answer(true, NOMENCLATURE_TEXT.sourceSaved);
        }
      }
      break;
    }
    case "calculator": {
      const save = async (config: CalculatorConfig) => {
        const { error } = await db.from("home_calculator_settings").upsert({ id: true, config: config as unknown as NonNullable<Json>, updated_at: new Date().toISOString(), updated_by: caller.userId });
        if (error) return refusal(error);
        return answer(true, CALCULATOR_TEXT.saved);
      };
      if (input.action === "rates") {
        const check = calculatorFormToConfig(calculatorFormValues(values));
        if (!check.ok) throw apiError(400, `${CALCULATOR_TEXT.refused} ${check.errors.join(" ")}`.slice(0, 600));
        return save(check.config);
      }
      if (input.action === "reset") {
        must(input.confirmed);
        return save(DEFAULT_CALCULATOR_CONFIG);
      }
      break;
    }
    case "deletion-requests": {
      if (input.action !== "cancel") break;
      must(input.confirmed);
      const id = uuidOf(input.target, DELETION_TEXT.gone);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { cancelSelfDeletion } = await import("@/lib/account-self-deletion.server");
      await cancelSelfDeletion(supabaseAdmin, caller.userId, id, null).catch(rule);
      return answer(true, DELETION_TEXT.cancelled);
    }
    default:
      break;
  }
  throw apiError(400, "Acțiunea nu este cunoscută.");
}
