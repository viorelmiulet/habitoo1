// DU1 — regulile celor două spații pe web și pe server: texte, adrese, varianta sigură, golirea datelor la comutare,
// rolurile citite cu cheia de serviciu și contractul operațiilor pentru telefon (numai adăugiri). Fără bază de date
// reală și fără apeluri reale; regulile de acces din baza de date sunt în `workspace/du1-db.test.ts`.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { contractBreaks, type ContractOp } from "@/lib/mobile-contract-compare";
import { NO_WORKSPACE, OFFER_TEXT, otherWorkspace, pathWorkspace, readWorkspaceState, rolesInSpace, sessionIdFromBearer, SPACE_HEADER, SWITCH_FAILED, switchRow, WORKSPACE_HOME, WORKSPACE_NAME, workspaceOffer } from "@/lib/workspace";
import { switchWorkspace } from "@/lib/workspace-switch";

const USER = "66666666-6666-4666-8666-666666666666";
const SESSION = "cccccccc-0000-4000-8000-000000000001";
const bearer = (claims: Record<string, unknown>) => `Bearer x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`;

const admin = vi.hoisted(() => ({ rpc: vi.fn() }));
const request = vi.hoisted(() => ({ current: null as Request | null }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: admin }));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => {
    if (!request.current) throw new Error("în afara unei cereri");
    return request.current;
  },
}));

beforeEach(() => {
  admin.rpc.mockReset();
  request.current = null;
});

describe("DU1 textele și spațiile", () => {
  it("butonul are aceleași texte ca în aplicația de telefon", () => {
    const phone = readFileSync("expo/lib/workspace.ts", "utf8");
    for (const current of ["agency", "platform"] as const) {
      const row = switchRow(current, "Agenția Exemplu");
      expect(phone).toContain(`label: "${row.label}"`);
    }
    expect(switchRow("agency", "Agenția Exemplu")).toEqual({ label: "Treci la administrare", said: "Treci la administrare, Platforma Habitoo" });
    expect(switchRow("platform", "Agenția Exemplu")).toEqual({ label: "Treci la agenția mea", said: "Treci la agenția mea, Agenția Exemplu" });
    expect(switchRow("platform", "  ")).toEqual({ label: "Treci la agenția mea", said: "Treci la agenția mea" });
    expect(WORKSPACE_NAME).toEqual({ agency: "Agenția mea", platform: "Administrare platformă" });
    expect(otherWorkspace("agency")).toBe("platform");
    expect(otherWorkspace("platform")).toBe("agency");
  });

  it("lipsa răspunsului sau o valoare necunoscută înseamnă: fără buton, spațiul agenției", () => {
    for (const raw of [null, undefined, "", "platform", 7, [], {}, { dual: "true", workspace: "PLATFORM" }, { workspace: "admin" }]) {
      expect(readWorkspaceState(raw), JSON.stringify(raw)).toEqual(raw && typeof raw === "object" && !Array.isArray(raw) ? { dual: false, workspace: "agency" } : NO_WORKSPACE);
    }
    expect(readWorkspaceState({ dual: true })).toEqual({ dual: true, workspace: "agency" });
    expect(readWorkspaceState({ dual: true, workspace: "platform" })).toEqual({ dual: true, workspace: "platform" });
    expect(readWorkspaceState({ dual: false, workspace: "platform" })).toEqual({ dual: false, workspace: "platform" });
  });

  it("fiecare adresă ține de un singur spațiu", () => {
    expect(pathWorkspace("/superadmin")).toBe("platform");
    expect(pathWorkspace("/superadmin/agencies")).toBe("platform");
    expect(pathWorkspace("/app/acp/date-piata")).toBe("platform");
    expect(pathWorkspace("/app/acp/date-piata/123")).toBe("platform");
    expect(pathWorkspace("/app")).toBe("agency");
    expect(pathWorkspace("/app/properties")).toBe("agency");
    expect(pathWorkspace("/app/acp")).toBe("agency");
    expect(pathWorkspace("/superadministrare")).toBeNull();
    expect(pathWorkspace("/abonament")).toBeNull();
    expect(pathWorkspace("/login")).toBeNull();
    expect(WORKSPACE_HOME).toEqual({ agency: "/app", platform: "/superadmin" });
  });

  it("o adresă din celălalt spațiu propune comutarea numai contului cu ambele roluri", () => {
    const inAgency = { dual: true, workspace: "agency" as const }, inPlatform = { dual: true, workspace: "platform" as const };
    expect(workspaceOffer(inAgency, "/superadmin/users")).toBe("platform");
    expect(workspaceOffer(inAgency, "/app/acp/date-piata")).toBe("platform");
    expect(workspaceOffer(inAgency, "/app/leads")).toBeNull();
    expect(workspaceOffer(inPlatform, "/app/leads")).toBe("agency");
    expect(workspaceOffer(inPlatform, "/superadmin")).toBeNull();
    expect(workspaceOffer(inPlatform, "/app/acp/date-piata")).toBeNull();
    expect(workspaceOffer(inPlatform, "/abonament")).toBeNull();
    // Conturile cu un singur rol se poartă ca până acum: nicio propunere.
    for (const state of [NO_WORKSPACE, { dual: false, workspace: "platform" as const }, null, undefined]) {
      expect(workspaceOffer(state, "/superadmin")).toBeNull();
      expect(workspaceOffer(state, "/app")).toBeNull();
    }
    expect(OFFER_TEXT.platform.title).toBe("Pagina ține de administrarea platformei");
    expect(OFFER_TEXT.agency.title).toBe("Pagina ține de agenția ta");
  });
});

describe("DU1 comutarea golește datele ținute în memorie", () => {
  const filled = () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["current-user"], { userId: USER });
    queryClient.setQueryData(["properties", "list"], [{ id: "a1", title: "Apartament exemplu A1" }]);
    queryClient.setQueryData(["superadmin", "agencies"], [{ id: "b", name: "Agenția Exemplu B" }]);
    return queryClient;
  };

  const left = (queryClient: QueryClient) => queryClient.getQueryCache().getAll().map((query) => [query.queryKey, query.state.data]);

  it("după confirmarea bazei de date nu mai rămâne nimic citit în celălalt spațiu și se deschide pagina de start", async () => {
    for (const target of ["platform", "agency"] as const) {
      const queryClient = filled(), forget = vi.fn(), open = vi.fn(), order: string[] = [];
      const remove = queryClient.removeQueries.bind(queryClient);
      queryClient.removeQueries = (...args: Parameters<typeof remove>) => { order.push("remove"); remove(...args); };
      await switchWorkspace(target, {
        queryClient,
        setSpace: async (space) => { order.push(`set:${space}`); return { data: { dual: true, workspace: space }, error: null }; },
        forget: () => { order.push("forget"); forget(); },
        open: (to) => { order.push(`open:${to}`); open(to); },
      });
      // Rămâne numai contul conectat, golit, ca să fie citit din nou cu rolurile spațiului nou.
      expect(left(queryClient)).toEqual([[["current-user"], undefined]]);
      expect(forget).toHaveBeenCalledTimes(1);
      expect(open).toHaveBeenCalledWith(WORKSPACE_HOME[target]);
      expect(order).toEqual([`set:${target}`, "remove", "forget", `open:${WORKSPACE_HOME[target]}`]);
    }
  });

  it("pe o pagină din celălalt spațiu comutarea se face pe loc, tot cu golirea datelor", async () => {
    const queryClient = filled();
    await switchWorkspace("platform", { queryClient, setSpace: async () => ({ data: { dual: true, workspace: "platform" }, error: null }), forget: () => undefined });
    expect(left(queryClient)).toEqual([[["current-user"], undefined]]);
  });

  it("cheia contului conectat este cea folosită de restul site-ului", () => {
    expect(readFileSync("src/hooks/use-session.ts", "utf8")).toContain('export const currentUserQueryKey = ["current-user"] as const;');
  });

  it.each([
    ["baza de date a dat eroare", { data: null, error: { message: "x" } }],
    ["contul nu are ambele roluri", { data: { dual: false, workspace: "agency" }, error: null }],
    ["sesiunea a rămas în spațiul vechi", { data: { dual: true, workspace: "agency" }, error: null }],
    ["răspuns de neînțeles", { data: "platform", error: null }],
  ])("dacă %s, nimic nu se golește, nimic nu se deschide și utilizatorul află", async (_name, answer) => {
    const queryClient = filled(), forget = vi.fn(), open = vi.fn();
    await expect(switchWorkspace("platform", { queryClient, setSpace: async () => answer, forget, open })).rejects.toThrow(SWITCH_FAILED);
    expect(queryClient.getQueryCache().getAll()).toHaveLength(3);
    expect(forget).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it("butoanele de pe site trec prin aceeași comutare, iar spațiul se cere bazei de date", () => {
    const source = readFileSync("src/components/app/WorkspaceSwitch.tsx", "utf8");
    expect(source).toContain('supabase.rpc("workspace_set", { _workspace: space })');
    expect(source).toContain("await switchWorkspace(target, {");
    expect(source).not.toMatch(/localStorage|sessionStorage/);
    for (const file of ["src/components/app/Topbar.tsx", "src/components/app/AppShell.tsx"]) expect(readFileSync(file, "utf8")).toContain("<WorkspaceSwitch user={user}");
    const menu = readFileSync("src/components/app/AccountMenu.tsx", "utf8");
    expect(menu).toContain("<WorkspaceMenuItem user={user} />");
    expect(menu).toContain("{dual ? (");
    expect(source).toContain("onSelect={() => void go(otherWorkspace(current))}");
  });
});

describe("DU1 rolurile citite de server cu cheia de serviciu", () => {
  it("rolul de platformă rămâne în listă numai când este activ în sesiunea cererii", () => {
    expect(rolesInSpace(["superadmin", "agency_admin"], false)).toEqual(["agency_admin"]);
    expect(rolesInSpace(["superadmin", "agency_admin"], true)).toEqual(["superadmin", "agency_admin"]);
    expect(rolesInSpace(["agent"], false)).toEqual(["agent"]);
  });

  it("sesiunea se citește din tokenul cererii; orice altceva înseamnă „fără sesiune”", () => {
    expect(sessionIdFromBearer(bearer({ sub: USER, session_id: SESSION }))).toBe(SESSION);
    for (const header of [null, undefined, "", "Bearer", "Bearer abc", "Basic x.y.z", bearer({ sub: USER }), bearer({ session_id: "nu-e-uuid" }), bearer({ session_id: 7 }), "Bearer x.%%%.y", "Bearer hbx_tokenul-extensiei"]) {
      expect(sessionIdFromBearer(header), String(header)).toBeNull();
    }
  });

  it("un cont fără rolul de platformă nu cere nimic bazei de date", async () => {
    const { activeRoles } = await import("@/lib/workspace.server");
    expect(await activeRoles(USER, ["agency_admin"])).toEqual(["agency_admin"]);
    expect(await activeRoles(USER, ["agent"])).toEqual(["agent"]);
    expect(admin.rpc).not.toHaveBeenCalled();
  });

  it("rolul de platformă se păstrează numai dacă baza de date îl confirmă pentru sesiunea cererii", async () => {
    const { activeRoles } = await import("@/lib/workspace.server");
    request.current = new Request("https://crm.example.com/_serverFn/x", { headers: { authorization: bearer({ sub: USER, session_id: SESSION }) } });
    admin.rpc.mockResolvedValueOnce({ data: true, error: null });
    expect(await activeRoles(USER, ["superadmin", "agency_admin"])).toEqual(["superadmin", "agency_admin"]);
    expect(admin.rpc).toHaveBeenLastCalledWith("platform_role_active", { _user: USER, _session: SESSION });
    admin.rpc.mockResolvedValueOnce({ data: false, error: null });
    expect(await activeRoles(USER, ["superadmin", "agency_admin"])).toEqual(["agency_admin"]);
    // Eroare la citire: varianta sigură.
    admin.rpc.mockResolvedValueOnce({ data: null, error: { message: "x" } });
    expect(await activeRoles(USER, ["superadmin", "agency_admin"])).toEqual(["agency_admin"]);
  });

  it("în afara unei cereri sau fără tokenul unui cont (lucrători, extensie) nu se trimite nicio sesiune", async () => {
    const { activeRoles } = await import("@/lib/workspace.server");
    admin.rpc.mockResolvedValue({ data: false, error: null });
    expect(await activeRoles(USER, ["superadmin", "agency_admin"])).toEqual(["agency_admin"]);
    expect(admin.rpc).toHaveBeenLastCalledWith("platform_role_active", { _user: USER });
    request.current = new Request("https://crm.example.com/api/public/extension/x", { headers: { authorization: "Bearer hbx_tokenul-extensiei" } });
    expect(await activeRoles(USER, ["superadmin"])).toEqual([]);
    expect(admin.rpc).toHaveBeenLastCalledWith("platform_role_active", { _user: USER });
  });

  it("spațiul platformei ajunge la funcțiile cu actor numai când serverul l-a verificat", async () => {
    const { inPlatformSpace } = await import("@/lib/workspace.server");
    const call = { headers: {} as Record<string, string>, setHeader(name: string, value: string) { this.headers[name] = value; return this; } };
    expect(inPlatformSpace(call, false).headers).toEqual({});
    expect(inPlatformSpace(call, true).headers).toEqual({ [SPACE_HEADER]: "platform" });
  });

  it("locurile care citeau rolul cu cheia de serviciu trec prin rolurile sesiunii", () => {
    for (const file of [
      "src/lib/ai/ai.functions.ts", "src/lib/ai/assistant/cores.server.ts", "src/lib/ai/agents/crm/crm.functions.ts", "src/lib/ai/agents/marketing/marketing.functions.ts",
      "src/lib/ai/agents/manager/manager.functions.ts", "src/lib/prospecting/prospecting.functions.ts", "src/lib/property-archive.server.ts", "src/lib/extension/store.server.ts",
      "src/lib/user-profile.functions.ts", "src/lib/org-access.server.ts",
    ]) expect(readFileSync(file, "utf8"), file).toMatch(/activeRoles\(/);
    const storia = readFileSync("src/lib/portals/storia/promotions.server.ts", "utf8");
    for (const fn of ["storia_promo_start", "storia_promo_stop", "storia_promo_reset_usage", "storia_promo_preview"]) expect(storia, fn).toContain(`spaced(db.rpc("${fn}"`);
  });
});

describe("DU1 aplicația de telefon: profilul și operația de comutare", () => {
  it("profilul spune spațiul sesiunii, iar rolul de platformă vine tot din sesiune", () => {
    const me = readFileSync("src/routes/api/public/mobile/me.ts", "utf8");
    expect(me).toContain('supabase.rpc("is_superadmin")');
    expect(me).toContain('supabase.rpc("workspace_state")');
    expect(me).toContain("canSwitchWorkspace: space.dual, workspace: space.workspace");
  });

  it("operația cere spațiul bazei de date cu sesiunea celui care cheamă și refuză contul fără rol", async () => {
    const route = readFileSync("src/routes/api/public/mobile/workspace.ts", "utf8");
    expect(route).toContain('supabase.rpc("workspace_set", { _workspace: input.workspace })');
    expect(route).toContain('if (input.workspace === "platform" && state.workspace !== "platform") throw apiError(403, WORKSPACE_REFUSED);');
    expect(route).not.toMatch(/supabaseAdmin|user_roles/);
  });
});

describe("DU1 contractul operațiilor pentru telefon: numai adăugiri", () => {
  const read = (ref: string) => JSON.parse(execSync(`git show ${ref}:expo/lib/api-contract.json`, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })) as { apiVersion: unknown; operations: ContractOp[] };
  const now = JSON.parse(readFileSync("expo/lib/api-contract.json", "utf8")) as { apiVersion: unknown; operations: ContractOp[] };
  // Versiunea publicată (`6e1a6d19`) și cea salvată după SA4 (`0a21ce54`).
  const published = read("6e1a6d19"), before = read("0a21ce54");
  const shape = (op: ContractOp) => JSON.stringify([op.method, op.path, op.input, op.output, op.public]);

  it("nimic din ce folosesc versiunile instalate nu lipsește și nu s-a schimbat", () => {
    expect(contractBreaks(published, now)).toEqual([]);
    expect(contractBreaks(before, now)).toEqual([]);
    expect(now.apiVersion).toEqual(published.apiVersion);
  });

  it("singura operație nouă este comutarea, cu autentificare; profilul a primit numai două câmpuri opționale", () => {
    const old = new Map(before.operations.map((op) => [op.name, op]));
    expect(now.operations.filter((op) => !old.has(op.name)).map((op) => [op.name, op.public, op.path])).toEqual([["setMobileWorkspace", false, "/api/public/mobile/workspace"]]);
    expect(now.operations.filter((op) => old.has(op.name) && shape(old.get(op.name)!) !== shape(op)).map((op) => op.name)).toEqual(["getMobileProfile"]);
    const props = (op: ContractOp | undefined) => (op?.output as { properties?: Record<string, unknown>; required?: string[] } | undefined) ?? {};
    const was = props(old.get("getMobileProfile")), is = props(now.operations.find((op) => op.name === "getMobileProfile"));
    expect(Object.keys(is.properties ?? {}).filter((key) => !(key in (was.properties ?? {}))).sort()).toEqual(["canSwitchWorkspace", "workspace"]);
    expect(is.required).toEqual(was.required);
  });
});
