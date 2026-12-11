/**
 * CO1: importul unei oferte din Colaborare în portofoliul agentului.
 * Regulile (cine poate importa, ce se copiază, un singur import activ pe agenție) sunt în baza de date
 * (`import_collaboration_offer`); aici sunt doar contractul rezultatului și lucrătorul care copiază pozele.
 */
import { z } from "zod";

export const COLLABORATION_IMPORT_BUCKET = "property-media";
export const COLLABORATION_IMPORT_IMAGE_BATCH = 10;
export const COLLABORATION_IMPORT_FAILED_TEXT = "Oferta nu a putut fi importată. Reîncearcă.";

const resultSchema = z.object({
  created: z.boolean(),
  propertyId: z.string().uuid(),
  reference: z.string().nullable(),
  importedByName: z.string(),
  importedByMe: z.boolean(),
  importedAt: z.string(),
  photos: z.number().int().nonnegative(),
});
/** `created: false` = agenția avea deja un import activ al ofertei; `importedByName` spune cine l-a făcut. */
export type CollaborationImportResult = z.infer<typeof resultSchema>;

type RpcClient = { rpc: (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }> };

/** Coduri folosite de regulile importului pentru refuzuri explicate utilizatorului; restul primesc un mesaj general. */
const EXPLAINED_CODES = new Set(["42501", "P0002", "22023"]);

/** Apelează importul cu identitatea utilizatorului. Erorile neașteptate nu ajung la utilizator. */
export async function importCollaborationOfferCore(client: RpcClient, offerId: string): Promise<CollaborationImportResult> {
  const { data, error } = await client.rpc("import_collaboration_offer", { _property_id: offerId });
  if (error) {
    if (error.code && EXPLAINED_CODES.has(error.code) && error.message) throw new Error(error.message);
    console.error("[collaboration-import]", error.code, error.message);
    throw new Error(COLLABORATION_IMPORT_FAILED_TEXT);
  }
  const parsed = resultSchema.safeParse(data);
  if (!parsed.success) throw new Error(COLLABORATION_IMPORT_FAILED_TEXT);
  return parsed.data;
}

export type CollaborationImportImage = { image_id: string; source_path: string; target_path: string };
export type CollaborationImportImagePorts = {
  claim: (limit: number) => Promise<CollaborationImportImage[]>;
  /** Copiază fișierul în folderul agenției care a importat; `true` și când fișierul există deja. Nu atinge sursa. */
  copyFile: (from: string, to: string) => Promise<boolean>;
  /** Fișierul există: poza poate intra în galeria anunțului importat. */
  done: (imageId: string) => Promise<void>;
  /** Copierea nu a reușit: baza de date programează reîncercarea sau abandonează poza. */
  fail: (imageId: string, error: string) => Promise<void>;
  now?: () => number;
};

const message = (e: unknown) => (e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : "eroare necunoscută");

/** O rulare a lucrătorului: câteva poze, în limita de timp. O poză apare pe anunț doar după `done`. */
export async function runCollaborationImportImages(ports: CollaborationImportImagePorts, options: { budgetMs?: number; batch?: number; maxRounds?: number } = {}) {
  const now = ports.now ?? Date.now;
  const started = now();
  const budget = options.budgetMs ?? 15_000;
  const out = { copied: 0, failed: 0 };
  for (let round = 0; round < (options.maxRounds ?? 4) && now() - started < budget; round++) {
    const images = await ports.claim(options.batch ?? COLLABORATION_IMPORT_IMAGE_BATCH);
    if (!images.length) break;
    for (const image of images) {
      // Pozele rămase nerezolvate își pierd rezervarea și sunt reluate la rularea următoare.
      if (now() - started >= budget) break;
      try {
        if (!(await ports.copyFile(image.source_path, image.target_path))) throw new Error("fișierul nu a putut fi copiat");
        await ports.done(image.image_id);
        out.copied += 1;
      } catch (e) {
        out.failed += 1;
        await ports.fail(image.image_id, message(e)).catch(() => {});
      }
    }
  }
  return out;
}

/** CO2: importul activ al agenției mele pentru o ofertă. `canOpen` = anunțul importat e în portofoliul pe care îl văd. */
export type CollaborationImportState = {
  propertyId: string;
  reference: string | null;
  importedByName: string;
  importedByMe: boolean;
  importedAt: string;
  canOpen: boolean;
};
/** CO2: ce arată pagina unui anunț importat. `note` lipsește la o clonă a unui anunț importat (rămâne doar blocarea). */
export type PropertyCollaborationImport = {
  imported: boolean;
  note: { agencyName: string | null; importedAt: string; commissionPercent: number | null; terms: string | null } | null;
};
export const COLLABORATION_IMPORT_LOCKED_TEXT = "Un anunț importat din Colaborare nu poate fi oferit mai departe.";
