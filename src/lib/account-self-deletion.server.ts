/**
 * IP2 — ștergerea contului cerută din aplicația de telefon. Regulile stau peste porturi mici (bază de date,
 * autentificare, e-mail), ca testele să ruleze fără rețea. Nimic de aici nu șterge date: cererea închide accesul,
 * iar la termen pornește jobul existent de ștergere (`startAccountDeletion`), cu datele predate administratorului.
 */
import {
  agencyNameMatches,
  SELF_DELETION_DEADLINE_DAYS,
  SELF_DELETION_EXECUTE_DAYS,
  SELF_DELETION_TEXT,
  selfDeletionConfirmEmail,
  selfDeletionDone,
  selfDeletionFinalEmail,
  selfDeletionView,
  type SelfDeletionKind,
  type SelfDeletionMail,
  type SelfDeletionState,
  type SelfDeletionView,
} from "@/lib/account-self-deletion";

export type SelfDeletionAccount = {
  email: string | null;
  fullName: string | null;
  agencyName: string | null;
  /** Felul stabilit de baza de date: `agent`, `sole_admin`, `platform_admin` sau `missing`. */
  kind: string;
  hasAgency: boolean;
  /** Administratorul activ care ar prelua datele unui agent. */
  heirId: string | null;
};

export type SelfDeletionRequest = {
  id: string;
  user_id: string;
  organization_id: string | null;
  kind: SelfDeletionKind;
  status: string;
  full_name: string | null;
  email: string | null;
  agency_name: string | null;
  deadline_at: string;
  job_id: string | null;
};

export type SelfDeletionPorts = {
  account(userId: string): Promise<SelfDeletionAccount | null>;
  /** O încercare de parolă: `false` când limita a fost atinsă. */
  passwordTry(userId: string): Promise<boolean>;
  /** Verifică parola fără să schimbe sesiunea celui care cere. */
  verifyPassword(email: string, password: string): Promise<boolean>;
  open(input: { id: string; userId: string; kind: SelfDeletionKind; executeDays: number; deadlineDays: number }): Promise<SelfDeletionRequest>;
  /** Închide toate sesiunile contului și oprește intrarea, pe toate dispozitivele. */
  closeAccess(userId: string, accessToken: string | null): Promise<void>;
  sendEmail(to: string, mail: SelfDeletionMail, key: string): Promise<boolean>;
  mark(id: string, patch: Record<string, unknown>): Promise<void>;
  now(): Date;
};

export function selfDeletionState(account: SelfDeletionAccount | null): SelfDeletionState {
  if (!account || account.kind === "missing") return "unavailable";
  if (account.kind === "platform_admin") return "platform_admin";
  if (account.kind === "sole_admin") return "sole_admin";
  if (account.kind !== "agent") return "unavailable";
  return account.hasAgency && !account.heirId ? "no_admin" : "agent";
}

/** Ce arată ecranul „Șterge contul” pentru cel conectat. Doar citire. */
export async function selfDeletionInfo(ports: SelfDeletionPorts, userId: string): Promise<SelfDeletionView> {
  const account = await ports.account(userId);
  return selfDeletionView({ state: selfDeletionState(account), agencyName: account?.agencyName ?? null, now: ports.now() });
}

export type SelfDeletionAnswer = { done: true; title: string; message: string } | { done: false; message: string };

const DB_REFUSALS: Record<string, string> = {
  platform_admin: SELF_DELETION_TEXT.platformAdmin,
  no_admin: SELF_DELETION_TEXT.noAdmin,
  changed: SELF_DELETION_TEXT.changed,
  missing: SELF_DELETION_TEXT.unavailable,
};

/**
 * Cererea: numai pentru contul celui conectat (`userId` vine din sesiune, niciodată din cerere), cu parola verificată
 * din nou și, la singurul administrator, cu numele agenției scris. După deschidere accesul se închide pe loc.
 */
export async function requestSelfDeletion(
  ports: SelfDeletionPorts,
  userId: string,
  input: { requestId: string; password: string; agencyName?: string | null | undefined; accessToken?: string | null },
): Promise<SelfDeletionAnswer> {
  const account = await ports.account(userId);
  const state = selfDeletionState(account);
  if (state !== "agent" && state !== "sole_admin") return { done: false, message: selfDeletionView({ state, agencyName: null, now: ports.now() }).refusal ?? SELF_DELETION_TEXT.unavailable };
  if (state === "sole_admin" && !agencyNameMatches(input.agencyName, account!.agencyName)) return { done: false, message: SELF_DELETION_TEXT.agencyMismatch };
  if (!account!.email) return { done: false, message: SELF_DELETION_TEXT.noPassword };
  if (!(await ports.passwordTry(userId))) return { done: false, message: SELF_DELETION_TEXT.tooManyTries };
  if (!(await ports.verifyPassword(account!.email, input.password))) return { done: false, message: SELF_DELETION_TEXT.wrongPassword };

  let request: SelfDeletionRequest;
  try {
    request = await ports.open({ id: input.requestId, userId, kind: state, executeDays: SELF_DELETION_EXECUTE_DAYS, deadlineDays: SELF_DELETION_DEADLINE_DAYS });
  } catch (problem) {
    const code = /SELF_DELETE:([a-z_]+)/.exec(problem instanceof Error ? problem.message : "")?.[1];
    return { done: false, message: (code && DB_REFUSALS[code]) || SELF_DELETION_TEXT.failed };
  }
  // Cererea este scrisă: de aici nimic nu o mai întoarce, iar un pas eșuat mai jos nu o anulează.
  await ports.closeAccess(userId, input.accessToken ?? null).catch((problem) => ports.mark(request.id, { last_error: `Sesiunile nu au putut fi închise: ${problem instanceof Error ? problem.message : "eroare"}` }).catch(() => undefined));
  if (request.email) {
    const sent = await ports
      .sendEmail(request.email, selfDeletionConfirmEmail({ name: request.full_name, kind: request.kind, agencyName: request.agency_name, deadlineAt: request.deadline_at }), `account-self-deletion:${request.id}:confirm`)
      .catch(() => false);
    if (sent) await ports.mark(request.id, { confirm_email_at: ports.now().toISOString() }).catch(() => undefined);
  }
  return { done: true, ...selfDeletionDone(request.kind, request.deadline_at) };
}

// ---------------------------------------------------------------- execuția la termen

export type SelfDeletionTickPorts = {
  /** Cererile de agent în așteptare, ajunse la termen. */
  due(now: Date): Promise<SelfDeletionRequest[]>;
  /** Cererile în lucru și cele de administrator încă deschise, de închis când contul nu mai există. */
  open(): Promise<SelfDeletionRequest[]>;
  heir(userId: string): Promise<string | null>;
  /** Ia cererea în lucru; `null` când a fost anulată sau nu mai este la termen. */
  claim(id: string, heirId: string): Promise<SelfDeletionRequest | null>;
  /** Pornește jobul existent de ștergere, cu datele predate administratorului. */
  startJob(userId: string, heirId: string): Promise<string>;
  jobStatus(jobId: string): Promise<string | null>;
  profileExists(userId: string): Promise<boolean>;
  sendEmail(to: string, mail: SelfDeletionMail, key: string): Promise<boolean>;
  mark(id: string, patch: Record<string, unknown>): Promise<void>;
  now(): Date;
};

export const SELF_DELETION_NO_HEIR = "Agenția nu mai are un administrator activ care să preia datele. Șterge contul din lista de utilizatori.";

/** Un pas al programării: închide cererile al căror cont a fost șters, apoi pornește ștergerea celor ajunse la termen. */
export async function runSelfDeletionTick(ports: SelfDeletionTickPorts): Promise<{ started: number; finished: number; failed: number }> {
  const out = { started: 0, finished: 0, failed: 0 };
  const stamp = () => ports.now().toISOString();

  for (const request of await ports.open()) {
    try {
      if (request.status === "executing" && request.job_id) {
        const status = await ports.jobStatus(request.job_id);
        if (status === "failed" || status === "cancelled") {
          await ports.mark(request.id, { status: "failed", last_error: "Jobul de ștergere s-a oprit cu erori. Vezi raportul lui în SuperAdmin.", updated_at: stamp() });
          out.failed += 1;
          continue;
        }
        if (status !== "done") continue;
      }
      // Contul nu mai există: ștergerea automată s-a încheiat, sau echipa Habitoo a șters contul ori agenția.
      if (await ports.profileExists(request.user_id)) continue;
      let sent = false;
      if (request.email) {
        sent = await ports.sendEmail(request.email, selfDeletionFinalEmail({ name: request.full_name, kind: request.kind, agencyName: request.agency_name }), `account-self-deletion:${request.id}:final`).catch(() => false);
      }
      // După e-mailul de final, cererea nu mai păstrează numele și adresa omului.
      await ports.mark(request.id, { status: "done", finished_at: stamp(), final_email_at: sent ? stamp() : null, email: null, full_name: null, updated_at: stamp() });
      out.finished += 1;
    } catch (problem) {
      console.error("[account-self-deletion] finalize", request.id, problem instanceof Error ? problem.message : "");
    }
  }

  for (const request of await ports.due(ports.now())) {
    try {
      const heirId = await ports.heir(request.user_id);
      if (!heirId) {
        await ports.mark(request.id, { status: "failed", last_error: SELF_DELETION_NO_HEIR, updated_at: stamp() });
        out.failed += 1;
        continue;
      }
      const claimed = await ports.claim(request.id, heirId);
      if (!claimed) continue;
      try {
        const jobId = await ports.startJob(request.user_id, heirId);
        await ports.mark(request.id, { job_id: jobId, updated_at: stamp() });
        out.started += 1;
      } catch (problem) {
        await ports.mark(request.id, { status: "failed", last_error: problem instanceof Error ? problem.message.slice(0, 300) : "Ștergerea nu a putut porni.", updated_at: stamp() });
        out.failed += 1;
      }
    } catch (problem) {
      console.error("[account-self-deletion] start", request.id, problem instanceof Error ? problem.message : "");
    }
  }
  return out;
}

// ---------------------------------------------------------------- adaptoare reale

/* eslint-disable @typescript-eslint/no-explicit-any */
type Admin = any;

const REQUEST_COLUMNS = "id,user_id,organization_id,kind,status,full_name,email,agency_name,deadline_at,job_id";

async function sendMail(to: string, mail: SelfDeletionMail, key: string): Promise<boolean> {
  const { sendServiceEmail } = await import("@/lib/service-email.server");
  const result = await sendServiceEmail({ to, subject: mail.subject, text: mail.text, key, label: "account-deletion" });
  return result.ok;
}

export function realSelfDeletionPorts(admin: Admin): SelfDeletionPorts {
  const must = (r: { data: any; error: { message: string } | null }): any => {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  };
  return {
    account: async (userId) => {
      const profile = must(await admin.from("profiles").select("id,full_name,email,organization_id").eq("id", userId).maybeSingle());
      if (!profile) return null;
      const [kind, heir, org] = await Promise.all([
        admin.rpc("account_self_deletion_kind", { _user: userId }),
        admin.rpc("account_self_deletion_heir", { _user: userId }),
        profile.organization_id ? admin.from("organizations").select("name").eq("id", profile.organization_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      return {
        email: profile.email ?? null,
        fullName: profile.full_name ?? null,
        agencyName: must(org)?.name ?? null,
        kind: String(must(kind) ?? "missing"),
        hasAgency: Boolean(profile.organization_id),
        heirId: (must(heir) as string | null) ?? null,
      };
    },
    passwordTry: async (userId) => {
      const { SELF_DELETION_PASSWORD_TRIES, SELF_DELETION_PASSWORD_WINDOW_SECONDS } = await import("@/lib/account-self-deletion");
      return must(await admin.rpc("rate_limit_hit", { _bucket: `account_self_deletion_password:${userId}`, _limit: SELF_DELETION_PASSWORD_TRIES, _window_seconds: SELF_DELETION_PASSWORD_WINDOW_SECONDS })) === true;
    },
    verifyPassword: async (email, password) => {
      const url = process.env["SUPABASE_URL"];
      const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
      if (!url || !key) throw new Error("Verificarea parolei nu este configurată.");
      const { createClient } = await import("@supabase/supabase-js");
      // Un client separat, fără sesiune păstrată: sesiunea nouă este închisă odată cu toate celelalte.
      const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      return !error && Boolean(data.session);
    },
    open: async (input) => must(await admin.rpc("account_self_deletion_open", { _id: input.id, _user: input.userId, _kind: input.kind, _execute_days: input.executeDays, _deadline_days: input.deadlineDays })) as SelfDeletionRequest,
    closeAccess: async (userId, accessToken) => {
      // Intrarea și reînnoirea sesiunii sunt oprite, apoi toate sesiunile contului sunt închise, pe orice dispozitiv.
      const banned = await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
      if (banned.error) throw new Error(banned.error.message);
      if (accessToken) {
        const closed = await admin.auth.admin.signOut(accessToken, "global");
        if (closed.error) throw new Error(closed.error.message);
      }
    },
    sendEmail: sendMail,
    mark: async (id, patch) => void must(await admin.from("account_deletion_requests").update(patch).eq("id", id)),
    now: () => new Date(),
  };
}

export function realSelfDeletionTickPorts(admin: Admin): SelfDeletionTickPorts {
  const must = (r: { data: any; error: { message: string } | null }): any => {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  };
  return {
    due: async (now) =>
      must(await admin.from("account_deletion_requests").select(REQUEST_COLUMNS).eq("status", "pending").eq("kind", "agent").eq("source", "phone_app").lte("execute_after", now.toISOString()).order("execute_after").limit(20)) ?? [],
    open: async () => must(await admin.from("account_deletion_requests").select(REQUEST_COLUMNS).in("status", ["pending", "executing"]).order("requested_at").limit(200)) ?? [],
    heir: async (userId) => (must(await admin.rpc("account_self_deletion_heir", { _user: userId })) as string | null) ?? null,
    claim: async (id, heirId) => {
      const row = must(await admin.rpc("account_self_deletion_claim", { _id: id, _heir: heirId })) as SelfDeletionRequest | null;
      return row?.id ? row : null;
    },
    startJob: async (userId, heirId) => {
      const roles = must(await admin.from("user_roles").select("user_id").eq("role", "superadmin").order("user_id").limit(1)) as { user_id: string }[];
      const actorId = roles[0]?.user_id;
      if (!actorId) throw new Error("Platforma nu are un administrator care să răspundă de ștergere.");
      const { startAccountDeletion, supabaseDeletionStore } = await import("@/lib/account-deletion.server");
      // Datele trec la administrator așa cum sunt: locurile lui pe portaluri nu opresc predarea și nimic nu se retrage.
      const { sameOrgSlotConflicts: _skip, ...store } = supabaseDeletionStore(admin);
      const { jobId } = await startAccountDeletion(store, { actorId, kind: "user", targetId: userId, mode: "reassign", reassignToUserId: heirId });
      return jobId;
    },
    jobStatus: async (jobId) => must(await admin.from("account_deletion_jobs").select("status").eq("id", jobId).maybeSingle())?.status ?? null,
    profileExists: async (userId) => Boolean(must(await admin.from("profiles").select("id").eq("id", userId).maybeSingle())),
    sendEmail: sendMail,
    mark: async (id, patch) => void must(await admin.from("account_deletion_requests").update(patch).eq("id", id)),
    now: () => new Date(),
  };
}

/** Anularea din SuperAdmin: cererea se închide, contul redevine activ și poate intra din nou. */
export async function cancelSelfDeletion(admin: Admin, actorId: string, id: string, note: string | null): Promise<void> {
  const { data, error } = await admin.rpc("account_self_deletion_cancel", { _id: id, _actor: actorId, _note: note });
  if (error) throw new Error(error.message);
  const userId = (data as { user_id?: string } | null)?.user_id;
  if (!userId) return;
  const lifted = await admin.auth.admin.updateUserById(userId, { ban_duration: "none" });
  if (lifted.error) throw new Error(`Cererea a fost anulată, dar intrarea în cont nu a putut fi repornită: ${lifted.error.message}`);
}
