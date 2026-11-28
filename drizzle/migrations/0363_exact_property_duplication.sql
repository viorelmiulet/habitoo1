CREATE OR REPLACE FUNCTION public.properties_auto_collaboration()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o record;
BEGIN
  IF current_setting('app.property_clone',true)='on' THEN RETURN NEW; END IF;
  IF NEW.collaboration IS TRUE OR NEW.collaboration_opted_out IS TRUE THEN RETURN NEW; END IF;
  SELECT collaboration_enabled, collaboration_auto_enabled, collab_default_commission_percent
    INTO o FROM public.organizations WHERE id=NEW.organization_id;
  IF o IS NULL OR o.collaboration_enabled IS NOT TRUE OR o.collaboration_auto_enabled IS NOT TRUE THEN RETURN NEW; END IF;
  NEW.collaboration:=true;
  NEW.collab_commission_percent:=COALESCE(NEW.collab_commission_percent,o.collab_default_commission_percent,0);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.properties_auto_collaboration_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF current_setting('app.property_clone',true)='on' THEN RETURN NEW; END IF;
  IF NEW.collaboration IS TRUE THEN
    INSERT INTO public.audit_logs(organization_id,actor_id,action,entity,entity_id,new_values)
    VALUES(NEW.organization_id,COALESCE(auth.uid(),NEW.created_by),'collaboration.auto_enabled','properties',NEW.id,
      jsonb_build_object('source','property_created','count',1,'commission_percent',NEW.collab_commission_percent));
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.agency_site_default_selection()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF current_setting('app.property_clone',true)='on' THEN RETURN NEW; END IF;
  IF EXISTS(SELECT 1 FROM public.agency_site_portals s WHERE s.organization_id=NEW.organization_id AND s.active) THEN
    INSERT INTO public.portal_publications(organization_id,property_id,portal_key,enabled,status,created_by)
    SELECT NEW.organization_id,NEW.id,'agency_site',true,'synced',NEW.created_by
    WHERE NOT EXISTS(SELECT 1 FROM public.portal_publications pp WHERE pp.property_id=NEW.id AND pp.portal_key='agency_site');
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.partner_api_enqueue_from_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _org uuid;
BEGIN
  IF current_setting('app.property_clone',true)='on' THEN RETURN NULL; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.dynamic_feed_portals WHERE active AND integration_mode IN('api','both')) THEN RETURN NULL; END IF;
  _org:=COALESCE(to_jsonb(NEW)->>'organization_id',to_jsonb(OLD)->>'organization_id')::uuid;
  IF _org IS NOT NULL THEN
    INSERT INTO public.partner_api_sync_queue(organization_id) VALUES(_org)
    ON CONFLICT(organization_id) DO UPDATE SET requested_at=LEAST(partner_api_sync_queue.requested_at,now());
  END IF;
  IF TG_OP='UPDATE' AND (to_jsonb(OLD)->>'organization_id') IS DISTINCT FROM(to_jsonb(NEW)->>'organization_id') AND (to_jsonb(OLD)->>'organization_id') IS NOT NULL THEN
    INSERT INTO public.partner_api_sync_queue(organization_id) VALUES((to_jsonb(OLD)->>'organization_id')::uuid) ON CONFLICT(organization_id) DO NOTHING;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.duplicate_property_exact(
  _source_id uuid,
  _property jsonb,
  _images jsonb,
  _documents jsonb,
  _portal_texts jsonb,
  _owner_report_settings jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE
  _source public.properties%rowtype;
  _new_id uuid;
  _reference text;
BEGIN
  SELECT * INTO _source FROM public.properties WHERE id=_source_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Proprietatea nu există sau nu îți este asignată.'; END IF;
  _new_id:=(_property->>'id')::uuid;
  _reference:=_property->>'reference';
  IF _new_id IS NULL OR _property->>'organization_id' IS DISTINCT FROM _source.organization_id::text THEN
    RAISE EXCEPTION 'Datele clonei nu corespund proprietății sursă.';
  END IF;
  _property:=_property||jsonb_build_object('created_by',auth.uid(),'updated_by',auth.uid());
  SET LOCAL app.property_clone='on';
  INSERT INTO public.properties SELECT (jsonb_populate_record(null::public.properties,_property)).*;
  INSERT INTO public.property_images SELECT (jsonb_populate_record(null::public.property_images,value)).* FROM jsonb_array_elements(_images);
  INSERT INTO public.documents SELECT (jsonb_populate_record(null::public.documents,value)).* FROM jsonb_array_elements(_documents);
  INSERT INTO public.property_portal_texts SELECT (jsonb_populate_record(null::public.property_portal_texts,value)).* FROM jsonb_array_elements(_portal_texts);
  IF _owner_report_settings IS NOT NULL AND _owner_report_settings<>'null'::jsonb THEN
    INSERT INTO public.owner_report_settings SELECT (jsonb_populate_record(null::public.owner_report_settings,_owner_report_settings)).*;
  END IF;
  -- Nicio selecție sau stare externă nu rămâne pe clonă, nici dintr-un default automat.
  DELETE FROM public.portal_publications WHERE property_id=_new_id;
  DELETE FROM public.portal_listings WHERE property_id=_new_id;
  DELETE FROM public.partner_api_publications WHERE property_id=_new_id;
  INSERT INTO public.audit_logs(organization_id,actor_id,action,entity,entity_id,new_values,created_by)
  VALUES(_source.organization_id,auth.uid(),'property_duplicated','property',_source.id,
    jsonb_build_object('newId',_new_id,'reference',_reference,'imagesCopied',jsonb_array_length(_images),'documentsCopied',jsonb_array_length(_documents)),auth.uid());
  RETURN jsonb_build_object('id',_new_id,'reference',_reference);
END $$;

REVOKE ALL ON FUNCTION public.duplicate_property_exact(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.duplicate_property_exact(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) TO authenticated,service_role;