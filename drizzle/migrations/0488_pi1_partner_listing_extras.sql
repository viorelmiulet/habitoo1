-- PI1: opt-in listing extras (location.sector, land_type, land_classification) kept outside payload and content_hash,
-- so responses without `include` and existing hashes stay byte-identical.
ALTER TABLE public.partner_api_listing_state ADD COLUMN IF NOT EXISTS extras jsonb;
ALTER TABLE public.partner_api_sandbox_templates ADD COLUMN IF NOT EXISTS extras jsonb;

CREATE OR REPLACE FUNCTION public.partner_api_apply_sync(_portal text, _agencies jsonb, _listings jsonb, _agents jsonb, _developments jsonb DEFAULT '[]'::jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a record; l record; g record; d record;
BEGIN
  FOR a IN SELECT * FROM jsonb_to_recordset(COALESCE(_agencies,'[]')) AS x(organization_id uuid, active boolean) WHERE x.active LOOP
    INSERT INTO public.partner_api_agency_state (portal, organization_id, active, activated_at, updated_at)
    VALUES (_portal, a.organization_id, true, now(), now())
    ON CONFLICT (portal, organization_id) DO UPDATE SET active = true, activated_at = now(), deactivated_at = NULL, updated_at = now();
    INSERT INTO public.partner_api_events (portal, type, entity_type, entity_id, organization_id) VALUES (_portal, 'agency.activated', 'agency', a.organization_id, a.organization_id);
  END LOOP;
  FOR l IN SELECT * FROM jsonb_to_recordset(COALESCE(_listings,'[]')) AS x(property_id uuid, organization_id uuid, agent_id uuid, content_hash text, visible boolean, payload jsonb, development_id uuid, extras jsonb) LOOP
    IF NOT l.visible AND NOT EXISTS (SELECT 1 FROM public.partner_api_listing_state s WHERE s.portal = _portal AND s.property_id = l.property_id AND s.visible) THEN
      CONTINUE;
    END IF;
    INSERT INTO public.partner_api_listing_state (portal, property_id, organization_id, agent_id, content_hash, visible, payload, first_visible_at, updated_at, withdrawn_at, development_id, extras)
    VALUES (_portal, l.property_id, l.organization_id, l.agent_id, l.content_hash, l.visible, l.payload, now(), now(), CASE WHEN l.visible THEN NULL ELSE now() END, l.development_id,
      CASE WHEN l.visible AND jsonb_typeof(l.extras) = 'object' THEN l.extras END)
    ON CONFLICT (portal, property_id) DO UPDATE SET organization_id = EXCLUDED.organization_id, agent_id = EXCLUDED.agent_id,
      content_hash = EXCLUDED.content_hash, visible = EXCLUDED.visible, payload = EXCLUDED.payload, updated_at = now(),
      withdrawn_at = CASE WHEN EXCLUDED.visible THEN NULL ELSE now() END, development_id = EXCLUDED.development_id, extras = EXCLUDED.extras;
    INSERT INTO public.partner_api_events (portal, type, entity_type, entity_id, organization_id)
    VALUES (_portal, CASE WHEN l.visible THEN 'listing.upserted' ELSE 'listing.withdrawn' END, 'listing', l.property_id, l.organization_id);
  END LOOP;
  FOR g IN SELECT * FROM jsonb_to_recordset(COALESCE(_agents,'[]')) AS x(agent_id uuid, organization_id uuid, content_hash text, payload jsonb, deleted boolean) LOOP
    IF g.deleted THEN
      DELETE FROM public.partner_api_agent_state WHERE portal = _portal AND agent_id = g.agent_id;
    ELSE
      INSERT INTO public.partner_api_agent_state (portal, agent_id, organization_id, content_hash, payload, updated_at)
      VALUES (_portal, g.agent_id, g.organization_id, g.content_hash, g.payload, now())
      ON CONFLICT (portal, agent_id) DO UPDATE SET organization_id = EXCLUDED.organization_id, content_hash = EXCLUDED.content_hash, payload = EXCLUDED.payload, updated_at = now();
    END IF;
    INSERT INTO public.partner_api_events (portal, type, entity_type, entity_id, organization_id) VALUES (_portal, 'agent.updated', 'agent', g.agent_id, g.organization_id);
  END LOOP;
  FOR d IN SELECT * FROM jsonb_to_recordset(COALESCE(_developments,'[]')) AS x(development_id uuid, organization_id uuid, content_hash text, visible boolean, payload jsonb) LOOP
    IF NOT d.visible AND NOT EXISTS (SELECT 1 FROM public.partner_api_development_state s WHERE s.portal = _portal AND s.development_id = d.development_id AND s.visible) THEN
      CONTINUE;
    END IF;
    INSERT INTO public.partner_api_development_state (portal, development_id, organization_id, content_hash, visible, payload, updated_at, withdrawn_at)
    VALUES (_portal, d.development_id, d.organization_id, d.content_hash, d.visible, d.payload, now(), CASE WHEN d.visible THEN NULL ELSE now() END)
    ON CONFLICT (portal, development_id) DO UPDATE SET organization_id = EXCLUDED.organization_id, content_hash = EXCLUDED.content_hash,
      visible = EXCLUDED.visible, payload = EXCLUDED.payload, updated_at = now(), withdrawn_at = CASE WHEN EXCLUDED.visible THEN NULL ELSE now() END;
    INSERT INTO public.partner_api_events (portal, type, entity_type, entity_id, organization_id)
    VALUES (_portal, CASE WHEN d.visible THEN 'development.upserted' ELSE 'development.withdrawn' END, 'development', d.development_id, d.organization_id);
  END LOOP;
  FOR a IN SELECT * FROM jsonb_to_recordset(COALESCE(_agencies,'[]')) AS x(organization_id uuid, active boolean) WHERE NOT x.active LOOP
    UPDATE public.partner_api_agency_state SET active = false, deactivated_at = now(), updated_at = now() WHERE portal = _portal AND organization_id = a.organization_id;
    IF FOUND THEN
      INSERT INTO public.partner_api_events (portal, type, entity_type, entity_id, organization_id) VALUES (_portal, 'agency.deactivated', 'agency', a.organization_id, a.organization_id);
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.partner_api_apply_sync(text,jsonb,jsonb,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_api_apply_sync(text,jsonb,jsonb,jsonb,jsonb) TO service_role;

-- First fill for unchanged listings: no event, no updated_at change, never overwrites stored extras.
CREATE OR REPLACE FUNCTION public.partner_api_backfill_listing_extras(_portal text, _org uuid, _rows jsonb)
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH u AS (
    UPDATE public.partner_api_listing_state s SET extras = x.extras
    FROM jsonb_to_recordset(COALESCE(_rows,'[]')) AS x(property_id uuid, extras jsonb)
    WHERE s.portal = _portal AND s.organization_id = _org AND s.property_id = x.property_id
      AND s.visible AND s.extras IS NULL AND jsonb_typeof(x.extras) = 'object'
    RETURNING 1)
  SELECT count(*)::integer FROM u;
$$;
REVOKE ALL ON FUNCTION public.partner_api_backfill_listing_extras(text,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_api_backfill_listing_extras(text,uuid,jsonb) TO service_role;

-- Sandbox only: fictitious company data and extras for the twelve templates.
UPDATE public.organizations SET cui = 'RO00000000', legal_name = 'Agenția Demo Habitoo — FICTIV'
WHERE id = 'a7b50000-0000-4000-8000-000000000001' AND is_demo;

UPDATE public.partner_api_sandbox_templates t SET extras = jsonb_build_object('sector', x.sector, 'land_type', x.land_type, 'land_classification', x.land_classification)
FROM (VALUES
  ('a7b50000-0000-4000-8000-000000000100'::uuid, 1, NULL::text, NULL::text),
  ('a7b50000-0000-4000-8000-000000000101', 3, NULL, NULL),
  ('a7b50000-0000-4000-8000-000000000102', NULL, NULL, NULL),
  ('a7b50000-0000-4000-8000-000000000103', 6, 'construibil', 'intravilan'),
  ('a7b50000-0000-4000-8000-000000000104', NULL, NULL, NULL),
  ('a7b50000-0000-4000-8000-000000000105', NULL, NULL, NULL),
  ('a7b50000-0000-4000-8000-000000000106', NULL, NULL, NULL),
  ('a7b50000-0000-4000-8000-000000000107', NULL, NULL, NULL),
  ('a7b50000-0000-4000-8000-000000000108', NULL, 'agricol', 'extravilan'),
  ('a7b50000-0000-4000-8000-000000000109', NULL, NULL, NULL),
  ('a7b50000-0000-4000-8000-000000000110', NULL, NULL, NULL),
  ('a7b50000-0000-4000-8000-000000000111', NULL, NULL, NULL)
) AS x(id, sector, land_type, land_classification)
WHERE t.kind = 'listing' AND t.id = x.id;

-- Current sandbox state gets the same extras silently (no events, updated_at untouched).
UPDATE public.partner_api_listing_state s SET extras = t.extras
FROM public.partner_api_sandbox_templates t
WHERE t.kind = 'listing' AND t.id = s.property_id AND s.organization_id = 'a7b50000-0000-4000-8000-000000000001' AND s.visible;

CREATE OR REPLACE FUNCTION public.partner_api_sandbox_reset(_portal text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _org uuid:='a7b50000-0000-4000-8000-000000000001'; l record; a record; dv record;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('partner-sandbox:'||_portal,0));
 IF NOT EXISTS(SELECT 1 FROM dynamic_feed_portals WHERE slug=_portal AND active AND integration_mode IN ('api','both')) THEN RETURN jsonb_build_object('not_found',true); END IF;
 IF NOT EXISTS(SELECT 1 FROM organizations o JOIN partner_api_test_agencies t ON t.organization_id=o.id WHERE o.id=_org AND o.is_demo) THEN RAISE EXCEPTION 'Sandbox not provisioned'; END IF;
 IF (SELECT count(*) FROM partner_api_sandbox_templates WHERE kind='listing')<>12 OR (SELECT count(*) FROM partner_api_sandbox_templates WHERE kind='agent')<>2 THEN RAISE EXCEPTION 'Sandbox templates incomplete'; END IF;
 FOR l IN SELECT property_id FROM partner_api_listing_state s WHERE s.portal=_portal AND s.organization_id=_org AND s.visible AND NOT EXISTS(SELECT 1 FROM partner_api_sandbox_templates t WHERE t.kind='listing' AND t.id=s.property_id) LOOP
  UPDATE partner_api_listing_state SET visible=false,withdrawn_at=now(),updated_at=now(),development_id=NULL,extras=NULL,payload=jsonb_build_object('id',l.property_id,'agency_id',_org,'status','withdrawn') WHERE portal=_portal AND property_id=l.property_id;
  INSERT INTO partner_api_events(portal,type,entity_type,entity_id,organization_id) VALUES(_portal,'listing.withdrawn','listing',l.property_id,_org);
 END LOOP;
 FOR dv IN SELECT development_id FROM partner_api_development_state s WHERE s.portal=_portal AND s.organization_id=_org AND s.visible AND NOT EXISTS(SELECT 1 FROM partner_api_sandbox_templates t WHERE t.kind='development' AND t.id=s.development_id) LOOP
  UPDATE partner_api_development_state SET visible=false,withdrawn_at=now(),updated_at=now(),payload=jsonb_build_object('id',dv.development_id,'agency_id',_org) WHERE portal=_portal AND development_id=dv.development_id;
  INSERT INTO partner_api_events(portal,type,entity_type,entity_id,organization_id) VALUES(_portal,'development.withdrawn','development',dv.development_id,_org);
 END LOOP;
 DELETE FROM partner_api_sandbox_data WHERE portal=_portal;
 INSERT INTO partner_api_agency_state(portal,organization_id,active,activated_at) VALUES(_portal,_org,true,now()) ON CONFLICT(portal,organization_id) DO UPDATE SET active=true,deactivated_at=NULL,updated_at=now();
 -- PI1: the fictitious company data is part of the restored sandbox.
 UPDATE organizations SET cui='RO00000000',legal_name='Agenția Demo Habitoo — FICTIV' WHERE id=_org AND is_demo AND (cui IS DISTINCT FROM 'RO00000000' OR legal_name IS DISTINCT FROM 'Agenția Demo Habitoo — FICTIV');
 FOR l IN SELECT id,payload,extras FROM partner_api_sandbox_templates WHERE kind='listing' ORDER BY id LOOP
  INSERT INTO partner_api_listing_state(portal,property_id,organization_id,agent_id,content_hash,visible,payload,development_id,extras)
  VALUES(_portal,l.id,_org,(l.payload->>'agent_id')::uuid,'sandbox',true,l.payload,(SELECT t.id FROM partner_api_sandbox_templates t WHERE t.kind='development' AND t.payload->'listing_ids' ? l.id::text LIMIT 1),l.extras)
  ON CONFLICT(portal,property_id) DO UPDATE SET agent_id=excluded.agent_id,visible=true,payload=excluded.payload,content_hash='sandbox',withdrawn_at=NULL,updated_at=now(),development_id=excluded.development_id,extras=excluded.extras;
  INSERT INTO partner_api_events(portal,type,entity_type,entity_id,organization_id) VALUES(_portal,'listing.upserted','listing',l.id,_org);
 END LOOP;
 DELETE FROM partner_api_agent_state WHERE portal=_portal AND organization_id=_org;
 FOR a IN SELECT id,payload FROM partner_api_sandbox_templates WHERE kind='agent' ORDER BY id LOOP
  INSERT INTO partner_api_agent_state(portal,agent_id,organization_id,content_hash,payload) VALUES(_portal,a.id,_org,'sandbox',a.payload);
  INSERT INTO partner_api_events(portal,type,entity_type,entity_id,organization_id) VALUES(_portal,'agent.updated','agent',a.id,_org);
 END LOOP;
 FOR dv IN SELECT id,payload FROM partner_api_sandbox_templates WHERE kind='development' ORDER BY id LOOP
  INSERT INTO partner_api_development_state(portal,development_id,organization_id,content_hash,visible,payload) VALUES(_portal,dv.id,_org,'sandbox',true,dv.payload)
  ON CONFLICT(portal,development_id) DO UPDATE SET visible=true,payload=excluded.payload,content_hash='sandbox',withdrawn_at=NULL,updated_at=now();
  INSERT INTO partner_api_events(portal,type,entity_type,entity_id,organization_id) VALUES(_portal,'development.upserted','development',dv.id,_org);
 END LOOP;
 RETURN jsonb_build_object('reset',true,'listings',12,'agents',2,'agency_id',_org);
END $$;
REVOKE ALL ON FUNCTION public.partner_api_sandbox_reset(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_api_sandbox_reset(text) TO service_role;