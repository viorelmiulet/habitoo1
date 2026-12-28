// FX1 — ștergerea din Studio AI: întâi a cui este generarea, apoi rândul, abia la urmă fișierele. Agenți fictivi,
// bază simulată cu drepturile tabelului (toată agenția vede, numai autorul sau superadministratorul schimbă).
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const world = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], removed: [] as string[], log: [] as string[], updateError: null as null | { message: string }, updateBlocked: false }));
vi.mock("@/lib/ai/features/features.server", () => ({ isAiFeatureEnabled: async () => true }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { storage: { from: () => ({
    remove: async (paths: string[]) => { world.log.push("remove"); world.removed.push(...paths); return { error: null }; },
    createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://storage.test/${path}` }, error: null }),
  }) } },
}));

import { deleteStudio, listStudio, STUDIO_NOT_MINE } from "./studio.server";

const ORG = { mine: "org-casa-model", other: "org-alta-agentie" };
const U = { ana: "ana", bogdan: "bogdan", stranger: "strain", root: "superadmin" };
const orgOf: Record<string, string> = { [U.ana]: ORG.mine, [U.bogdan]: ORG.mine, [U.stranger]: ORG.other, [U.root]: ORG.other };

function client(userId: string) {
  const superadmin = userId === U.root;
  const sees = (r: Row) => superadmin || r["organization_id"] === orgOf[userId];
  const mayChange = (r: Row) => superadmin || (r["organization_id"] === orgOf[userId] && r["created_by"] === userId);
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let one = false;
    let values: Row | null = null;
    const run = () => {
      if (table === "profiles") return { data: { organization_id: orgOf[userId] }, error: null };
      const visible = world.rows.filter((r) => sees(r) && filters.every((f) => f(r)));
      if (values) {
        world.log.push("update");
        if (world.updateError) return { data: null, error: world.updateError };
        const allowed = world.updateBlocked ? [] : visible.filter(mayChange);
        for (const r of allowed) Object.assign(r, values);
        return { data: allowed.map((r) => ({ id: r["id"] })), error: null };
      }
      const copies = visible.map((r) => ({ ...r }));
      return { data: one ? (copies[0] ?? null) : copies, error: null };
    };
    const chain: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
      select: () => chain,
      update: (v: Row) => { values = v; return chain; },
      eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return chain; },
      neq: (k: string, v: unknown) => { filters.push((r) => r[k] !== v); return chain; },
      is: (k: string, v: null) => { filters.push((r) => (r[k] ?? null) === v); return chain; },
      order: () => chain,
      limit: () => chain,
      maybeSingle: () => { one = true; return chain; },
    };
    return chain;
  };
  const rpc = async (name: string) => ({ data: name === "is_superadmin" ? superadmin : null, error: null });
  return { supabase: { from, rpc }, userId };
}

const row = (id: string, createdBy: string, over: Row = {}): Row => ({
  id, organization_id: orgOf[createdBy], created_by: createdBy, kind: "photo_enhance", prompt: "lumină mai clară", status: "succeeded", model: "model-test", error: null,
  created_at: "2026-12-20T10:00:00.000Z", output_url: `${orgOf[createdBy]}/${createdBy}/${id}.png`, source_url: `${orgOf[createdBy]}/${createdBy}/source-${id}`, deleted_at: null, ...over,
});
const stored = (id: string) => world.rows.find((r) => r["id"] === id)!;
const files = (id: string, by: string) => [`${orgOf[by]}/${by}/${id}.png`, `${orgOf[by]}/${by}/source-${id}`];

beforeEach(() => {
  Object.assign(world, { rows: [row("g-ana", U.ana), row("g-bogdan", U.bogdan), row("g-strain", U.stranger), row("g-lucru", U.ana, { status: "running", output_url: null })], removed: [], log: [], updateError: null, updateBlocked: false });
});

describe("ștergerea unui rezultat din Studio AI", () => {
  it("rezultatul propriu: rândul se actualizează întâi, apoi dispar fișierele lui", async () => {
    expect(await deleteStudio(client(U.ana), "g-ana")).toEqual({ ok: true });
    expect(world.log).toEqual(["update", "remove"]);
    expect(world.removed).toEqual(files("g-ana", U.ana));
    expect(stored("g-ana")).toMatchObject({ output_url: null, source_url: null });
    expect(stored("g-ana")["deleted_at"]).toEqual(expect.any(String));
  });

  it("rezultatul unui coleg: refuz cu mesaj, fără actualizare și cu fișierele pe loc", async () => {
    await expect(deleteStudio(client(U.ana), "g-bogdan")).rejects.toThrow("Poți șterge doar rezultatele tale.");
    expect(STUDIO_NOT_MINE).toBe("Poți șterge doar rezultatele tale.");
    expect(world.log).toEqual([]);
    expect(world.removed).toEqual([]);
    expect(stored("g-bogdan")).toMatchObject({ deleted_at: null, output_url: files("g-bogdan", U.bogdan)[0] });
  });

  it("rezultatul altei agenții nu se vede: nimic actualizat, nimic șters", async () => {
    expect(await deleteStudio(client(U.ana), "g-strain")).toEqual({ ok: true });
    expect(world.log).toEqual([]);
    expect(world.removed).toEqual([]);
    expect(stored("g-strain")).toMatchObject({ deleted_at: null });
  });

  it("actualizarea eșuată sau fără niciun rând atins: fișierele rămân", async () => {
    world.updateError = { message: "eroare de test" };
    await expect(deleteStudio(client(U.ana), "g-ana")).rejects.toThrow("eroare de test");
    expect(world.removed).toEqual([]);
    world.updateError = null;
    world.updateBlocked = true;
    await expect(deleteStudio(client(U.ana), "g-ana")).rejects.toThrow(STUDIO_NOT_MINE);
    expect(world.log).toEqual(["update", "update"]);
    expect(world.removed).toEqual([]);
    expect(stored("g-ana")).toMatchObject({ deleted_at: null, output_url: files("g-ana", U.ana)[0] });
  });

  it("o generare în lucru nu se șterge", async () => {
    await expect(deleteStudio(client(U.ana), "g-lucru")).rejects.toThrow("Așteaptă finalizarea generării înainte de ștergere.");
    expect(world.log).toEqual([]);
  });

  it("superadministratorul rămâne cu dreptul de a șterge orice rezultat", async () => {
    expect(await deleteStudio(client(U.root), "g-bogdan")).toEqual({ ok: true });
    expect(world.removed).toEqual(files("g-bogdan", U.bogdan));
  });

  it("lista spune cui i se arată „Șterge”: autorului și superadministratorului, nu colegului", async () => {
    const seenBy = async (user: string) => Object.fromEntries((await listStudio(client(user))).items.map((i) => [i.id, i.canDelete]));
    expect(await seenBy(U.ana)).toEqual({ "g-ana": true, "g-bogdan": false, "g-lucru": true });
    expect(await seenBy(U.bogdan)).toEqual({ "g-ana": false, "g-bogdan": true, "g-lucru": false });
    expect(await seenBy(U.root)).toMatchObject({ "g-ana": true, "g-bogdan": true, "g-strain": true });
  });
});
