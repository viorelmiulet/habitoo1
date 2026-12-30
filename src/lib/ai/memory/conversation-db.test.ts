// HA1 — Habi ține minte conversația. Operațiile reale (nucleele site-ului și ale telefonului, gateway-ul) rulează pe o
// bază de probă (PGlite) cu tabelele reale din migrarea 0040. Modelul AI este înlocuit cu un răspuns fix: niciun apel
// real la AI, ANAF sau portaluri, niciun email. Numai date inventate.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG_A = id(1), ORG_B = id(2), AGENT = id(12), COLLEAGUE = id(13), AGENT_B = id(22), PROPERTY = id(501);

let pg: PGlite;
const server = async <T = Row>(text: string, params: unknown[] = []) => (await pg.query<T>(text, params)).rows;
/** Ca utilizatorul dat, cu rolul `authenticated`: regulile de acces se aplică. */
const asUser = <T = Row>(uid: string, text: string, params: unknown[] = []) =>
  pg.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [uid]);
    await tx.exec("set local role authenticated");
    return (await tx.query<T>(text, params)).rows;
  });

/** Clientul bazei de date, cât folosesc operațiile. Un rând inserat primește valorile implicite ale coloanelor lipsă, ca prin API. */
function client() {
  const run = async <T = Row>(text: string, params: unknown[]) => JSON.parse(JSON.stringify(await server<T>(text, params))) as T[];
  const wrap = async <T>(work: () => Promise<T>) => {
    try { return { data: await work(), error: null }; } catch (e) { return { data: null, error: { message: e instanceof Error ? e.message : String(e) } }; }
  };
  const value = (v: unknown) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v);
  const cast = (v: unknown) => (v !== null && typeof v === "object" ? "::jsonb" : "");
  return {
    rpc: (name: string, args: Row = {}) => wrap(async () => {
      const keys = Object.keys(args);
      return (await run<{ r: unknown }>(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`, keys.map((k) => args[k])))[0]?.r ?? null;
    }),
    from: (table: string) => {
      const conds: [string, unknown][] = [];
      let cols = "*", tail = "", returning: string | null = null;
      let op: { kind: "insert"; rows: Row[] } | { kind: "update"; patch: Row } | { kind: "delete" } | null = null;
      const exec = () => wrap(async () => {
        const params: unknown[] = [];
        const push = (v: unknown) => { params.push(value(v)); return `$${params.length}${cast(v)}`; };
        const back = returning ? ` returning ${returning}` : "";
        if (op?.kind === "insert") {
          const keys = Object.keys(op.rows[0] ?? {});
          return run(`insert into public.${table} (${keys.join(", ")}) values ${op.rows.map((r) => `(${keys.map((k) => push(r[k] ?? null)).join(", ")})`).join(", ")}${back}`, params);
        }
        const set = op?.kind === "update" ? Object.entries(op.patch).map(([k, v]) => `${k} = ${push(v)}`).join(", ") : "";
        const where = conds.length ? ` where ${conds.map(([sql, v]) => sql.replace("?", push(v))).join(" and ")}` : "";
        if (op?.kind === "update") return run(`update public.${table} set ${set}${where}${back}`, params);
        if (op?.kind === "delete") return run(`delete from public.${table}${where}${back}`, params);
        return run(`select ${cols} from public.${table}${where}${tail}`, params);
      });
      const q = {
        select: (c = "*") => { if (op) returning = c; else cols = c; return q; },
        eq: (k: string, v: unknown) => { conds.push([`${k}::text = ?::text`, String(v)]); return q; },
        gte: (k: string, v: unknown) => { conds.push([`${k} >= ?::timestamptz`, String(v)]); return q; },
        order: (k: string, o?: { ascending?: boolean }) => { tail += `${tail.includes("order by") ? "," : " order by"} ${k} ${o?.ascending === false ? "desc" : "asc"}`; return q; },
        limit: (n: number) => { tail += ` limit ${n}`; return q; },
        insert: (rows: Row | Row[]) => { op = { kind: "insert", rows: Array.isArray(rows) ? rows : [rows] }; return q; },
        update: (patch: Row) => { op = { kind: "update", patch }; return q; },
        delete: () => { op = { kind: "delete" }; return q; },
        maybeSingle: async () => { const r = await exec(); return { data: (r.data as Row[] | null)?.[0] ?? null, error: r.error }; },
        single: async () => { const r = await exec(); const row = (r.data as Row[] | null)?.[0] ?? null; return { data: row, error: r.error ?? (row ? null : { message: "fără rând" }) }; },
        then: (resolve: (r: unknown) => unknown, reject?: (e: unknown) => unknown) => exec().then(resolve, reject),
      };
      return q;
    },
  };
}

// ---------------------------------------------------------------- modelul AI, înlocuit
type Call = { messages: { role: string; content: string }[]; conversationId: string };
const ai = vi.hoisted(() => ({
  calls: [] as { messages: { role: string; content: string }[]; conversationId: string }[],
  credits: 0,
  next: null as null | (() => Record<string, unknown>),
  crm: [] as string[],
}));
const answerWith = (answer: string, sources: Row[] = []) => () => ({ answer, toolCalls: [], sources, warnings: [], inputTokens: 100, outputTokens: 20, failure: null });

vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return client(); } }));
vi.mock("@/lib/ai/providers/registry.server", () => ({
  resolveAiProvider: () => ({ id: "furnizor-test", model: "model-test", fallback: null }),
  isAiConfigured: () => true,
}));
vi.mock("@/lib/ai/features/features.server", () => ({
  AI_DISABLED_MESSAGE: "Funcțiile AI sunt oprite.",
  isOrgAiEnabled: async () => true,
  isAiFeatureEnabled: async () => true,
  loadAiFeatures: async () => ({ ai_assistant: true, ai_marketing: true }),
}));
vi.mock("@/lib/ai/credits/credits.server", () => ({
  aiCreditsBlockedMessage: async () => null,
  withAiCredits: async (_actor: unknown, _action: unknown, run: () => Promise<unknown>) => { ai.credits += 1; return run(); },
}));
vi.mock("@/lib/ai/usage/tracking.server", () => ({ writeAiUsage: async () => true }));
vi.mock("@/lib/ai/tracing/trace.server", () => ({ writeTraceEvents: async () => undefined }));
vi.mock("@/lib/ai/agent/coordinator.server", () => ({
  HABITOO_COORDINATOR: "coordonator-test",
  runCoordinator: async (input: { messages: { role: string; content: string }[]; conversationId: string }) => {
    ai.calls.push({ messages: input.messages.map((m) => ({ role: m.role, content: m.content })), conversationId: input.conversationId });
    const next = ai.next ?? (() => { throw new Error("niciun răspuns pregătit"); });
    ai.next = null;
    return next();
  },
}));
vi.mock("@/lib/ai/agents/crm/runtime.server", () => ({
  runCrmTurn: async (_actor: unknown, input: { question: string }) => {
    ai.crm.push(input.question);
    return { status: "ok", answer: "Lead-ul prioritar este Client Inventat.", toolCalls: [], sources: [{ type: "lead", id: "00000000-0000-4000-8000-000000000701", label: "Client Inventat" }], warnings: [], contextUsed: ["lead"], intent: "search", run: null };
  },
}));

import { chatConversationForUser, chatConversationsForUser, chatTurnForUser, deleteChatConversationForUser } from "@/lib/ai/assistant/cores.server";
import { runMobileHabiTurn } from "@/lib/mobile-habi.server";
import { AI_MEMORY_SAVE_WARNING } from "./conversation.server";
import { AI_HISTORY_BUDGET_CHARS } from "./history";

const db = () => client() as never;
const ask = (userId: string, message: string, conversationId: string | null = null) => chatTurnForUser(db(), userId, { message, conversationId });
const messages = (conversationId: string) =>
  server<{ role: string; content: string; sources: unknown }>("select role, content, sources from ai_messages where conversation_id = $1 order by created_at, id", [conversationId]);
const lastCall = (): Call => ai.calls.at(-1) as Call;
const failSaves = (on: boolean) => server(on ? "insert into test_fail_saves values (true)" : "delete from test_fail_saves");

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    create role authenticated; create role anon; create role service_role; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon, service_role; grant usage on schema public to authenticated, anon, service_role;
    create table public.organizations (id uuid primary key, name text);
    create table public.profiles (id uuid primary key, organization_id uuid);
    create table public.user_roles (user_id uuid not null, role text not null);
    create function public.current_org() returns uuid language sql stable security definer set search_path to 'public' as $$
      select organization_id from public.profiles where id = auth.uid() $$;
    create function public.is_org_admin() returns boolean language sql stable as $$ select false $$;
    create function public.rate_limit_hit(_bucket text, _limit int, _window_seconds int) returns boolean language sql as $$ select true $$;
    create table public.audit_logs (id uuid primary key default gen_random_uuid(), organization_id uuid, actor_id uuid, action text not null, entity text, entity_id uuid,
      new_values jsonb, created_at timestamptz not null default now());
  `);
  await pg.exec(readFileSync("drizzle/migrations/0040_ai_foundation.sql", "utf8").replaceAll("--> statement-breakpoint", ""));
  await pg.exec(`
    create table public.test_fail_saves (on_ boolean);
    create function public.test_fail_assistant() returns trigger language plpgsql as $$ begin
      if new.role = 'assistant' and exists (select 1 from public.test_fail_saves) then raise exception 'eroare inventată la salvare'; end if;
      return new; end $$;
    create trigger test_fail_assistant before insert on public.ai_messages for each row execute function public.test_fail_assistant();
    insert into organizations (id, name) values ('${ORG_A}','Agenția Inventată A'), ('${ORG_B}','Agenția Inventată B');
    insert into profiles (id, organization_id) values ('${AGENT}','${ORG_A}'), ('${COLLEAGUE}','${ORG_A}'), ('${AGENT_B}','${ORG_B}');
    insert into user_roles (user_id, role) values ('${AGENT}','agent'), ('${COLLEAGUE}','agent'), ('${AGENT_B}','agent');
  `);
}, 120_000);
afterAll(async () => { await pg.close(); });
beforeEach(async () => {
  ai.calls.length = 0; ai.crm.length = 0; ai.credits = 0; ai.next = null;
  await failSaves(false);
});

describe("HA1: fiecare schimb se salvează și următoarea întrebare primește istoricul", () => {
  it("două schimburi la rând: patru mesaje salvate, iar al doilea apel primește primul schimb", async () => {
    ai.next = answerWith("Ai trei apartamente de 3 camere în Militari.");
    const first = await ask(AGENT, "Ce apartamente de 3 camere am în Militari?");
    expect(first).toMatchObject({ status: "ok", answer: "Ai trei apartamente de 3 camere în Militari." });
    const conversationId = first.conversationId as string;
    expect(ai.calls[0]?.messages.map((m) => m.role)).toEqual(["user"]);

    ai.next = answerWith("De 2 camere ai unul singur.");
    const second = await ask(AGENT, "și cel de 2 camere?", conversationId);
    expect(second).toMatchObject({ status: "ok", conversationId, warnings: [] });

    expect((await messages(conversationId)).map((m) => [m.role, m.content])).toEqual([
      ["user", "Ce apartamente de 3 camere am în Militari?"],
      ["assistant", "Ai trei apartamente de 3 camere în Militari."],
      ["user", "și cel de 2 camere?"],
      ["assistant", "De 2 camere ai unul singur."],
    ]);
    // Istoricul trimis: întrebarea și răspunsul dinainte, apoi întrebarea nouă.
    const sent = lastCall().messages;
    expect(sent.slice(0, 2)).toEqual([
      { role: "user", content: "Ce apartamente de 3 camere am în Militari?" },
      { role: "assistant", content: "Ai trei apartamente de 3 camere în Militari." },
    ]);
    expect(sent).toHaveLength(3);
    expect(sent[2]?.content).toContain("și cel de 2 camere?");
    // Creditele: o rezervare pe schimb, ca până acum.
    expect(ai.credits).toBe(2);
  });

  it("apelul la AI eșuează: mesajul utilizatorului rămâne salvat, iar reluarea nu îl dublează", async () => {
    ai.next = () => { throw new Error("eroare inventată de la model"); };
    const failed = await ask(AGENT, "Ce lead-uri am primit azi?");
    expect(failed.status).toBe("failed");
    const conversationId = failed.conversationId as string;
    // HR1: întrebarea salvată nu rămâne singură; eroarea afișată stă după ea, în conversație.
    expect((await messages(conversationId)).map((m) => [m.role, m.content])).toEqual([["user", "Ce lead-uri am primit azi?"], ["assistant", failed.message]]);

    ai.next = answerWith("Ai primit două lead-uri.");
    const retried = await ask(AGENT, "Ce lead-uri am primit azi?", conversationId);
    expect(retried).toMatchObject({ status: "ok", answer: "Ai primit două lead-uri." });
    expect((await messages(conversationId)).map((m) => m.role)).toEqual(["user", "assistant", "assistant"]);
    // Întrebarea reluată ajunge o singură dată la model, fără eroarea dinaintea ei.
    expect(lastCall().messages).toHaveLength(1);
  });

  it("salvarea eșuează: răspunsul se arată, cu avertisment, iar eroarea este înregistrată", async () => {
    await failSaves(true);
    ai.next = answerWith("Răspuns care nu se poate salva.");
    const response = await ask(AGENT, "O întrebare inventată");
    expect(response).toMatchObject({ status: "ok", answer: "Răspuns care nu se poate salva.", warnings: [AI_MEMORY_SAVE_WARNING] });
    const conversationId = response.conversationId as string;
    expect((await messages(conversationId)).map((m) => m.role)).toEqual(["user"]);
    const logged = await server<{ action: string; organization_id: string; actor_id: string; entity_id: string; new_values: { what: string; error: string } }>(
      "select action, organization_id, actor_id, entity_id, new_values from audit_logs where action = 'ai.storage.failed'");
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ organization_id: ORG_A, actor_id: AGENT, entity_id: conversationId, new_values: { what: "conversation.assistant_message" } });
    expect(logged[0]?.new_values.error).toContain("eroare inventată la salvare");
  });

  it("o inserare cu două rânduri deodată ar pierde ambele mesaje (cauza veche)", async () => {
    const convo = (await server<{ id: string }>("insert into ai_conversations (organization_id, user_id, title) values ($1,$2,'Probă') returning id", [ORG_A, AGENT]))[0]!.id;
    // Forma trimisă de API pentru mai multe rânduri: coloanele lipsă dintr-un rând devin NULL.
    await expect(pg.query(
      "insert into ai_messages (conversation_id, organization_id, user_id, role, content, tool_calls, context_used, sources) values ($1,$2,$3,'user','întrebare',null,null,null), ($1,$2,$3,'assistant','răspuns','[]','[]','[]')",
      [convo, ORG_A, AGENT])).rejects.toThrow(/null value/);
    expect(await messages(convo)).toEqual([]);
  });
});

describe("HA1: conversație lungă și referințe", () => {
  it("peste buget: mesajele recente intră întregi, cele vechi ca rezumat", async () => {
    const convo = (await server<{ id: string }>("insert into ai_conversations (organization_id, user_id, title) values ($1,$2,'Conversație lungă') returning id", [ORG_A, AGENT]))[0]!.id;
    for (let n = 1; n <= 20; n += 1) {
      await server("insert into ai_messages (conversation_id, organization_id, user_id, role, content, created_at) values ($1,$2,$3,'user',$4, now() - make_interval(mins => $5))", [convo, ORG_A, AGENT, `Întrebarea veche ${n}`, 200 - n * 2]);
      await server("insert into ai_messages (conversation_id, organization_id, user_id, role, content, created_at) values ($1,$2,$3,'assistant',$4, now() - make_interval(mins => $5))", [convo, ORG_A, AGENT, `Răspunsul vechi ${n}. ${"x".repeat(900)}`, 199 - n * 2]);
    }
    ai.next = answerWith("Răspuns la conversația lungă.");
    expect((await ask(AGENT, "Întrebarea nouă", convo)).status).toBe("ok");
    const sent = lastCall().messages;
    const history = sent.slice(0, -1);
    expect(history.reduce((sum, m) => sum + m.content.length, 0)).toBeLessThanOrEqual(AI_HISTORY_BUDGET_CHARS);
    expect(history.length).toBeLessThan(40);
    expect(history[0]?.role).toBe("user");
    expect(history.at(-1)?.content).toContain("Răspunsul vechi 20.");
    const last = sent.at(-1)?.content ?? "";
    expect(last).toContain("rezumatMesajeVechi");
    expect(last).toContain("Întrebarea veche 1");
    expect(last).toContain("Întrebarea nouă");
  });

  it("referința anunțului găsit la prima întrebare ajunge la a doua, cu identificatorul lui", async () => {
    ai.next = answerWith("Am găsit apartamentul HB-0042.", [{ type: "property", id: PROPERTY, label: "HB-0042" }]);
    const first = await ask(AGENT, "Caută apartamentul din Drumul Taberei");
    const conversationId = first.conversationId as string;
    expect((await messages(conversationId))[1]?.sources).toEqual([{ type: "property", id: PROPERTY, label: "HB-0042" }]);
    expect(ai.calls[0]?.messages[0]?.content).not.toContain("elementeGasiteDeja");

    ai.next = answerWith("Prețul lui este cel din fișă.");
    await ask(AGENT, "ce preț are?", conversationId);
    const last = lastCall().messages.at(-1)?.content ?? "";
    expect(last).toContain("elementeGasiteDeja");
    expect(last).toContain(PROPERTY);
    expect(last).toContain("HB-0042");
  });
});

describe("HA1: fiecare utilizator vede numai conversațiile lui", () => {
  it("colegul și altă agenție nu văd, nu continuă și nu șterg conversația; proprietarul o poate șterge", async () => {
    ai.next = answerWith("Răspuns privat.");
    const conversationId = (await ask(AGENT, "Întrebare privată")).conversationId as string;

    expect((await chatConversationsForUser(AGENT)).some((c) => c.id === conversationId)).toBe(true);
    expect((await chatConversationForUser(AGENT, conversationId)).map((m) => m.role)).toEqual(["user", "assistant"]);
    for (const other of [COLLEAGUE, AGENT_B]) {
      expect((await chatConversationsForUser(other)).some((c) => c.id === conversationId)).toBe(false);
      expect(await chatConversationForUser(other, conversationId)).toEqual([]);
      // Regulile bazei de date, nu doar serverul.
      expect(await asUser(other, "select id from ai_conversations where id = $1", [conversationId])).toEqual([]);
      expect(await asUser(other, "select id from ai_messages where conversation_id = $1", [conversationId])).toEqual([]);
      const refused = await ask(other, "Continuă conversația altcuiva", conversationId);
      expect(refused).toMatchObject({ status: "failed", message: "Conversația nu a fost găsită. Începe o conversație nouă." });
      expect(await deleteChatConversationForUser(other, conversationId)).toMatchObject({ ok: false });
    }
    expect(await asUser(AGENT, "select id from ai_messages where conversation_id = $1", [conversationId])).toHaveLength(2);
    expect(ai.calls).toHaveLength(1);
    expect(await messages(conversationId)).toHaveLength(2);

    expect(await deleteChatConversationForUser(AGENT, conversationId)).toEqual({ ok: true });
    expect(await messages(conversationId)).toEqual([]);
    expect((await chatConversationsForUser(AGENT)).some((c) => c.id === conversationId)).toBe(false);
  });
});

describe("HA1: cererea trimisă de aplicația de telefon", () => {
  it("aceeași memorie: a doua cerere, cu identificatorul conversației, primește istoricul", async () => {
    ai.next = answerWith("Ai un apartament de 3 camere.");
    const first = await runMobileHabiTurn(db(), AGENT, { message: "Ce apartamente am?", conversationId: null });
    expect(first).toMatchObject({ error: null, entries: [{ content: "Ai un apartament de 3 camere." }] });
    const conversationId = first.conversationId as string;

    ai.next = answerWith("Da, are balcon.");
    const second = await runMobileHabiTurn(db(), AGENT, { message: "are balcon?", conversationId });
    expect(second).toMatchObject({ error: null, conversationId });
    expect(lastCall().messages.slice(0, 2)).toEqual([
      { role: "user", content: "Ce apartamente am?" },
      { role: "assistant", content: "Ai un apartament de 3 camere." },
    ]);
    expect((await chatConversationForUser(AGENT, conversationId)).map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
  });

  it("HA2: o întrebare despre lead-uri merge la același asistent, iar răspunsul este cunoscut la întrebarea următoare", async () => {
    ai.next = answerWith("Lead-ul prioritar este Client Inventat.", [{ type: "lead", id: "00000000-0000-4000-8000-000000000701", label: "Client Inventat" }]);
    const first = await runMobileHabiTurn(db(), AGENT, { message: "Care sunt lead-urile mele prioritare azi?", conversationId: null });
    // Calea separată a agentului CRM nu mai este aleasă după cuvintele din mesaj.
    expect(ai.crm).toEqual([]);
    const conversationId = first.conversationId as string;
    expect(conversationId).toMatch(/^[0-9a-f-]{36}$/);
    expect((await messages(conversationId)).map((m) => [m.role, m.content])).toEqual([
      ["user", "Care sunt lead-urile mele prioritare azi?"],
      ["assistant", "Lead-ul prioritar este Client Inventat."],
    ]);

    ai.next = answerWith("Are telefonul în fișă.");
    await runMobileHabiTurn(db(), AGENT, { message: "ce telefon are?", conversationId });
    const sent = lastCall().messages;
    expect(sent[1]).toEqual({ role: "assistant", content: "Lead-ul prioritar este Client Inventat." });
    expect(sent.at(-1)?.content).toContain("00000000-0000-4000-8000-000000000701");
  });
});
