// @vitest-environment jsdom
// DU1 — butonul de comutare pe web: vizibil numai contului cu ambele roluri, cu spațiul curent scris și cu textele
// din aplicația de telefon; o adresă din celălalt spațiu propune comutarea. Conturi inventate, fără apeluri reale.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ navigate: vi.fn() }));
const db = vi.hoisted(() => ({ rpc: vi.fn() }));
const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => nav.navigate }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: db }));
vi.mock("sonner", () => ({ toast }));

import type { CurrentUser } from "@/hooks/use-session";
import { canSwitchWorkspace, WorkspaceOffer, WorkspaceSwitch } from "./WorkspaceSwitch";

const person = (over: Record<string, unknown>) =>
  ({ userId: "u-1", email: "dana@example.com", roles: ["agency_admin"], role: "agency_admin", isSuperadmin: false, isAdmin: true, impersonation: null,
    organization: { id: "org-a", name: "Agenția Exemplu" }, profile: { id: "u-1", full_name: "Dana Exemplu" }, workspace: { dual: false, workspace: "agency" }, ...over }) as unknown as CurrentUser;
const dualInAgency = person({ workspace: { dual: true, workspace: "agency" } });
const dualInPlatform = person({ roles: ["superadmin", "agency_admin"], role: "superadmin", isSuperadmin: true, workspace: { dual: true, workspace: "platform" } });

let root: Root, host: HTMLDivElement, queryClient: QueryClient;
const show = async (node: React.ReactNode) => {
  await act(async () => root.render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>));
};
const press = async (button: Element | null) => {
  await act(async () => { (button as HTMLButtonElement).click(); });
};

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  queryClient = new QueryClient();
  queryClient.setQueryData(["properties", "list"], [{ id: "a1" }]);
  nav.navigate.mockReset();
  db.rpc.mockReset();
  toast.error.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("DU1 cine vede butonul", () => {
  it.each([
    ["administratorul de agenție", person({})],
    ["agentul", person({ roles: ["agent"], role: "agent", isAdmin: false })],
    ["superadminul fără agenție", person({ roles: ["superadmin"], role: "superadmin", isSuperadmin: true, organization: null, workspace: { dual: false, workspace: "platform" } })],
    ["un cont fără răspuns despre spațiu", person({ workspace: undefined })],
    ["contul dual cât lucrează în contul altcuiva", person({ workspace: { dual: true, workspace: "platform" }, impersonation: { id: "i-1" } })],
  ])("%s nu vede nimic nou", async (_name, user) => {
    expect(canSwitchWorkspace(user)).toBe(false);
    await show(<><WorkspaceSwitch user={user} /><WorkspaceSwitch user={user} bar /></>);
    expect(host.innerHTML).toBe("");
    expect(db.rpc).not.toHaveBeenCalled();
  });
});

describe("DU1 butonul din antet", () => {
  it("în agenție: spune „Agenția mea” și trece la administrare, cu datele golite și pagina de start a platformei", async () => {
    db.rpc.mockResolvedValue({ data: { dual: true, workspace: "platform" }, error: null });
    await show(<WorkspaceSwitch user={dualInAgency} />);
    const box = host.querySelector('[data-testid="workspace-switch"]')!;
    expect(box.getAttribute("data-workspace")).toBe("agency");
    expect(box.querySelector("p")?.textContent).toBe("Spațiul de lucru: Agenția mea");
    const button = box.querySelector("button")!;
    expect(button.textContent?.trim()).toBe("Treci la administrare");
    expect(button.getAttribute("aria-label")).toBe("Treci la administrare, Platforma Habitoo");
    await press(button);
    expect(db.rpc).toHaveBeenCalledWith("workspace_set", { _workspace: "platform" });
    expect(queryClient.getQueryCache().getAll().filter((query) => query.state.data !== undefined)).toEqual([]);
    expect(nav.navigate).toHaveBeenCalledWith({ to: "/superadmin" });
  });

  it("în administrare: spune „Administrare platformă” și trece la agenție, la pagina ei de start", async () => {
    db.rpc.mockResolvedValue({ data: { dual: true, workspace: "agency" }, error: null });
    await show(<WorkspaceSwitch user={dualInPlatform} bar />);
    const box = host.querySelector('[data-testid="workspace-bar"]')!;
    expect(box.getAttribute("data-workspace")).toBe("platform");
    expect(box.querySelector("p")?.textContent).toBe("Spațiul de lucru: Administrare platformă");
    const button = box.querySelector("button")!;
    expect(button.textContent?.trim()).toBe("Treci la agenția mea");
    expect(button.getAttribute("aria-label")).toBe("Treci la agenția mea, Agenția Exemplu");
    await press(button);
    expect(db.rpc).toHaveBeenCalledWith("workspace_set", { _workspace: "agency" });
    expect(queryClient.getQueryCache().getAll().filter((query) => query.state.data !== undefined)).toEqual([]);
    expect(nav.navigate).toHaveBeenCalledWith({ to: "/app" });
  });

  it("dacă baza de date nu schimbă spațiul, datele rămân, nu se deschide nimic și apare mesajul", async () => {
    db.rpc.mockResolvedValue({ data: { dual: true, workspace: "agency" }, error: null });
    await show(<WorkspaceSwitch user={dualInAgency} />);
    await press(host.querySelector("button"));
    expect(queryClient.getQueryCache().getAll()).toHaveLength(1);
    expect(nav.navigate).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Nu am putut schimba spațiul. Încearcă din nou.");
  });
});

describe("DU1 o adresă din celălalt spațiu", () => {
  it("propune comutarea pe loc, fără eroare și fără trimitere în altă parte", async () => {
    db.rpc.mockResolvedValue({ data: { dual: true, workspace: "platform" }, error: null });
    await show(<WorkspaceOffer user={dualInAgency} target="platform" />);
    const offer = host.querySelector('[data-testid="workspace-offer"]')!;
    expect(offer.querySelector("h1")?.textContent).toBe("Pagina ține de administrarea platformei");
    expect(offer.textContent).toContain("Acum lucrezi în agenția ta. Treci la administrare ca să o deschizi.");
    const button = offer.querySelector("button")!;
    expect(button.textContent?.trim()).toBe("Treci la administrare");
    await press(button);
    expect(db.rpc).toHaveBeenCalledWith("workspace_set", { _workspace: "platform" });
    expect(queryClient.getQueryCache().getAll().filter((query) => query.state.data !== undefined)).toEqual([]);
    expect(nav.navigate).not.toHaveBeenCalled();
  });

  it("din administrare spre o pagină a agenției", async () => {
    await show(<WorkspaceOffer user={dualInPlatform} target="agency" />);
    const offer = host.querySelector('[data-testid="workspace-offer"]')!;
    expect(offer.querySelector("h1")?.textContent).toBe("Pagina ține de agenția ta");
    expect(offer.querySelector("button")?.textContent?.trim()).toBe("Treci la agenția mea");
  });
});
