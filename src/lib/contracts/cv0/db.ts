/**
 * CV0 — baza de date a suitei: PostgreSQL local (PGlite), cu tabelele de bază după structura reală
 * (`base-schema.json`, doar coloane) și cu migrările reale de contracte și ANAF aplicate peste ele.
 * Peste ea, un client cu forma clientului Supabase (PostgREST): codul aplicației rulează neschimbat.
 * Folosit doar de teste.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import base from "./base-schema.json";

type Column = { name: string; type: string; notNull: boolean; default: string | null };
const BASE = base as unknown as { enums: Record<string, string[]>; tables: Record<string, Column[]> };

/** Migrările reale aplicate, în ordinea lor. */
export const REAL_MIGRATIONS = [
  "0023_contracts_module_phase1.sql", "0024_contract_rental_inventory.sql", "0025_exclusive_representation_contract.sql",
  "0026_exclusive_representation_template.sql", "0027_remove_generic_contract_templates.sql", "0110_company_lookup_anaf.sql",
  "0231_contracts_c1_number_assignment_identities.sql", "0232_contracts_c2_document_number_series.sql",
  "0233_contracts_c3_standard_templates.sql", "0234_contracts_c3_combined_printed_number.sql", "0235_contracts_c7_gdpr_notice.sql",
  "0420_enr1_registration_requires_anaf_company.sql", "0435_bi2_contract_translations.sql", "0436_bi4_contract_create_request.sql",
  "0437_cr1_contract_number_per_kind_series.sql", "0438_cr5_company_change_notice.sql", "0439_cr6_contract_soft_delete.sql",
  "0440_cr6_contract_soft_delete_rules.sql", "0441_cr6_sign_guard_no_direct_call.sql", "0449_tv2_company_vat_payer.sql", "0454_tv3_registered_seat.sql",
] as const;

const q = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw new Error(`cv0: nume nepermis ${name}`);
  return `"${name}"`;
};

function baseSql(): string {
  const enums = Object.entries(BASE.enums).map(([name, labels]) => `create type public.${q(name)} as enum (${labels.map((l) => `'${l}'`).join(",")});`);
  const tables = Object.entries(BASE.tables).map(([table, columns]) => {
    const body = columns.map((c) => `${q(c.name)} ${c.type}${c.notNull ? " not null" : ""}${c.default ? ` default ${c.default}` : ""}${c.name === "id" ? " primary key" : ""}`);
    return `create table public.${q(table)} (${body.join(", ")});`;
  });
  return [...enums, ...tables].join("\n");
}

/** Definițiile reale ale funcțiilor de acces (copiate din baza de date) și politicile reale de citire ale tabelelor de bază. */
const ACCESS_SQL = `
create role authenticated; create role anon; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon;
grant usage on schema public to authenticated, anon, service_role;
`;
const FUNCTIONS_SQL = `
create function public.is_superadmin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'superadmin') $$;
create function public.current_org() returns uuid language sql stable security definer set search_path to 'public' as $$
  select p.organization_id from public.profiles p join public.organizations o on o.id = p.organization_id
   where p.id = auth.uid() and o.status not in ('suspended','cancelled','pending_approval') and o.archived_at is null $$;
create function public.is_org_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and (role = 'superadmin' or (role = 'agency_admin' and organization_id = public.current_org()))) $$;
create function public.touch_updated_at() returns trigger language plpgsql set search_path to 'public' as $$ begin new.updated_at = now(); return new; end; $$;
create table public.rate_limit_hits (id bigserial primary key, bucket text not null, created_at timestamptz not null default now());
create function public.rate_limit_hit(_bucket text, _limit integer, _window_seconds integer) returns boolean language plpgsql security definer set search_path to 'public' as $$
declare _count integer;
begin
  delete from public.rate_limit_hits where created_at < now() - make_interval(secs => _window_seconds * 4);
  select count(*) into _count from public.rate_limit_hits where bucket = _bucket and created_at > now() - make_interval(secs => _window_seconds);
  if _count >= _limit then return false; end if;
  insert into public.rate_limit_hits (bucket) values (_bucket);
  return true;
end; $$;
grant select, insert, update, delete on public.organizations, public.profiles, public.user_roles, public.properties, public.contacts, public.leads, public.notifications, public.documents to authenticated;
alter table public.organizations enable row level security; alter table public.profiles enable row level security;
alter table public.properties enable row level security; alter table public.contacts enable row level security;
alter table public.leads enable row level security; alter table public.user_roles enable row level security;
alter table public.audit_logs enable row level security; alter table public.notifications enable row level security;
alter table public.documents enable row level security;
create policy org_select on public.organizations for select to authenticated using (is_superadmin() or (id = current_org()));
create policy org_update on public.organizations for update to authenticated using (is_superadmin() or ((id = current_org()) and is_org_admin()));
create policy profiles_select on public.profiles for select to authenticated using (is_superadmin() or (id = auth.uid()) or (organization_id = current_org()));
create policy properties_sel on public.properties for select using (is_superadmin() or ((deleted_at is null) and (organization_id = current_org()) and (is_org_admin() or (assigned_to = auth.uid()))));
create policy contacts_rw on public.contacts for select to authenticated using (is_superadmin() or (organization_id = current_org()));
create policy leads_sel on public.leads for select using (is_superadmin() or ((deleted_at is null) and (organization_id = current_org()) and (is_org_admin() or (assigned_to = auth.uid()) or ((assigned_to is null) and (created_by = auth.uid())))));
create policy roles_select on public.user_roles for select to authenticated using (user_id = auth.uid() or is_superadmin());
`;

/**
 * 0420 se aplică până la `registration_company_check` inclusiv: restul ei rescrie funcția de trimitere a cererii
 * de înscriere, care ține de tabele din afara acestei suite.
 */
const migration = (file: string) => {
  const text = readFileSync(`drizzle/migrations/${file}`, "utf8").replaceAll("--> statement-breakpoint", "");
  if (!file.startsWith("0420_")) return text;
  const cut = text.indexOf("CREATE OR REPLACE FUNCTION public.submit_agency_registration_request");
  if (cut < 0) throw new Error("cv0: 0420 nu mai are forma așteptată");
  return text.slice(0, cut);
};

export type Cv0Db = Awaited<ReturnType<typeof openCv0Db>>;

export async function openCv0Db() {
  const pg = new PGlite();
  await pg.exec(ACCESS_SQL);
  await pg.exec(baseSql());
  await pg.exec(FUNCTIONS_SQL);
  const present = new Set(readdirSync("drizzle/migrations"));
  for (const file of REAL_MIGRATIONS) {
    if (!present.has(file)) throw new Error(`cv0: lipsește migrarea ${file}`);
    try { await pg.exec(migration(file)); } catch (error) { throw new Error(`cv0: migrarea ${file} nu s-a aplicat: ${error instanceof Error ? error.message : error}`); }
  }
  const storage = new FakeStorage();
  const procs = new Map<string, { set: boolean; isVoid: boolean }>();
  const proc = async (name: string) => {
    let found = procs.get(name);
    if (!found) {
      const { rows } = await pg.query<{ proretset: boolean; v: boolean }>(
        "select proretset, prorettype = 'void'::regtype as v from pg_proc where pronamespace = 'public'::regnamespace and proname = $1 limit 1", [name]);
      if (!rows[0]) throw Object.assign(new Error(`Could not find the function public.${name} in the schema cache`), { code: "PGRST202" });
      found = { set: rows[0].proretset, isVoid: rows[0].v };
      procs.set(name, found);
    }
    return found;
  };
  const pkeys = new Map<string, string[]>();
  const pkey = async (table: string) => {
    let found = pkeys.get(table);
    if (!found) {
      const { rows } = await pg.query<{ attname: string }>(
        `select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
          where i.indrelid = ('public.' || $1)::regclass and i.indisprimary`, [q(table)]);
      found = rows.map((r) => r.attname);
      pkeys.set(table, found);
    }
    return found;
  };

  type Who = { uid: string | null; email?: string | null };
  /** `who = null` → clientul de server (fără RLS); altfel clientul utilizatorului, cu rolul `authenticated`. */
  function client(who: Who | null) {
    const run = async <T>(sql: string, params: unknown[]): Promise<T[]> => {
      if (!who) return (await pg.query<T>(sql, params)).rows;
      return pg.transaction(async (tx) => {
        await tx.query("select set_config('test.uid', $1, true)", [who.uid ?? ""]);
        await tx.exec("set local role authenticated");
        return (await tx.query<T>(sql, params)).rows;
      });
    };
    const fail = (error: unknown) => {
      const e = error as { message?: string; code?: string; detail?: string };
      return { data: null, error: { message: e.message ?? String(error), code: e.code ?? "XX000", details: e.detail ?? null, hint: null }, count: null };
    };
    return {
      storage: { from: (bucket: string) => storage.bucket(bucket) },
      auth: { getUser: async () => ({ data: { user: who?.uid ? { id: who.uid, email: who.email ?? null } : null }, error: null }) },
      async rpc(name: string, args: Record<string, unknown> = {}) {
        try {
          const kind = await proc(name);
          const keys = Object.keys(args);
          const call = `public.${q(name)}(${keys.map((key, i) => `${q(key)} => $${i + 1}`).join(", ")})`;
          const values = keys.map((key) => args[key]);
          if (kind.isVoid) { await run(`select ${call}`, values); return { data: null, error: null }; }
          const rows = await run<{ j: unknown }>(`select to_jsonb(f) as j from ${call} f`, values);
          return { data: kind.set ? rows.map((r) => r.j) : (rows[0]?.j ?? null), error: null };
        } catch (error) { return fail(error); }
      },
      from(table: string) {
        const t = `public.${q(table)}`;
        let op: "select" | "insert" | "update" | "delete" | "upsert" = "select";
        let columns = "*";
        let returning = false;
        let payload: Record<string, unknown>[] = [];
        let conflict: { columns?: string; ignore: boolean } = { ignore: false };
        let limit: number | null = null;
        let one: "single" | "maybe" | null = null;
        const where: ((bind: (value: unknown) => string) => string)[] = [];
        const orders: string[] = [];
        const ref = (column: string) => {
          const json = /^([a-z_][a-z0-9_]*)->>([A-Za-z_][A-Za-z0-9_]*)$/.exec(column);
          return json ? `t.${q(json[1]!)}->>'${json[2]}'` : `t.${q(column)}`;
        };
        const list = (text: string) => (text.trim() === "*" ? "*" : text.split(",").map((part) => q(part.trim())).join(", "));
        const condition = (column: string, operator: string, raw: string) => (bind: (value: unknown) => string) => {
          if (operator === "is") return `${ref(column)} is ${raw === "null" ? "null" : raw === "true" ? "true" : "false"}`;
          if (operator === "eq") return `${ref(column)} = ${bind(raw)}`;
          if (operator === "neq") return `${ref(column)} <> ${bind(raw)}`;
          if (operator === "ilike") return `${ref(column)} ilike ${bind(raw.replaceAll("*", "%"))}`;
          if (operator === "in") return `${ref(column)} in (${raw.replace(/^\(|\)$/g, "").split(",").map((v) => bind(v)).join(", ")})`;
          throw new Error(`cv0: operator nesuportat ${operator}`);
        };
        const execute = async () => {
          const values: unknown[] = [];
          const bind = (value: unknown) => { values.push(value); return `$${values.length}`; };
          const filters = () => (where.length ? ` where ${where.map((w) => w(bind)).join(" and ")}` : "");
          let sql: string;
          if (op === "select") {
            sql = `select to_jsonb(x) as j from (select ${columns === "*" ? "t.*" : list(columns).replace(/"([^"]+)"/g, 't."$1"')} from ${t} as t${filters()}${orders.length ? ` order by ${orders.join(", ")}` : ""}${limit === null ? "" : ` limit ${limit}`}) x`;
          } else if (op === "insert" || op === "upsert") {
            const keys = [...new Set(payload.flatMap((row) => Object.keys(row)))];
            const json = bind(JSON.stringify(payload));
            let tail = "";
            if (op === "upsert") {
              const target = conflict.columns ? conflict.columns.split(",").map((c) => c.trim()) : await pkey(table);
              const others = keys.filter((key) => !target.includes(key));
              tail = ` on conflict (${target.map(q).join(", ")}) ${conflict.ignore || !others.length ? "do nothing" : `do update set ${others.map((key) => `${q(key)} = excluded.${q(key)}`).join(", ")}`}`;
            }
            sql = `with x as (insert into ${t} (${keys.map(q).join(", ")}) select ${keys.map(q).join(", ")} from jsonb_populate_recordset(null::${t}, ${json}::jsonb)${tail} returning *) select to_jsonb(x) as j from x`;
          } else if (op === "update") {
            const keys = Object.keys(payload[0] ?? {});
            if (!keys.length) throw new Error("cv0: update fără coloane");
            const json = bind(JSON.stringify(payload[0]));
            sql = `with x as (update ${t} as t set ${keys.map((key) => `${q(key)} = r.${q(key)}`).join(", ")} from (select * from jsonb_populate_record(null::${t}, ${json}::jsonb)) r${filters()} returning t.*) select to_jsonb(x) as j from x`;
          } else {
            sql = `with x as (delete from ${t} as t${filters()} returning t.*) select to_jsonb(x) as j from x`;
          }
          try {
            const rows = (await run<{ j: Record<string, unknown> }>(sql, values)).map((row) => row.j);
            const shown = op === "select" || returning ? rows : null;
            if (one && shown) {
              if (shown.length > 1 || (one === "single" && shown.length === 0)) {
                return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116", details: null, hint: null }, count: null };
              }
              return { data: shown[0] ?? null, error: null, count: shown.length };
            }
            return { data: shown, error: null, count: rows.length };
          } catch (error) { return fail(error); }
        };
        const clean = (value: unknown) => JSON.parse(JSON.stringify(value)) as Record<string, unknown> | Record<string, unknown>[];
        const rowsOf = (value: unknown) => { const v = clean(value); return Array.isArray(v) ? v : [v]; };
        const builder = {
          select(text = "*") { if (op === "select") columns = text; else returning = true; return builder; },
          insert(value: unknown) { op = "insert"; payload = rowsOf(value); return builder; },
          upsert(value: unknown, options: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
            op = "upsert"; payload = rowsOf(value);
            conflict = { ignore: options.ignoreDuplicates === true, ...(options.onConflict ? { columns: options.onConflict } : {}) };
            return builder;
          },
          update(value: unknown) { op = "update"; payload = rowsOf(value); return builder; },
          delete() { op = "delete"; return builder; },
          eq(column: string, value: unknown) { where.push((bind) => `${ref(column)} = ${bind(value)}`); return builder; },
          gt(column: string, value: unknown) { where.push((bind) => `${ref(column)} > ${bind(value)}`); return builder; },
          neq(column: string, value: unknown) { where.push((bind) => `${ref(column)} <> ${bind(value)}`); return builder; },
          ilike(column: string, pattern: string) { where.push((bind) => `${ref(column)} ilike ${bind(pattern)}`); return builder; },
          is(column: string, value: null | boolean) { where.push(() => `${ref(column)} is ${value === null ? "null" : String(value)}`); return builder; },
          in(column: string, values: unknown[]) { where.push((bind) => (values.length ? `${ref(column)} in (${values.map((v) => bind(v)).join(", ")})` : "false")); return builder; },
          not(column: string, operator: string, raw: string | null) { const inner = condition(column, operator, String(raw)); where.push((bind) => `not (${inner(bind)})`); return builder; },
          or(text: string) {
            const parts = text.split(",").map((part) => { const [column, operator, ...rest] = part.split("."); return condition(column!, operator!, rest.join(".")); });
            where.push((bind) => `(${parts.map((part) => part(bind)).join(" or ")})`);
            return builder;
          },
          order(column: string, options: { ascending?: boolean; nullsFirst?: boolean } = {}) {
            orders.push(`${ref(column)} ${options.ascending === false ? "desc" : "asc"}${options.nullsFirst === undefined ? "" : options.nullsFirst ? " nulls first" : " nulls last"}`);
            return builder;
          },
          limit(count: number) { limit = count; return builder; },
          single() { one = "single"; return execute(); },
          maybeSingle() { one = "maybe"; return execute(); },
          // Constructorul de interogări al PostgREST este „așteptabil”; codul testat se bazează pe asta.
          // oxlint-disable-next-line unicorn/no-thenable
          then<A, B>(ok: (value: Awaited<ReturnType<typeof execute>>) => A, no?: (reason: unknown) => B) { return execute().then(ok, no); },
        };
        return builder;
      },
    };
  }

  return {
    pg, storage,
    admin: client(null),
    as: (uid: string, email?: string) => client({ uid, email: email ?? null }),
    sql: async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await pg.query<T>(text, params)).rows,
    close: () => pg.close(),
  };
}

/** Spațiul de fișiere privat, în memorie; un test poate cere ca o încărcare să eșueze. */
export class FakeStorage {
  readonly files = new Map<string, Uint8Array>();
  /** Întoarce un mesaj de eroare pentru încărcările care trebuie să eșueze. */
  failUpload: ((bucket: string, path: string) => string | null) | null = null;
  /** CR4: descărcările care trebuie să eșueze (de exemplu imaginea unei semnături). */
  failDownload: ((bucket: string, path: string) => boolean) | null = null;
  readonly signed: string[] = [];
  bucket(bucket: string) {
    return {
      upload: async (path: string, body: Blob | Uint8Array) => {
        const refused = this.failUpload?.(bucket, path);
        if (refused) return { data: null, error: { message: refused } };
        const bytes = body instanceof Uint8Array ? body : new Uint8Array(await (body as Blob).arrayBuffer());
        this.files.set(`${bucket}/${path}`, bytes);
        return { data: { path }, error: null };
      },
      remove: async (paths: string[]) => {
        for (const path of paths) this.files.delete(`${bucket}/${path}`);
        return { data: paths.map((name) => ({ name })), error: null };
      },
      download: async (path: string) => {
        if (this.failDownload?.(bucket, path)) return { data: null, error: { message: "Object not found" } };
        const bytes = this.files.get(`${bucket}/${path}`);
        return bytes ? { data: new Blob([bytes as unknown as BlobPart]), error: null } : { data: null, error: { message: "Object not found" } };
      },
      createSignedUrl: async (path: string, seconds: number, options?: { download?: string }) => {
        if (!this.files.has(`${bucket}/${path}`)) return { data: null, error: { message: "Object not found" } };
        const url = `https://fisiere.exemplu.test/${bucket}/${path}?valabil=${seconds}${options?.download ? "&descarcare=1" : ""}`;
        this.signed.push(url);
        return { data: { signedUrl: url }, error: null };
      },
    };
  }
  paths(prefix = "") { return [...this.files.keys()].filter((key) => key.startsWith(prefix)); }
}
