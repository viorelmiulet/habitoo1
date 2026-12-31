import {beforeAll,afterAll,describe,it,expect} from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import {sandboxAgents,sandboxListings,SANDBOX_AGENCY_ID} from "@/lib/partner-api/sandbox";
let db:PGlite;
beforeAll(async()=>{
  db=new PGlite();await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE FUNCTION is_superadmin() RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
    CREATE TABLE organizations(id uuid primary key,name text,slug text,email text,status text,is_demo boolean,public_hidden_by_admin boolean,public_profile_enabled boolean,demo_seeded_at timestamptz,demo_seed_version text,archived_at timestamptz);CREATE TABLE dynamic_feed_portals(slug text primary key,active boolean,integration_mode text);CREATE TABLE partner_api_test_agencies(organization_id uuid primary key);
    CREATE TABLE notifications(user_id uuid,type text,title text,body text,link text);CREATE TABLE user_roles(user_id uuid,role text);
    CREATE TABLE partner_api_rate_windows(window_start timestamptz);CREATE TABLE partner_api_idempotency(expires_at timestamptz);CREATE TABLE partner_api_request_logs(created_at timestamptz);
    CREATE TABLE partner_api_agency_state(portal text,organization_id uuid,active boolean,activated_at timestamptz,deactivated_at timestamptz,updated_at timestamptz,PRIMARY KEY(portal,organization_id));
    CREATE TABLE partner_api_listing_state(portal text,property_id uuid,organization_id uuid,agent_id uuid,content_hash text,visible boolean,payload jsonb,withdrawn_at timestamptz,updated_at timestamptz DEFAULT now(),development_id uuid,PRIMARY KEY(portal,property_id));
    CREATE TABLE partner_api_agent_state(portal text,agent_id uuid,organization_id uuid,content_hash text,payload jsonb,updated_at timestamptz DEFAULT now());
    CREATE TABLE partner_api_events(seq bigserial,portal text,type text,entity_type text,entity_id uuid,organization_id uuid,occurred_at timestamptz DEFAULT now());
    INSERT INTO organizations(id,name,status,is_demo) VALUES('${SANDBOX_AGENCY_ID}','Habitoo Partner API Sandbox','active',true);INSERT INTO partner_api_test_agencies VALUES('${SANDBOX_AGENCY_ID}');`);
  await db.exec(readFileSync("drizzle/migrations/0254_partner_api_sandbox.sql","utf8"));
  for(const payload of sandboxAgents)await db.query("INSERT INTO partner_api_sandbox_templates VALUES('agent',$1,$2)",[payload.id,JSON.stringify(payload)]);
  for(const payload of sandboxListings({apartment:"a",house:"h",land:"l"}))await db.query("INSERT INTO partner_api_sandbox_templates VALUES('listing',$1,$2)",[payload.id,JSON.stringify(payload)]);
  await db.exec("INSERT INTO dynamic_feed_portals VALUES('example',true,'api'),('other',true,'api')");
  await db.exec(readFileSync("drizzle/migrations/0354_partner_api_sandbox_restore.sql","utf8"));
  await db.exec(readFileSync("drizzle/migrations/0472_sb1_sandbox_price_update.sql","utf8"));
},15000);
afterAll(async()=>{await db.close();});
describe("P5 durable sandbox rules",()=>{
  it("organizația sandbox nu poate fi ștearsă, arhivată sau suspendată",async()=>{
    await expect(db.exec(`DELETE FROM organizations WHERE id='${SANDBOX_AGENCY_ID}'`)).rejects.toThrow("Agenția demo a Partner API nu poate fi ștearsă.");
    await expect(db.exec(`UPDATE organizations SET archived_at=now() WHERE id='${SANDBOX_AGENCY_ID}'`)).rejects.toThrow("Agenția demo a Partner API nu poate fi ștearsă.");
    await expect(db.exec(`UPDATE organizations SET status='suspended' WHERE id='${SANDBOX_AGENCY_ID}'`)).rejects.toThrow("Agenția demo a Partner API nu poate fi ștearsă.");
    expect((await db.query("SELECT status,is_demo,archived_at FROM organizations WHERE id=$1",[SANDBOX_AGENCY_ID])).rows[0]).toEqual({status:"active",is_demo:true,archived_at:null});
  });
  it("migrarea este idempotentă, iar un portal API nou este provisionat izolat",async()=>{
    await db.exec(readFileSync("drizzle/migrations/0354_partner_api_sandbox_restore.sql","utf8"));
    await db.exec("INSERT INTO dynamic_feed_portals VALUES('new-api',true,'api')");
    expect((await db.query("SELECT count(*)::int n FROM partner_api_listing_state WHERE portal='new-api' AND visible")).rows[0]).toEqual({n:12});
    expect((await db.query("SELECT count(*)::int n FROM partner_api_agent_state WHERE portal='new-api'")).rows[0]).toEqual({n:2});
    expect((await db.query("SELECT count(*)::int n FROM partner_api_listing_state WHERE portal='example' AND visible")).rows[0]).toEqual({n:12});
  });
  it("reset restores exactly initial 12 active listings and 2 agents without changing another portal",async()=>{
    await db.query("SELECT partner_api_sandbox_simulate('example','listing_create')");await db.query("SELECT partner_api_sandbox_simulate('example','listing_withdraw')");await db.query("SELECT partner_api_sandbox_simulate('example','agent_update')");
    await db.query("SELECT partner_api_sandbox_reset('example')");
    expect((await db.query("SELECT count(*)::int n FROM partner_api_listing_state WHERE portal='example' AND visible")).rows[0]).toEqual({n:12});
    expect((await db.query("SELECT count(*)::int n FROM partner_api_agent_state WHERE portal='example'")).rows[0]).toEqual({n:2});
    expect((await db.query("SELECT s.payload=t.payload same FROM partner_api_listing_state s JOIN partner_api_sandbox_templates t ON t.id=s.property_id WHERE s.portal='example' AND s.visible")).rows.every((r)=>r.same)).toBe(true);
    expect((await db.query("SELECT count(*)::int n FROM partner_api_listing_state WHERE portal='other' AND visible")).rows[0]).toEqual({n:12});
  });
  it("simulated events use P2 sequence and entity identifiers only",async()=>{
    const result=(await db.query<{r:{seq:number;type:string}}>("SELECT partner_api_sandbox_simulate('example','listing_update') r")).rows[0]?.r;
    expect(result?.type).toBe("listing.upserted");expect(Number(result?.seq)).toBeGreaterThan(0);
  });
  it("SB1: listing_price_update alternează prețul primului anunț vizibil și spune vechiul și noul preț",async()=>{
    await db.query("SELECT partner_api_sandbox_reset('example')");
    const first=sandboxListings({apartment:"a",house:"h",land:"l"})[0]!;
    const row=async(portal="example")=>(await db.query<{price:number;title:string;payload_updated:string;row_updated:string;same:boolean}>("SELECT (payload#>>'{offers,0,price}')::numeric::float8 price,payload->>'title' title,payload->>'updated_at' payload_updated,updated_at::text row_updated,(payload->>'updated_at')::timestamptz=updated_at same FROM partner_api_listing_state WHERE portal=$1 AND property_id=$2",[portal,first.id])).rows[0]!;
    const before=await row(),other=await row("other");
    expect(before.price).toBe(80000);
    const call=async()=>(await db.query<{r:Record<string,unknown>}>("SELECT partner_api_sandbox_simulate('example','listing_price_update') r")).rows[0]!.r;
    const one=await call();
    expect(one).toMatchObject({id:first.id,type:"listing.upserted",agency_id:SANDBOX_AGENCY_ID,previous_price:80000,new_price:76000,currency:"EUR"});
    expect(Object.keys(one).sort()).toEqual(["agency_id","currency","id","new_price","previous_price","seq","type"]);
    const afterOne=await row();
    expect(afterOne.price).toBe(76000);expect(afterOne.title).toBe(before.title);expect(afterOne.same).toBe(true);expect(afterOne.row_updated).not.toBe(before.row_updated);expect(afterOne.payload_updated).not.toBe(before.payload_updated);
    const two=await call();
    expect(two).toMatchObject({previous_price:76000,new_price:80000,currency:"EUR"});expect(Number(two["seq"])).toBeGreaterThan(Number(one["seq"]));
    expect((await row()).price).toBe(80000);
    expect(await call()).toMatchObject({previous_price:80000,new_price:76000});
    const events=(await db.query<{type:string;entity_type:string;entity_id:string;organization_id:string}>("SELECT type,entity_type,entity_id,organization_id FROM partner_api_events WHERE portal='example' AND seq>=$1 ORDER BY seq",[one["seq"]])).rows;
    expect(events).toHaveLength(3);expect(events.every(e=>e.type==="listing.upserted"&&e.entity_type==="listing"&&e.entity_id===first.id&&e.organization_id===SANDBOX_AGENCY_ID)).toBe(true);
    expect(await row("other")).toEqual(other);
    await db.query("SELECT partner_api_sandbox_reset('example')");expect((await row()).price).toBe(80000);
  });
  it("SB1: listing_update schimbă numai titlul și data actualizării, cu același răspuns ca înainte",async()=>{
    await db.query("SELECT partner_api_sandbox_reset('example')");
    const before=(await db.query<{payload:Record<string,unknown>;updated_at:string}>("SELECT payload,updated_at::text FROM partner_api_listing_state WHERE portal='example' AND visible ORDER BY property_id LIMIT 1")).rows[0]!;
    const result=(await db.query<{r:Record<string,unknown>}>("SELECT partner_api_sandbox_simulate('example','listing_update') r")).rows[0]!.r;
    expect(Object.keys(result).sort()).toEqual(["agency_id","id","seq","type"]);expect(result["type"]).toBe("listing.upserted");
    const after=(await db.query<{payload:Record<string,unknown>;updated_at:string;same:boolean}>("SELECT payload,updated_at::text,(payload->>'updated_at')::timestamptz=updated_at same FROM partner_api_listing_state WHERE portal='example' AND property_id=$1",[result["id"]])).rows[0]!;
    expect(String(after.payload["title"])).toMatch(/^\[Test\] Anunț actualizat /);expect(after.same).toBe(true);expect(after.updated_at).not.toBe(before.updated_at);
    const {title:_t1,updated_at:_u1,...restAfter}=after.payload,{title:_t2,updated_at:_u2,...restBefore}=before.payload;
    expect(restAfter).toEqual(restBefore);
    await db.query("SELECT partner_api_sandbox_reset('example')");
  });
  it("SB1: un anunț creat prin simulare își alternează prețul fără să alunece, iar fără anunț vizibil nu se schimbă nimic",async()=>{
    await db.exec("INSERT INTO dynamic_feed_portals VALUES('sb1-price',true,'api')");
    const sim=async(action:string)=>(await db.query<{r:Record<string,unknown>}>("SELECT partner_api_sandbox_simulate('sb1-price',$1) r",[action])).rows[0]!.r;
    await sim("listing_price_update");
    const created=await sim("listing_create");
    await db.query("UPDATE partner_api_listing_state SET visible=false WHERE portal='sb1-price' AND property_id<>$1",[created["id"]]);
    const prices:unknown[]=[];for(let i=0;i<4;i++){const r=await sim("listing_price_update");expect(r["id"]).toBe(created["id"]);prices.push(r["new_price"]);}
    expect(prices).toEqual([80000,76000,80000,76000]);
    await db.exec("UPDATE partner_api_listing_state SET visible=false WHERE portal='sb1-price'");
    const events=(await db.query<{n:number}>("SELECT count(*)::int n FROM partner_api_events WHERE portal='sb1-price'")).rows[0]!.n;
    expect(await sim("listing_price_update")).toEqual({not_found:true});
    expect((await db.query<{n:number}>("SELECT count(*)::int n FROM partner_api_events WHERE portal='sb1-price'")).rows[0]!.n).toBe(events);
    await expect(db.query("SELECT partner_api_sandbox_simulate('sb1-price','listing_price_delete')")).rejects.toThrow("Invalid action");
  });
  it("test notifications target only superadmin and lead payload is labelled Test",async()=>{
    await db.exec("INSERT INTO user_roles VALUES('a7b50000-0000-4000-8000-000000000800','superadmin'),('a7b50000-0000-4000-8000-000000000801','agency_admin')");
    await db.query("SELECT partner_api_sandbox_write('example','lead','lead-1',$1)",[JSON.stringify({name:"Demo",email:"demo@example.invalid"})]);
    expect((await db.query("SELECT user_id,title FROM notifications")).rows).toEqual([{user_id:"a7b50000-0000-4000-8000-000000000800",title:"Test · Partner API"}]);
    expect((await db.query("SELECT payload->>'label' label FROM partner_api_sandbox_data WHERE kind='lead'")).rows[0]).toEqual({label:"Test"});
  });
  it("writes expire after 30 days and hourly cleanup removes them",async()=>{
    expect((await db.query("SELECT extract(epoch FROM expires_at-created_at)::int lifetime FROM partner_api_sandbox_data WHERE kind='lead'")).rows[0]).toEqual({lifetime:30*86400});
    await db.exec("UPDATE partner_api_sandbox_data SET expires_at=now()-interval '1 second' WHERE kind='lead';SELECT partner_api_cleanup()");
    expect((await db.query("SELECT count(*)::int n FROM partner_api_sandbox_data WHERE kind='lead'")).rows[0]).toEqual({n:0});
  });
  it("ordinary clients cannot read fixtures, write or reset",async()=>{
    await db.exec("SET ROLE authenticated");await expect(db.exec("SELECT * FROM partner_api_sandbox_templates")).rejects.toThrow(/permission denied/);await expect(db.exec("SELECT partner_api_sandbox_reset('example')")).rejects.toThrow(/permission denied/);await db.exec("RESET ROLE");
  });
  it("stats retried overwrite a single test row",async()=>{
    for(const views of [12,12,7])await db.query("SELECT partner_api_sandbox_write('example','stats','listing:2026-11-07',$1)",[JSON.stringify({views})]);
    expect((await db.query("SELECT count(*)::int n,max((payload->>'views')::int) views FROM partner_api_sandbox_data WHERE kind='stats'")).rows[0]).toEqual({n:1,views:7});
  });
});