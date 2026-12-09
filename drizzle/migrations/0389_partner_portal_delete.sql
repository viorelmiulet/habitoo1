CREATE OR REPLACE FUNCTION public.partner_portal_is_builtin(_slug text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
 SELECT _slug = ANY(ARRAY['clickimob','imobli','imobiliaremilitari','locuit','imobiliareplus','imove','bazaruldecase','mvaimobiliare','storia','olx','olx_direct','romimo','publi24','imobiliare_ro','imospot','imo24','imopedia','lacheie','primulanunt','homepitch','vdi','zonata','homedirect','vumsi','ofera','zup','housera','facebook_catalog'])
$$;

CREATE OR REPLACE FUNCTION public.partner_portal_deletion_counts(_slug text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT jsonb_build_object(
  'api_keys',(SELECT count(*) FROM public.portal_index_keys WHERE portal=_slug AND key_type='api'),
  'index_keys',(SELECT count(*) FROM public.portal_index_keys WHERE portal=_slug AND key_type<>'api'),
  'webhooks',(SELECT count(*) FROM public.partner_api_webhooks WHERE portal=_slug),
  'agencies',(SELECT count(DISTINCT organization_id) FROM public.portal_connections WHERE portal=_slug AND activated),
  'listings',(SELECT count(DISTINCT property_id) FROM public.portal_publications WHERE portal_key=_slug AND enabled))
$$;
REVOKE ALL ON FUNCTION public.partner_portal_deletion_counts(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_portal_deletion_counts(text) TO service_role;

CREATE OR REPLACE FUNCTION public.partner_portal_deletion_summary(_slug text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_superadmin() THEN RAISE EXCEPTION 'Acces refuzat.' USING ERRCODE='42501'; END IF;
 IF public.partner_portal_is_builtin(_slug) THEN RAISE EXCEPTION 'Portalurile integrate în cod nu pot fi șterse.' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.dynamic_feed_portals WHERE slug=_slug) THEN RAISE EXCEPTION 'Portalul nu există.' USING ERRCODE='P0002'; END IF;
 RETURN public.partner_portal_deletion_counts(_slug);
END $$;
REVOKE ALL ON FUNCTION public.partner_portal_deletion_summary(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.partner_portal_deletion_summary(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.delete_partner_portal(_slug text, _confirmation text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _portal public.dynamic_feed_portals%ROWTYPE; _counts jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_superadmin() THEN RAISE EXCEPTION 'Acces refuzat.' USING ERRCODE='42501'; END IF;
 IF public.partner_portal_is_builtin(_slug) THEN RAISE EXCEPTION 'Portalurile integrate în cod nu pot fi șterse.' USING ERRCODE='42501'; END IF;
 IF _confirmation IS DISTINCT FROM _slug THEN RAISE EXCEPTION 'Identificatorul tastat nu corespunde portalului.' USING ERRCODE='22023'; END IF;
 -- The row lock blocks concurrent writers of portal-scoped state until this transaction ends.
 SELECT * INTO _portal FROM public.dynamic_feed_portals WHERE slug=_slug FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Portalul nu există.' USING ERRCODE='P0002'; END IF;
 _counts:=public.partner_portal_deletion_counts(_slug);
 PERFORM set_config('habitoo.portal_delete','on',true);

 UPDATE public.portal_index_keys SET status='revoked',revoked_at=now() WHERE portal=_slug AND status<>'revoked';
 DELETE FROM public.portal_index_keys WHERE portal=_slug;
 DELETE FROM public.portal_api_keys WHERE portal=_slug;

 DELETE FROM public.partner_api_webhook_deliveries WHERE portal=_slug;
 DELETE FROM public.partner_api_webhooks WHERE portal=_slug;
 DELETE FROM public.partner_api_events WHERE portal=_slug;
 DELETE FROM public.partner_api_idempotency WHERE portal=_slug;
 DELETE FROM public.partner_api_listing_state WHERE portal=_slug;
 DELETE FROM public.partner_api_agency_state WHERE portal=_slug;
 DELETE FROM public.partner_api_agent_state WHERE portal=_slug;
 DELETE FROM public.partner_api_development_state WHERE portal=_slug;
 DELETE FROM public.partner_api_publications WHERE portal=_slug;
 DELETE FROM public.partner_api_statistics WHERE portal=_slug;
 DELETE FROM public.partner_api_sandbox_data WHERE portal=_slug;
 -- Only the delivery receipts go; the leads they produced stay with their source.
 DELETE FROM public.partner_api_lead_receipts WHERE portal=_slug;

 DELETE FROM public.development_portal_publications WHERE portal=_slug;
 DELETE FROM public.development_portal_selections WHERE portal_key=_slug;
 DELETE FROM public.development_portal_jobs WHERE portal_key=_slug AND finished_at IS NULL;
 UPDATE public.agent_development_permissions a SET allowed_portals=array_remove(a.allowed_portals,_slug)
  WHERE _slug=ANY(a.allowed_portals) AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=a.user_id AND p.organization_id=a.organization_id);

 DELETE FROM public.portal_publish_schedules WHERE portal_key=_slug AND finished_at IS NULL;
 DELETE FROM public.portal_publish_jobs WHERE portal_key=_slug AND finished_at IS NULL;
 DELETE FROM public.portal_bulk_items WHERE portal_key=_slug AND finished_at IS NULL;
 DELETE FROM public.portal_status_withdraw_items WHERE portal_key=_slug AND finished_at IS NULL;
 DELETE FROM public.portal_operation_locks WHERE portal=_slug;
 DELETE FROM public.portal_oauth_states WHERE portal=_slug;

 DELETE FROM public.portal_publications WHERE portal_key=_slug;
 DELETE FROM public.portal_listing_versions WHERE portal=_slug;
 DELETE FROM public.portal_listings WHERE portal=_slug;
 DELETE FROM public.property_portal_texts WHERE portal_key=_slug;
 DELETE FROM public.portal_agent_contacts WHERE portal=_slug;
 DELETE FROM public.portal_agent_links WHERE portal=_slug;
 DELETE FROM public.agent_portal_preferences WHERE portal_key=_slug;
 DELETE FROM public.portal_slot_allocations WHERE portal_key=_slug;
 DELETE FROM public.portal_slot_limits WHERE portal_key=_slug;
 DELETE FROM public.portal_activation_requests WHERE portal=_slug;
 DELETE FROM public.portal_index_state WHERE portal=_slug;
 DELETE FROM public.portal_connections WHERE portal=_slug;

 DELETE FROM public.dynamic_feed_portals WHERE slug=_slug;

 INSERT INTO public.audit_logs(actor_id,action,entity,old_values,new_values,created_by)
 VALUES(auth.uid(),'partner_portal_deleted','dynamic_feed_portals',
  jsonb_build_object('slug',_portal.slug,'display_name',_portal.display_name,'website',_portal.website,'logo_path',_portal.logo_path,'active',_portal.active,'show_public',_portal.show_public,'integration_mode',_portal.integration_mode,'created_at',_portal.created_at),
  jsonb_build_object('deleted',_counts,'deleted_at',now()),auth.uid());
 RETURN _counts||jsonb_build_object('slug',_portal.slug,'display_name',_portal.display_name,'logo_path',_portal.logo_path);
END $$;
REVOKE ALL ON FUNCTION public.delete_partner_portal(text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_partner_portal(text,text) TO authenticated, service_role;

-- Same body as before, plus the first line: removing a portal drops its selections without queueing portal work.
CREATE OR REPLACE FUNCTION public.development_portal_selection_changed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE did uuid; key text; active boolean; org uuid; ids uuid[]; BEGIN
 IF TG_OP='DELETE' AND current_setting('habitoo.portal_delete',true)='on' AND NOT EXISTS(SELECT 1 FROM public.dynamic_feed_portals WHERE slug=OLD.portal_key AND xmin::text<>txid_current()::text) AND public.is_superadmin() THEN RETURN OLD; END IF;
 IF TG_OP='UPDATE' AND NEW.enabled=OLD.enabled THEN RETURN NEW;END IF;
 IF TG_OP='DELETE' THEN did:=OLD.development_id;key:=OLD.portal_key;active:=false; ELSE did:=NEW.development_id;key:=NEW.portal_key;active:=NEW.enabled;END IF;
 IF auth.uid() IS NULL OR NOT public.can_access_development(did,true) THEN RAISE EXCEPTION 'Nu ai drepturi să editezi acest ansamblu.' USING ERRCODE='42501';END IF;
 SELECT organization_id INTO org FROM public.developments WHERE id=did FOR UPDATE;
 IF TG_OP<>'DELETE' AND EXISTS(SELECT 1 FROM public.development_portal_jobs j WHERE j.development_id=did AND j.status='queued' AND j.requested_by=auth.uid() AND j.batch_transaction=pg_current_xact_id()::text AND j.changes @> jsonb_build_array(jsonb_build_object('portal_key',key,'enabled',active))) THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.development_portal_jobs WHERE development_id=did AND status IN ('queued','running')) OR EXISTS(SELECT 1 FROM public.development_clone_jobs WHERE development_id=did AND operation<>'clone' AND status IN ('queued','running')) THEN RAISE EXCEPTION 'O operație este deja în curs pentru acest ansamblu.';END IF;
 SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]) INTO ids FROM public.properties WHERE development_id=did AND organization_id=org AND deleted_at IS NULL;
 INSERT INTO public.development_portal_jobs(organization_id,development_id,portal_key,enabled,requested_by,property_ids,total) VALUES(org,did,key,active,auth.uid(),ids,cardinality(ids));
 IF key='storia' AND current_setting('habitoo.storia_selection',true) IS DISTINCT FROM 'on' THEN PERFORM public.request_storia_development(did,NOT active);END IF;
 PERFORM public.partner_api_enqueue_sync(ARRAY[org]);PERFORM public.development_clone_kick();RETURN coalesce(NEW,OLD);END $function$;