import {beforeAll,afterAll,it,expect} from 'vitest';import {PGlite} from '@electric-sql/pglite';import {readFileSync,readdirSync} from 'node:fs';
let db:PGlite;const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const claim=async()=>(await db.query<{id:string}>('select id from claim_storia_development_job()')).rows.map(r=>r.id);
beforeAll(async()=>{db=new PGlite();await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create schema cron;
create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
create function current_org() returns uuid language sql stable as $$select null::uuid$$;
create function is_superadmin() returns boolean language sql stable as $$select false$$;create type app_role as enum('superadmin','agency_admin','agent');create function has_role(uuid,app_role) returns boolean language sql stable as $$select false$$;
create table organizations(id uuid primary key);create table profiles(id uuid primary key,organization_id uuid,is_active boolean);create table properties(id uuid primary key,organization_id uuid,assigned_to uuid,deleted_at timestamptz,status text,for_sale boolean,sale_price numeric,sale_currency text,currency text,for_rent boolean,rent_price numeric,rent_currency text);
create table portal_connections(id uuid primary key,organization_id uuid,portal text,status text,portal_credentials_encrypted text);create table portal_publications(property_id uuid,portal_key text,enabled boolean);create table portal_listings(property_id uuid,portal text,external_id text);create table portal_publish_jobs(status text,contact_update_requested_by uuid);
create function portal_publish_arm() returns void language sql as $$select$$;create function portal_publish_kick() returns void language sql as $$select$$;`);
const sd1=readdirSync('drizzle/migrations').find(f=>f.includes('sd1_storia_development_queue_defer'));if(!sd1)throw new Error('migrația SD1 lipsește');
for(const file of ['0292_ans1_developments.sql','0293_ans1_gallery_and_guards.sql','0294_ans1_batch_summaries.sql','0295_ans2_storia_primary_market.sql','0296_ans2_storia_selection_guards.sql','0297_ans2_storia_cleanup_tracking.sql','0300_ans4_storia_clone_not_move.sql','0301_ans4_storia_clone_public_url.sql',sd1])await db.exec(readFileSync('drizzle/migrations/'+file,'utf8'));
await db.exec(`insert into organizations values('${id(1)}');insert into developments(id,organization_id,name,status) values('${id(30)}','${id(1)}','A','active'),('${id(31)}','${id(1)}','B','active');
insert into storia_development_jobs(id,development_id,organization_id,operation,created_at,not_before) values
('${id(101)}','${id(30)}','${id(1)}','publish',now()-interval '3 hours',now()+interval '10 minutes'),
('${id(102)}','${id(30)}','${id(1)}','withdraw',now()-interval '2 hours',null),
('${id(103)}','${id(31)}','${id(1)}','publish',now()-interval '1 hour',now()-interval '1 minute');`);
});afterAll(async()=>db.close());
it('operația cu not_before în viitor este sărită; se ia următoarea în ordinea created_at',async()=>{expect(await claim()).toEqual([id(102)]);});
it('un singur job running pe ansamblu; not_before trecut este preluat',async()=>{
 expect(await claim()).toEqual([id(103)]);expect(await claim()).toEqual([]);
 expect((await db.query<{n:number}>("select count(*)::int n from storia_development_jobs where status='running' group by development_id")).rows.every(r=>r.n===1)).toBe(true);
});
it('după trecerea lui not_before operația amânată revine la rând',async()=>{
 await db.exec(`update storia_development_jobs set status='done' where status='running';update storia_development_jobs set not_before=now()-interval '1 second' where id='${id(101)}'`);
 expect(await claim()).toEqual([id(101)]);
});
