-- Regulile reale din baza de date (11 dec 2026): activarea automată în Colaborare și selecția implicită a site-ului agenției.
CREATE OR REPLACE FUNCTION public.agency_site_default_selection()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('app.property_clone',true)='on' THEN RETURN NEW; END IF;
  IF EXISTS(SELECT 1 FROM public.agency_site_portals s WHERE s.organization_id=NEW.organization_id AND s.active) THEN
    INSERT INTO public.portal_publications(organization_id,property_id,portal_key,enabled,status,created_by)
    SELECT NEW.organization_id,NEW.id,'agency_site',true,'synced',NEW.created_by
    WHERE NOT EXISTS(SELECT 1 FROM public.portal_publications pp WHERE pp.property_id=NEW.id AND pp.portal_key='agency_site');
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.collaboration_auto_activate(_org uuid, _actor uuid, _source text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer; o record;
BEGIN
  SELECT collaboration_enabled, collab_default_commission_percent INTO o FROM public.organizations WHERE id = _org;
  IF o IS NULL OR o.collaboration_enabled IS NOT TRUE THEN RETURN 0; END IF;
  UPDATE public.properties SET collaboration = true,
    collab_commission_percent = COALESCE(collab_commission_percent, o.collab_default_commission_percent, 0)
  WHERE organization_id = _org AND status = 'active' AND deleted_at IS NULL
    AND collaboration = false AND collaboration_opted_out = false;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
    VALUES (_org, _actor, 'collaboration.auto_enabled', 'organizations', _org,
      jsonb_build_object('source', _source, 'count', n));
  END IF;
  RETURN n;
END $function$
;
CREATE OR REPLACE FUNCTION public.properties_auto_collaboration()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
END $function$
;
CREATE OR REPLACE FUNCTION public.properties_auto_collaboration_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('app.property_clone',true)='on' THEN RETURN NEW; END IF;
  IF NEW.collaboration IS TRUE THEN
    INSERT INTO public.audit_logs(organization_id,actor_id,action,entity,entity_id,new_values)
    VALUES(NEW.organization_id,COALESCE(auth.uid(),NEW.created_by),'collaboration.auto_enabled','properties',NEW.id,
      jsonb_build_object('source','property_created','count',1,'commission_percent',NEW.collab_commission_percent));
  END IF;
  RETURN NEW;
END $function$
;
