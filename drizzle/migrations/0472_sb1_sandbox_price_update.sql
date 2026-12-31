CREATE OR REPLACE FUNCTION public.partner_api_sandbox_simulate(_portal text, _action text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _org uuid:='a7b50000-0000-4000-8000-000000000001'; _id uuid; _payload jsonb; _seq bigint; _type text; _entity text;
 _old numeric; _base numeric; _new numeric; _extra jsonb:='{}'::jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('partner-sandbox:'||_portal,0));
 IF NOT EXISTS(SELECT 1 FROM partner_api_agency_state s JOIN organizations o ON o.id=s.organization_id JOIN partner_api_test_agencies t ON t.organization_id=o.id WHERE s.portal=_portal AND s.organization_id=_org AND s.active AND o.is_demo) THEN RETURN jsonb_build_object('not_found',true); END IF;
 IF _action='agent_update' THEN
  SELECT agent_id,payload INTO _id,_payload FROM partner_api_agent_state WHERE portal=_portal AND organization_id=_org ORDER BY agent_id LIMIT 1 FOR UPDATE;
  IF _id IS NULL THEN RETURN jsonb_build_object('not_found',true); END IF;
  _payload:=jsonb_set(_payload,'{position}',to_jsonb('Agent Demo — actualizat '||to_char(clock_timestamp(),'HH24:MI:SS.MS')));
  UPDATE partner_api_agent_state SET payload=_payload,updated_at=now() WHERE portal=_portal AND agent_id=_id;
  _type:='agent.updated'; _entity:='agent';
 ELSIF _action IN ('development_update','development_withdraw') THEN
  SELECT development_id,payload INTO _id,_payload FROM partner_api_development_state WHERE portal=_portal AND organization_id=_org AND visible ORDER BY development_id LIMIT 1 FOR UPDATE;
  IF _id IS NULL THEN RETURN jsonb_build_object('not_found',true); END IF;
  IF _action='development_withdraw' THEN
   UPDATE partner_api_development_state SET visible=false,payload=jsonb_build_object('id',_id,'agency_id',_org),withdrawn_at=now(),updated_at=now() WHERE portal=_portal AND development_id=_id;
   UPDATE partner_api_listing_state SET development_id=NULL WHERE portal=_portal AND organization_id=_org AND development_id=_id;
   _type:='development.withdrawn';
  ELSE
   _payload:=jsonb_set(_payload,'{name}',to_jsonb('[Test] Ansamblu actualizat '||to_char(clock_timestamp(),'HH24:MI:SS.MS')));
   UPDATE partner_api_development_state SET payload=_payload,updated_at=now() WHERE portal=_portal AND development_id=_id;
   _type:='development.upserted';
  END IF;
  _entity:='development';
 ELSIF _action IN ('listing_update','listing_price_update','listing_withdraw','listing_create') THEN
  SELECT property_id,payload INTO _id,_payload FROM partner_api_listing_state WHERE portal=_portal AND organization_id=_org AND visible ORDER BY property_id LIMIT 1 FOR UPDATE;
  IF _id IS NULL THEN SELECT id,payload INTO _id,_payload FROM partner_api_sandbox_templates WHERE kind='listing' ORDER BY id LIMIT 1; END IF;
  IF _action='listing_create' THEN
   _id:=gen_random_uuid(); _payload:=_payload||jsonb_build_object('id',_id,'reference','TEST-'||left(_id::text,8),'title','[Test] Anunț demo nou','created_at',now(),'status','active');
   INSERT INTO partner_api_listing_state(portal,property_id,organization_id,agent_id,content_hash,visible,payload) VALUES(_portal,_id,_org,(_payload->>'agent_id')::uuid,'sandbox',true,_payload);
  ELSIF _action='listing_withdraw' THEN
   IF NOT EXISTS(SELECT 1 FROM partner_api_listing_state WHERE portal=_portal AND property_id=_id AND visible) THEN RETURN jsonb_build_object('not_found',true); END IF;
   _payload:=jsonb_build_object('id',_id,'reference',_payload->>'reference','agency_id',_org,'agent_id',_payload->>'agent_id','status','withdrawn');
   UPDATE partner_api_listing_state SET visible=false,payload=_payload,withdrawn_at=now(),updated_at=now(),development_id=NULL WHERE portal=_portal AND property_id=_id;
  ELSIF _action='listing_price_update' THEN
   IF NOT EXISTS(SELECT 1 FROM partner_api_listing_state WHERE portal=_portal AND property_id=_id AND visible) THEN RETURN jsonb_build_object('not_found',true); END IF;
   IF jsonb_typeof(_payload#>'{offers,0}') IS DISTINCT FROM 'object' THEN RETURN jsonb_build_object('not_found',true); END IF;
   -- SB1: two values per listing, so every call is a real change: the template price and one 5% lower.
   _old:=CASE WHEN jsonb_typeof(_payload#>'{offers,0,price}')='number' THEN (_payload#>>'{offers,0,price}')::numeric END;
   SELECT (t.payload#>>'{offers,0,price}')::numeric INTO _base FROM partner_api_sandbox_templates t WHERE t.kind='listing' AND t.id=_id AND jsonb_typeof(t.payload#>'{offers,0,price}')='number';
   IF _base IS NULL AND _old IS NOT NULL THEN
    -- A listing made by listing_create copies a template: find the one it came from by its price in either state.
    SELECT p INTO _base FROM (SELECT t.id,(t.payload#>>'{offers,0,price}')::numeric p FROM partner_api_sandbox_templates t WHERE t.kind='listing' AND jsonb_typeof(t.payload#>'{offers,0,price}')='number') x
     WHERE x.p=_old OR round(x.p*0.95)=_old ORDER BY x.id LIMIT 1;
   END IF;
   _base:=COALESCE(_base,_old,100000);
   _new:=CASE WHEN _old IS NOT DISTINCT FROM _base THEN CASE WHEN round(_base*0.95)<>_base THEN round(_base*0.95) ELSE _base+1 END ELSE _base END;
   _payload:=jsonb_set(jsonb_set(_payload,'{offers,0,price}',to_jsonb(_new)),'{updated_at}',to_jsonb(now()));
   UPDATE partner_api_listing_state SET payload=_payload,updated_at=now() WHERE portal=_portal AND property_id=_id;
   _extra:=jsonb_build_object('previous_price',_old,'new_price',_new,'currency',_payload#>'{offers,0,currency}');
  ELSE
   IF NOT EXISTS(SELECT 1 FROM partner_api_listing_state WHERE portal=_portal AND property_id=_id AND visible) THEN RETURN jsonb_build_object('not_found',true); END IF;
   _payload:=jsonb_set(jsonb_set(_payload,'{title}',to_jsonb('[Test] Anunț actualizat '||to_char(clock_timestamp(),'HH24:MI:SS.MS'))),'{updated_at}',to_jsonb(now()));
   UPDATE partner_api_listing_state SET payload=_payload,updated_at=now() WHERE portal=_portal AND property_id=_id;
  END IF;
  _type:=CASE WHEN _action='listing_withdraw' THEN 'listing.withdrawn' ELSE 'listing.upserted' END; _entity:='listing';
 ELSE RAISE EXCEPTION 'Invalid action'; END IF;
 INSERT INTO partner_api_events(portal,type,entity_type,entity_id,organization_id) VALUES(_portal,_type,_entity,_id,_org) RETURNING seq INTO _seq;
 RETURN jsonb_build_object('id',_id,'type',_type,'seq',_seq,'agency_id',_org)||_extra;
END $$;