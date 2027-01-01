-- SEC1 — funcțiile SECURITY DEFINER interne nu mai pot fi executate de anon sau prin PUBLIC.
-- REVOKE de la anon/authenticated nu ajunge: PUBLIC îi include pe amândoi, deci se retrage și de la PUBLIC.
-- Se schimbă numai drepturi. Nicio funcție nu este apelată și nicio dată nu este atinsă.

-- 1) Inboxul din SuperAdmin: numai serverul (service_role).
REVOKE ALL ON FUNCTION public.mail_thread_search(uuid, text, integer, integer, text, timestamptz, timestamptz, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mail_thread_search(uuid, text, integer, integer, text, timestamptz, timestamptz, boolean, boolean) TO service_role;
REVOKE ALL ON FUNCTION public.mail_thread_search_count(uuid, text, text, timestamptz, timestamptz, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mail_thread_search_count(uuid, text, text, timestamptz, timestamptz, boolean, boolean) TO service_role;

-- 2) Restul, după nume (toate variantele de argumente); o funcție care lipsește este sărită.
DO $sec1$
DECLARE
 r record;
 -- Interne, de cron și de coadă: numai service_role și proprietarul.
 internal text[] := ARRAY[
  'mail_thread_search', 'mail_thread_search_count',
  'purge_old_listings', 'purge_expired_portal_messages', 'subscription_enforce_daily', 'prospect_import_to_crm',
  'collector_arm', 'collector_tick', 'claim_collector_source', 'release_collector_source',
  'lacheie_resend_arm', 'lacheie_resend_tick', 'claim_lacheie_resend_job', 'release_lacheie_resend_job',
  'portal_slot_withdraw_arm', 'portal_slot_withdraw_tick', 'claim_portal_slot_withdraw_job', 'release_portal_slot_withdraw_job',
  'promotion_withdraw_arm', 'promotion_withdraw_tick', 'claim_promotion_withdraw_job', 'release_promotion_withdraw_job',
  'ai_credit_limit', 'ai_credit_used', 'next_contract_number'];
 -- Apelate de un utilizator conectat (browser, server cu drepturile lui, funcții care rulează cu drepturile apelantului).
 signed_in text[] := ARRAY[
  'next_property_reference', 'impersonation_expire_stale',
  'impersonation_request_create', 'impersonation_respond', 'impersonation_revoke', 'impersonation_set_approve_token', 'impersonation_target',
  'delete_development', 'development_summaries', 'development_unit_summary', 'request_storia_development',
  'save_contract_number_series', 'set_organization_subscription', 'submit_agency_registration_request'];
BEGIN
 FOR r IN
  SELECT p.oid::regprocedure::text AS sig, p.proname::text AS name, (p.prorettype = 'trigger'::regtype) AS is_trigger
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prosecdef AND p.prokind = 'f'
 LOOP
  IF r.name = ANY (internal) THEN
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
   EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  ELSIF r.name = ANY (signed_in) THEN
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
   EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
  ELSIF r.is_trigger THEN
   -- Un trigger pornește fără verificarea dreptului EXECUTE al celui care scrie; apelul direct nu are niciun rost.
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
  END IF;
 END LOOP;
END $sec1$;

-- 3) Funcțiile viitoare nu mai pornesc deschise. PostgreSQL nu poate retrage dreptul implicit al lui PUBLIC numai
--    pentru o schemă, așa că se retrage pentru funcțiile create de rolul migrațiilor; în schema public se retrage
--    și dreptul implicit dat direct lui anon. authenticated și service_role îl păstrează.
DO $sec1$
BEGIN
 ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
 ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;
EXCEPTION WHEN insufficient_privilege OR undefined_object THEN
 RAISE NOTICE 'SEC1: drepturile implicite nu au putut fi schimbate: %', SQLERRM;
END $sec1$;