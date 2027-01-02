/**
 * DU1 — cele două spații ale contului care este și administrator de agenție, și administrator de platformă.
 * Reguli pure, fără acces la date: spațiul sesiunii vine numai de la baza de date (`workspace_state`, `workspace_set`),
 * iar drepturile se hotărăsc acolo (`is_superadmin`). Aici sunt textele, paginile fiecărui spațiu și citirea sigură a răspunsului.
 */

export type Workspace = "agency" | "platform";

export type WorkspaceState = {
  /** Contul are ambele roluri, deci vede butonul de comutare. */
  dual: boolean;
  /** Spațiul sesiunii de acum. */
  workspace: Workspace;
};

/** Varianta sigură: fără răspuns, cu eroare sau cu o valoare necunoscută, nu există buton și spațiul este al agenției. */
export const NO_WORKSPACE: WorkspaceState = { dual: false, workspace: "agency" };

export function readWorkspaceState(raw: unknown): WorkspaceState {
  if (!raw || typeof raw !== "object") return NO_WORKSPACE;
  const value = raw as { dual?: unknown; workspace?: unknown };
  return { dual: value.dual === true, workspace: value.workspace === "platform" ? "platform" : "agency" };
}

/** Numele spațiilor, la fel peste tot unde se spune în ce spațiu ești. */
export const WORKSPACE_NAME: Record<Workspace, string> = { agency: "Agenția mea", platform: "Administrare platformă" };

/** Textele butonului, aceleași ca în aplicația de telefon (`expo/lib/workspace.ts`). */
export function switchRow(current: Workspace, agencyName: string | null | undefined): { label: string; said: string } {
  const name = (agencyName ?? "").trim();
  return current === "platform"
    ? { label: "Treci la agenția mea", said: name ? `Treci la agenția mea, ${name}` : "Treci la agenția mea" }
    : { label: "Treci la administrare", said: "Treci la administrare, Platforma Habitoo" };
}

export const otherWorkspace = (current: Workspace): Workspace => (current === "platform" ? "agency" : "platform");

/** Pagina de start a fiecărui spațiu. */
export const WORKSPACE_HOME = { agency: "/app", platform: "/superadmin" } as const satisfies Record<Workspace, string>;

/** „Date piață” este unealtă de platformă, deși stă sub adresa aplicației. */
const PLATFORM_UNDER_APP = "/app/acp/date-piata";

const under = (pathname: string, root: string) => pathname === root || pathname.startsWith(`${root}/`);

/** Spațiul de care ține o adresă; `null` pentru adresele care nu țin de niciunul (autentificare, abonament, pagini publice). */
export function pathWorkspace(pathname: string): Workspace | null {
  if (under(pathname, "/superadmin") || under(pathname, PLATFORM_UNDER_APP)) return "platform";
  if (under(pathname, "/app")) return "agency";
  return null;
}

/**
 * Contul dual a deschis o adresă din celălalt spațiu: i se propune comutarea, nu primește eroare și nu este trimis
 * în altă parte. Pentru orice alt cont răspunsul este `null` și pagina se poartă ca până acum.
 */
export function workspaceOffer(state: WorkspaceState | null | undefined, pathname: string): Workspace | null {
  if (!state?.dual) return null;
  const needed = pathWorkspace(pathname);
  return needed && needed !== state.workspace ? needed : null;
}

export const OFFER_TEXT: Record<Workspace, { title: string; body: string }> = {
  platform: { title: "Pagina ține de administrarea platformei", body: "Acum lucrezi în agenția ta. Treci la administrare ca să o deschizi." },
  agency: { title: "Pagina ține de agenția ta", body: "Acum lucrezi în administrarea platformei. Treci la agenția ta ca să o deschizi." },
};

export const SWITCH_FAILED = "Nu am putut schimba spațiul. Încearcă din nou.";

/** Antetul prin care serverul, cu cheia de serviciu, spune bazei de date că acțiunea se face în spațiul platformei. */
export const SPACE_HEADER = "x-habitoo-space";

/** Rolurile care contează în cererea de acum: fără rolul de platformă când el nu este activ în sesiune. */
export function rolesInSpace<T extends string>(roles: readonly T[], platformActive: boolean): T[] {
  return platformActive ? [...roles] : roles.filter((role) => role !== "superadmin");
}

/** Sesiunea din tokenul cererii (citită fără verificare: verificarea tokenului o face middleware-ul, iar baza de date leagă sesiunea de cont). */
export function sessionIdFromBearer(header: string | null | undefined): string | null {
  const token = /^Bearer\s+(\S+)$/i.exec(header ?? "")?.[1];
  const payload = token?.split(".")[1];
  if (!payload) return null;
  try {
    const text = atob(payload.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(payload.length / 4) * 4, "="));
    const id = (JSON.parse(text) as { session_id?: unknown }).session_id;
    return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
  } catch {
    return null;
  }
}
