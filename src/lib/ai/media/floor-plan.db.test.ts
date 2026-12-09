import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseAiCreditError } from "@/lib/ai/credits/credits";

const dir = new URL("../../../../drizzle/migrations/", import.meta.url);
const migration = (suffix: RegExp) => readFileSync(new URL(readdirSync(dir).find((f) => suffix.test(f))!, dir), "utf8");

const org = "11111111-1111-4111-8111-111111111111";
const user = "22222222-2222-4222-8222-222222222222";
let db: PGlite;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT '${user}'::uuid$$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'$$;
    CREATE FUNCTION public.is_superadmin() RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
    CREATE FUNCTION public.current_org() RETURNS uuid LANGUAGE sql AS $$SELECT '${org}'::uuid$$;
    CREATE TYPE org_status AS ENUM ('active','trial','suspended','cancelled','pending_approval');
    CREATE TABLE public.organizations(id uuid PRIMARY KEY, name text, plan text DEFAULT 'basic', status org_status DEFAULT 'active', ai_enabled boolean NOT NULL DEFAULT false,
      ai_media_image_limit int, ai_media_enhance_limit int, ai_media_video_limit int);
    CREATE TABLE public.audit_logs(organization_id uuid, action text, created_at timestamptz DEFAULT now());
    CREATE TABLE public.organization_ai_features(organization_id uuid, feature_key text, enabled boolean);
    CREATE TABLE public.profiles(id uuid, organization_id uuid);
    CREATE TABLE public.properties(id uuid, organization_id uuid, deleted_at timestamptz);
    CREATE TABLE public.ai_usage_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, user_id uuid, provider text, model text, capability text, success boolean, tokens_unknown boolean);
    CREATE TABLE public.video_narrations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, property_id uuid, created_by uuid, request_key uuid, text text, voice text, duration_sec numeric, model text, usage_event_id uuid, status text DEFAULT 'running', created_at timestamptz DEFAULT now());
    CREATE TABLE public.ai_model_settings(id boolean PRIMARY KEY DEFAULT true, image_model text, video_model text, voice_model text);
    CREATE TABLE public.ai_media_generations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, kind text, status text, created_at timestamptz DEFAULT now(), created_by uuid,
      CONSTRAINT ai_media_generations_kind_check CHECK (kind IN ('photo_enhance','photo_video','marketing_image')));
    CREATE FUNCTION public.guard_ai_media_monthly_quota() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NEW; END$$;
    CREATE TRIGGER guard_ai_media_monthly_quota BEFORE INSERT OR UPDATE OR DELETE ON public.ai_media_generations FOR EACH ROW EXECUTE FUNCTION public.guard_ai_media_monthly_quota();
    INSERT INTO public.organizations(id,name) VALUES ('${org}','Agenția Test');
    INSERT INTO public.profiles VALUES ('${user}','${org}');`);
  await db.exec(migration(/_ai_credits\.sql$/));
  await db.exec(migration(/_floor_plan_3d\.sql$/));
});
afterEach(async () => { await db.close(); });

const start = async (kind: string) => (await db.query<{ id: string }>("insert into ai_media_generations(organization_id, created_by, kind, status) values ($1,$2,$3,'running') returning id", [org, user, kind])).rows[0]!.id;
const ledger = async (id: string) => (await db.query<{ action: string; credits: number; status: string }>("select action, credits, status from ai_credit_ledger where ref = $1", [`media:${id}`])).rows;
const used = async () => (await db.query<{ n: number }>("select public.ai_credit_used($1, public.ai_credit_month(now())) n", [org])).rows[0]!.n;

describe("Floor Planner: credite în PostgreSQL izolat", () => {
  it("planul 3D costă 20 de credite, iar costurile existente nu se schimbă", async () => {
    const costs = await db.query<{ action: string; credits: number }>("select action, credits from ai_credit_costs");
    expect(Object.fromEntries(costs.rows.map((r) => [r.action, r.credits]))).toEqual({ text_fast: 1, text_standard: 2, marketing_image: 10, photo_enhance: 10, photo_video: 40, ai_video_voice: 5, floor_plan_3d: 20 });
  });
  it("rezervă 20 de credite la pornire și le restituie la eșec", async () => {
    const id = await start("floor_plan_3d");
    expect(await ledger(id)).toEqual([{ action: "floor_plan_3d", credits: 20, status: "reserved" }]);
    expect(await used()).toBe(20);
    await db.query("update ai_media_generations set status='failed' where id=$1", [id]);
    expect(await ledger(id)).toEqual([{ action: "floor_plan_3d", credits: 20, status: "refunded" }]);
    expect(await used()).toBe(0);
  });
  it("la succes cele 20 de credite rămân consumate", async () => {
    const id = await start("floor_plan_3d");
    await db.query("update ai_media_generations set status='succeeded' where id=$1", [id]);
    expect(await ledger(id)).toEqual([{ action: "floor_plan_3d", credits: 20, status: "consumed" }]);
    expect(await used()).toBe(20);
  });
  it("cu mai puțin de 20 de credite rămase generarea nu pornește", async () => {
    await db.query("insert into ai_credit_ledger(organization_id,action,credits,status,month_start) values ($1,'text_fast',281,'consumed',public.ai_credit_month(now()))", [org]);
    const error = await start("floor_plan_3d").catch((e: Error) => e);
    expect(parseAiCreditError((error as Error).message)).toContain("(281/300)");
    expect((await db.query("select 1 from ai_media_generations")).rows).toHaveLength(0);
    expect(await used()).toBe(281);
  });
  it.each([["marketing_image", 10], ["photo_enhance", 10], ["photo_video", 40]] as const)("%s rezervă în continuare %i credite", async (kind, credits) => {
    const id = await start(kind);
    expect(await ledger(id)).toEqual([{ action: kind, credits, status: "reserved" }]);
  });
  it("un tip necunoscut este refuzat de baza de date", async () => {
    await expect(start("alt_tip")).rejects.toThrow();
  });
});
