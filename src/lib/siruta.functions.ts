// Server functions pentru nomenclatorul oficial SIRUTA.
// Citirea statisticilor este permisă oricărui utilizator autentificat (RLS: read-only),
// dar importul/actualizarea nomenclatorului este permis exclusiv superadminului și este auditat.
import { createServerFn } from "@tanstack/react-start";
import { requireActiveOrgAuth } from "@/lib/org-access";

type AuthContext = {
  supabase: {
    rpc: (
      fn: "is_superadmin",
    ) => PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
  };
  userId: string;
};

async function assertSuperadmin(context: AuthContext) {
  const { data, error } = await context.supabase.rpc("is_superadmin");
  if (error || data !== true) {
    throw new Error("Acces refuzat: importul nomenclatorului este permis exclusiv superadminului.");
  }
  return context.userId;
}

export type NomenclatureStats = {
  counties: number;
  uats: number;
  localities: number;
  version: string | null;
  importedAt: string | null;
  sourceUrl: string | null;
};

export const getNomenclatureStats = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<NomenclatureStats> => {
    const { nomenclatureStatsCore } = await import("@/lib/siruta-admin.server");
    return nomenclatureStatsCore(context.supabase as never);
  });

export type SirutaImportResult = {
  version: string;
  counties: number;
  uats: number;
  localities: number;
  skipped: number;
  importedAt: string;
  propertiesChecked: number;
  propertiesMigrated: number;
};

export const importSiruta = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<SirutaImportResult> => {
    const actorId = await assertSuperadmin(context);
    const { getRequest } = await import("@tanstack/react-start/server");
    const { importSirutaCore } = await import("@/lib/siruta-admin.server");
    return importSirutaCore(actorId, new URL(getRequest().url).origin);
  });
