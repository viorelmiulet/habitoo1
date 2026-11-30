import { describe, expect, it } from "vitest";
import {
  applyPortalAgentContact, parsePortalContactEmail, parsePortalContactPhone, portalEmailIsAccount, portalEmailLockedMessage,
  type PortalAgentContactOverride,
} from "./agent-contact";
import { loadPortalAgentContacts, portalAgentQuery, portalAgentsQuery, withPortalAgentContacts } from "./agent-contact.server";
import { loadPortalAgentContactsView, savePortalAgentContactsFor, type PortalAgentContactAdminDeps } from "./agent-contact-admin.server";
import { resolveListingContact } from "./listing-contact";

type Row = { organization_id: string; portal: string; user_id: string; email: string | null; phone: string | null };

/** Tabelul `portal_agent_contacts` în memorie, cu aceleași filtre ca interogarea reală. */
function fakeDb(rows: Row[], opts: { fail?: boolean } = {}) {
  const queries: { portal: string; ids: string[] }[] = [];
  return {
    queries,
    from(table: string) {
      if (table !== "portal_agent_contacts") throw new Error(`tabel neașteptat: ${table}`);
      let portal = "";
      const q = {
        select: () => q,
        eq: (_col: string, value: string) => { portal = value; return q; },
        in: async (_col: string, ids: string[]) => {
          queries.push({ portal, ids });
          if (opts.fail) return { data: null, error: { message: "boom" } };
          return { data: rows.filter((r) => r.portal === portal && ids.includes(r.user_id)), error: null };
        },
      };
      return q;
    },
  };
}
const PROFILE = { id: "ana", full_name: "Ana Pop", email: "ana@agentie.ro", phone: "0722111222" };
const profileQuery = <T,>(data: T) => Promise.resolve({ data, error: null });

describe("contactul de portal al agentului", () => {
  it("fără valori de portal se trimit emailul și telefonul din profil", async () => {
    const db = fakeDb([]);
    const r = await portalAgentQuery(db, "storia", "ana", profileQuery(PROFILE));
    expect(r.data).toEqual(PROFILE);
    // Valorile altui portal sau ale altui agent nu se aplică.
    const other = fakeDb([
      { organization_id: "o", portal: "romimo", user_id: "ana", email: "romimo@agentie.ro", phone: "0733000000" },
      { organization_id: "o", portal: "storia", user_id: "bogdan", email: "b@agentie.ro", phone: "0744000000" },
    ]);
    expect((await portalAgentQuery(other, "storia", "ana", profileQuery(PROFILE))).data).toEqual(PROFILE);
    // Fără agent responsabil nu se citește nimic.
    expect((await portalAgentQuery(db, "storia", "ana", profileQuery(null))).data).toBeNull();
    expect(db.queries).toHaveLength(1);
  });

  it("cu valori de portal se trimit acestea; câmpul gol rămâne cel din profil", async () => {
    const db = fakeDb([
      { organization_id: "o", portal: "storia", user_id: "ana", email: "storia@agentie.ro", phone: "0733444555" },
      { organization_id: "o", portal: "romimo", user_id: "ana", email: null, phone: "0755000111" },
      { organization_id: "o", portal: "imopedia", user_id: "ana", email: "imopedia@agentie.ro", phone: null },
    ]);
    expect((await portalAgentQuery(db, "storia", "ana", profileQuery(PROFILE))).data).toEqual({ ...PROFILE, email: "storia@agentie.ro", phone: "0733444555" });
    expect((await portalAgentQuery(db, "romimo", "ana", profileQuery(PROFILE))).data).toEqual({ ...PROFILE, phone: "0755000111" });
    expect((await portalAgentQuery(db, "imopedia", "ana", profileQuery(PROFILE))).data).toEqual({ ...PROFILE, email: "imopedia@agentie.ro" });
    // Contactul anunțului folosește telefonul de portal.
    const contact = resolveListingContact({ assignedTo: "ana", agent: (await portalAgentQuery(db, "storia", "ana", profileQuery(PROFILE))).data });
    expect(contact).toMatchObject({ ok: true, contact: { phone: "0733444555", email: "storia@agentie.ro" } });
  });

  it("feeduri: fiecare agent primește valorile lui pentru portalul feedului", async () => {
    const db = fakeDb([{ organization_id: "o", portal: "imove", user_id: "bogdan", email: "b-imove@agentie.ro", phone: "0766000222" }]);
    const agents = [PROFILE, { id: "bogdan", full_name: "Bogdan Ilie", email: "bogdan@agentie.ro", phone: null }];
    expect(await withPortalAgentContacts(db, "imove", agents)).toEqual([
      PROFILE, { id: "bogdan", full_name: "Bogdan Ilie", email: "b-imove@agentie.ro", phone: "0766000222" },
    ]);
    expect((await portalAgentsQuery(db, "properstar", profileQuery(agents))).data).toEqual(agents);
    // Feedul fără portal (site-ul agenției) nu citește și nu schimbă nimic.
    const before = db.queries.length;
    expect(await withPortalAgentContacts(db, null, agents)).toBe(agents);
    expect(db.queries).toHaveLength(before);
    // Un agent fără telefon în profil intră în feed cu telefonul de portal.
    const withPhone = await withPortalAgentContacts(db, "imove", agents);
    expect(resolveListingContact({ assignedTo: "bogdan", agent: withPhone[1]! }).ok).toBe(true);
  });

  it("unde emailul este contul agentului, emailul de portal nu se aplică, dar telefonul da", async () => {
    const override: PortalAgentContactOverride = { email: "alt@agentie.ro", phone: "0733444555" };
    for (const portal of ["homezz", "housera", "imo24", "vdi", "imobiliare_ro"]) {
      expect(portalEmailIsAccount(portal)).toBe(true);
      expect(applyPortalAgentContact(portal, PROFILE, override)).toEqual({ ...PROFILE, phone: "0733444555" });
    }
    expect(portalEmailIsAccount("storia")).toBe(false);
    expect(portalEmailLockedMessage("HomeZZ")).toBe("Pe HomeZZ, emailul este contul agentului și nu poate fi schimbat aici");
    // Un profil citit doar cu emailul (contul) rămâne neschimbat.
    expect(applyPortalAgentContact("imo24", { email: "ana@agentie.ro" }, override)).toEqual({ email: "ana@agentie.ro" });
    // Profilul fără câmp `email` nu primește unul.
    expect(applyPortalAgentContact("zup", { full_name: "Ana", phone: "0722111222" }, override)).toEqual({ full_name: "Ana", phone: "0733444555" });
  });

  it("citirea eșuată oprește operațiunea, nu trimite contactul din profil", async () => {
    await expect(loadPortalAgentContacts(fakeDb([], { fail: true }), "storia", ["ana"])).rejects.toThrow("Contactul agenților pe portal nu a putut fi citit.");
  });

  it("validarea emailului și a telefonului", () => {
    expect(parsePortalContactEmail("  ")).toEqual({ ok: true, value: null });
    expect(parsePortalContactEmail(" Ana.Portal@Agentie.ro ")).toEqual({ ok: true, value: "ana.portal@agentie.ro" });
    expect(parsePortalContactEmail("ana@")).toEqual({ ok: false, error: "Email invalid." });
    expect(parsePortalContactPhone("")).toEqual({ ok: true, value: null });
    expect(parsePortalContactPhone("+40 733 444 555")).toEqual({ ok: true, value: "0733444555" });
    expect(parsePortalContactPhone("12345").ok).toBe(false);
  });
});

describe("secțiunea „Contact agenți pe portal”", () => {
  function world(saved: Record<string, PortalAgentContactOverride> = {}) {
    const upserts: unknown[] = [];
    const removed: string[][] = [];
    const deps: PortalAgentContactAdminDeps = {
      now: () => new Date("2026-11-30T08:00:00Z"),
      portalName: (key) => ({ storia: "Storia", homezz: "HomeZZ" })[key] ?? null,
      agents: async () => [PROFILE, { id: "bogdan", full_name: "Bogdan Ilie", email: "bogdan@agentie.ro", phone: null }],
      contacts: async () => new Map(Object.entries(saved)),
      upsert: async (rows) => { upserts.push(...rows); },
      remove: async (_o, _p, ids) => { removed.push(ids); },
    };
    return { deps, upserts, removed };
  }

  it("un rând pe agent, cu valorile din cont pentru placeholder", async () => {
    const view = await loadPortalAgentContactsView(world({ ana: { email: "storia@agentie.ro", phone: null } }).deps, { organizationId: "o", portalKey: "storia" });
    expect(view).toEqual({
      portalKey: "storia", portalName: "Storia", emailLocked: false,
      agents: [
        { userId: "ana", name: "Ana Pop", profileEmail: "ana@agentie.ro", profilePhone: "0722111222", email: "storia@agentie.ro", phone: null },
        { userId: "bogdan", name: "Bogdan Ilie", profileEmail: "bogdan@agentie.ro", profilePhone: null, email: null, phone: null },
      ],
    });
    expect((await loadPortalAgentContactsView(world().deps, { organizationId: "o", portalKey: "homezz" })).emailLocked).toBe(true);
  });

  it("salvarea normalizează valorile, șterge rândurile golite și respinge valorile invalide sau agenții din altă agenție", async () => {
    const w = world();
    const result = await savePortalAgentContactsFor(w.deps, { organizationId: "o", portalKey: "storia", actorId: "admin", agents: [
      { userId: "ana", email: " Storia@Agentie.ro ", phone: "+40 733 444 555" },
      { userId: "bogdan", email: "", phone: null },
    ] });
    expect(result).toEqual({ saved: 1 });
    expect(w.upserts).toEqual([{ organization_id: "o", portal: "storia", user_id: "ana", email: "storia@agentie.ro", phone: "0733444555", updated_by: "admin", updated_at: "2026-11-30T08:00:00.000Z" }]);
    expect(w.removed).toEqual([["bogdan"]]);
    const bad = world();
    await expect(savePortalAgentContactsFor(bad.deps, { organizationId: "o", portalKey: "storia", actorId: "admin", agents: [{ userId: "ana", email: "nu-e-email", phone: null }] })).rejects.toThrow("Ana Pop: Email invalid.");
    await expect(savePortalAgentContactsFor(bad.deps, { organizationId: "o", portalKey: "storia", actorId: "admin", agents: [{ userId: "ana", email: null, phone: "123" }] })).rejects.toThrow("Ana Pop: Telefon mobil invalid");
    await expect(savePortalAgentContactsFor(bad.deps, { organizationId: "o", portalKey: "storia", actorId: "admin", agents: [{ userId: "strain", email: null, phone: null }] })).rejects.toThrow("Agentul nu face parte din această agenție.");
    expect(bad.upserts).toEqual([]);
  });

  it("pe portalul unde emailul este contul agentului, emailul nu se salvează", async () => {
    const w = world();
    await savePortalAgentContactsFor(w.deps, { organizationId: "o", portalKey: "homezz", actorId: "admin", agents: [{ userId: "ana", email: "alt@agentie.ro", phone: "0733444555" }] });
    expect(w.upserts).toMatchObject([{ portal: "homezz", user_id: "ana", email: null, phone: "0733444555" }]);
  });
});
