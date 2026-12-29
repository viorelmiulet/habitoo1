-- CT1: ștergerea definitivă a contactelor, numai de administratorul agenției, prin RPC.

-- 1. Trimiterile de oferte nu mai blochează ștergerea: legătura devine goală, restul rândului rămâne.
ALTER TABLE public.offer_client_deliveries DROP CONSTRAINT IF EXISTS offer_client_deliveries_contact_id_fkey;
ALTER TABLE public.offer_client_deliveries
  ADD CONSTRAINT offer_client_deliveries_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.guard_offer_client_delivery_scope()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
 -- CT1: la ștergerea contactului se golește numai legătura cu el; destinatarul, canalul și restul istoricului rămân.
 IF TG_OP='UPDATE' AND coalesce(current_setting('habitoo.contact_delete', true), '') = 'on'
    AND NEW.contact_id IS NULL AND OLD.contact_id IS NOT NULL
    AND NEW.property_id IS NOT DISTINCT FROM OLD.property_id AND NEW.lead_id IS NOT DISTINCT FROM OLD.lead_id
    AND NEW.channel IS NOT DISTINCT FROM OLD.channel AND NEW.recipient IS NOT DISTINCT FROM OLD.recipient
    AND NEW.agent_id IS NOT DISTINCT FROM OLD.agent_id AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id THEN
   RETURN NEW;
 END IF;
 IF NEW.agent_id IS DISTINCT FROM auth.uid() OR NEW.organization_id IS DISTINCT FROM public.current_org() THEN RAISE EXCEPTION 'Acces refuzat'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.properties WHERE id=NEW.property_id AND organization_id=NEW.organization_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Proprietate indisponibilă'; END IF;
 IF NEW.contact_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.contacts WHERE id=NEW.contact_id AND organization_id=NEW.organization_id) THEN RAISE EXCEPTION 'Contact indisponibil'; END IF;
 IF NEW.lead_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.leads WHERE id=NEW.lead_id AND organization_id=NEW.organization_id AND deleted_at IS NULL AND contact_id IS NOT DISTINCT FROM NEW.contact_id) THEN RAISE EXCEPTION 'Lead indisponibil'; END IF;
 IF TG_OP='UPDATE' AND (NEW.property_id IS DISTINCT FROM OLD.property_id OR NEW.contact_id IS DISTINCT FROM OLD.contact_id OR NEW.lead_id IS DISTINCT FROM OLD.lead_id OR NEW.channel IS DISTINCT FROM OLD.channel OR NEW.recipient IS DISTINCT FROM OLD.recipient OR NEW.agent_id IS DISTINCT FROM OLD.agent_id OR NEW.organization_id IS DISTINCT FROM OLD.organization_id) THEN RAISE EXCEPTION 'Destinatarul trimiterii nu se poate schimba'; END IF;
 RETURN NEW;
END $function$;

-- 2. Golirea proprietarului la ștergerea contactului nu este o schimbare a anunțului: nu pornește nimic pe Storia.
CREATE OR REPLACE FUNCTION public.development_unit_storia_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$ DECLARE u record; BEGIN
 IF coalesce(current_setting('habitoo.contact_delete', true), '') = 'on' THEN RETURN NEW; END IF;
 FOR u IN SELECT * FROM public.storia_development_units WHERE property_id=NEW.id LOOP
 IF NEW.development_withdrawn_at IS NOT NULL OR NEW.development_id IS DISTINCT FROM u.development_id OR NEW.deleted_at IS NOT NULL OR NEW.status NOT IN ('active','reserved','negotiation') THEN PERFORM public.queue_storia_development(u.development_id,'unit_withdraw',auth.uid(),u.id);
 ELSE PERFORM public.queue_storia_development(u.development_id,'unit',auth.uid(),u.id); END IF; END LOOP; RETURN NEW; END $function$;

-- 3. Cine poate șterge: administratorul agenției, numai în agenția lui.
CREATE OR REPLACE FUNCTION public.contact_delete_scope()
RETURNS uuid
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _org uuid := public.current_org();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Neautentificat.' USING ERRCODE = '42501'; END IF;
  IF _org IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role = 'agency_admin' AND r.organization_id = _org
  ) THEN
    RAISE EXCEPTION 'Doar administratorul agenției poate șterge contacte.' USING ERRCODE = '42501';
  END IF;
  RETURN _org;
END $function$;
REVOKE ALL ON FUNCTION public.contact_delete_scope() FROM PUBLIC, anon, authenticated;

-- 4. Legăturile unui contact și contractul nefinalizat care îi oprește ștergerea. Numai pentru funcțiile de mai jos.
CREATE OR REPLACE FUNCTION public.contact_delete_links(_org uuid, _ids uuid[])
RETURNS TABLE (
  contact_id uuid, leads integer, properties integer, requests integer, contracts integer, activities integer,
  commissions integer, messages integer, offers integer, has_identity boolean,
  blocking_contract_id uuid, blocking_contract_title text, blocking_contract_status text
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT c.id,
    (SELECT count(*)::int FROM public.leads l WHERE l.contact_id = c.id AND l.deleted_at IS NULL),
    (SELECT count(*)::int FROM public.properties p WHERE p.owner_contact_id = c.id AND p.deleted_at IS NULL),
    (SELECT count(*)::int FROM public.requests r WHERE r.contact_id = c.id),
    (SELECT count(*)::int FROM public.contracts k WHERE k.deleted_at IS NULL
        AND (k.contact_id = c.id OR EXISTS (SELECT 1 FROM public.contract_parties cp WHERE cp.contract_id = k.id AND cp.contact_id = c.id))),
    (SELECT count(*)::int FROM public.activities a WHERE a.contact_id = c.id),
    (SELECT count(*)::int FROM public.commissions m WHERE m.contact_id = c.id),
    (SELECT count(*)::int FROM public.whatsapp_messages w WHERE w.contact_id = c.id),
    (SELECT count(*)::int FROM public.offer_client_deliveries o WHERE o.contact_id = c.id),
    EXISTS (SELECT 1 FROM public.contact_identities i WHERE i.contact_id = c.id),
    b.id, b.title, b.status
  FROM public.contacts c
  LEFT JOIN LATERAL (
    SELECT k.id, k.title, k.status FROM public.contracts k
     WHERE k.organization_id = c.organization_id AND k.deleted_at IS NULL AND k.status NOT IN ('signed', 'cancelled')
       AND (k.contact_id = c.id OR EXISTS (SELECT 1 FROM public.contract_parties cp WHERE cp.contract_id = k.id AND cp.contact_id = c.id))
     ORDER BY k.created_at DESC, k.id LIMIT 1
  ) b ON true
  WHERE c.organization_id = _org AND c.id = ANY(_ids)
$function$;
REVOKE ALL ON FUNCTION public.contact_delete_links(uuid, uuid[]) FROM PUBLIC, anon, authenticated;

-- 5. Fereastra dinaintea ștergerii: ce este legat de contactele alese.
CREATE OR REPLACE FUNCTION public.contact_delete_preview(_ids uuid[])
RETURNS TABLE (
  contact_id uuid, leads integer, properties integer, requests integer, contracts integer, activities integer,
  blocking_contract_id uuid, blocking_contract_title text, blocking_contract_status text
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _org uuid := public.contact_delete_scope();
BEGIN
  IF coalesce(cardinality(_ids), 0) = 0 THEN RAISE EXCEPTION 'Alege cel puțin un contact.' USING ERRCODE = '22023'; END IF;
  IF cardinality(_ids) > 500 THEN RAISE EXCEPTION 'Se pot șterge cel mult 500 de contacte o dată.' USING ERRCODE = '22023'; END IF;
  RETURN QUERY
    SELECT l.contact_id, l.leads, l.properties, l.requests, l.contracts, l.activities,
           l.blocking_contract_id, l.blocking_contract_title, l.blocking_contract_status
      FROM public.contact_delete_links(_org, _ids) l;
END $function$;
REVOKE ALL ON FUNCTION public.contact_delete_preview(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contact_delete_preview(uuid[]) TO authenticated;

-- 6. Ștergerea. Contactele oprite de un contract nefinalizat sunt sărite; restul se șterg.
CREATE OR REPLACE FUNCTION public.delete_contacts(_ids uuid[], _confirm_count integer DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _org uuid := public.contact_delete_scope();
  _uid uuid := auth.uid();
  _wanted uuid[];
  _c record;
  _l record;
  _deleted uuid[] := '{}';
  _skipped jsonb := '[]'::jsonb;
BEGIN
  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO _wanted FROM unnest(coalesce(_ids, '{}'::uuid[])) x WHERE x IS NOT NULL;
  IF cardinality(_wanted) = 0 THEN RAISE EXCEPTION 'Alege cel puțin un contact.' USING ERRCODE = '22023'; END IF;
  IF cardinality(_wanted) > 500 THEN RAISE EXCEPTION 'Se pot șterge cel mult 500 de contacte o dată.' USING ERRCODE = '22023'; END IF;
  IF cardinality(_wanted) > 10 AND _confirm_count IS DISTINCT FROM cardinality(_wanted) THEN
    RAISE EXCEPTION 'Scrie numărul contactelor alese (%) ca să confirmi ștergerea.', cardinality(_wanted) USING ERRCODE = '22023';
  END IF;

  FOR _c IN
    SELECT c.id, c.first_name, c.last_name, c.company, c.phone, c.email
      FROM public.contacts c WHERE c.organization_id = _org AND c.id = ANY(_wanted) ORDER BY c.id FOR UPDATE
  LOOP
    SELECT * INTO _l FROM public.contact_delete_links(_org, ARRAY[_c.id]);
    IF _l.blocking_contract_id IS NOT NULL THEN
      _skipped := _skipped || jsonb_build_object('id', _c.id, 'contractId', _l.blocking_contract_id,
        'contractTitle', _l.blocking_contract_title, 'contractStatus', _l.blocking_contract_status);
      CONTINUE;
    END IF;

    -- Legăturile se golesc și pe rândurile șterse (recuperabile), fără ca asta să fie o modificare a lor.
    PERFORM set_config('habitoo.contact_delete', 'on', true);
    PERFORM set_config('habitoo.lead_soft_delete', 'on', true);
    PERFORM set_config('habitoo.property_soft_delete', 'on', true);

    -- Lead-ul își păstrează numele, telefonul și emailul; ce îi lipsește vine de la contact.
    UPDATE public.leads l SET
        name = CASE WHEN btrim(coalesce(l.name, '')) = ''
                    THEN coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(_c.first_name), ''), nullif(btrim(_c.last_name), ''))), ''), nullif(btrim(_c.company), ''), l.name)
                    ELSE l.name END,
        phone = coalesce(nullif(btrim(l.phone), ''), nullif(btrim(_c.phone), '')),
        email = coalesce(nullif(btrim(l.email), ''), nullif(btrim(_c.email), ''))
      WHERE l.contact_id = _c.id
        AND (btrim(coalesce(l.name, '')) = '' OR nullif(btrim(l.phone), '') IS NULL OR nullif(btrim(l.email), '') IS NULL);

    DELETE FROM public.contacts WHERE id = _c.id;

    PERFORM set_config('habitoo.contact_delete', 'off', true);
    PERFORM set_config('habitoo.lead_soft_delete', 'off', true);
    PERFORM set_config('habitoo.property_soft_delete', 'off', true);

    -- Jurnal: cine, când și câte legături au fost; nicio dată personală a contactului.
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values, created_by)
    VALUES (_org, _uid, 'contact.deleted', 'contacts', _c.id,
      jsonb_build_object('leads', _l.leads, 'properties', _l.properties, 'requests', _l.requests, 'contracts', _l.contracts,
        'activities', _l.activities, 'commissions', _l.commissions, 'messages', _l.messages, 'offers', _l.offers,
        'identity', _l.has_identity, 'batch', cardinality(_wanted)), _uid);
    _deleted := _deleted || _c.id;
  END LOOP;

  RETURN jsonb_build_object('deleted', to_jsonb(_deleted), 'skipped', _skipped,
    'missing', cardinality(_wanted) - cardinality(_deleted) - jsonb_array_length(_skipped));
END $function$;
REVOKE ALL ON FUNCTION public.delete_contacts(uuid[], integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_contacts(uuid[], integer) TO authenticated;

-- 7. Fișa deschisă a unui contact șters: a fost șters din agenția celui care întreabă?
CREATE OR REPLACE FUNCTION public.contact_was_deleted(_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.audit_logs a
     WHERE a.action = 'contact.deleted' AND a.entity = 'contacts' AND a.entity_id = _id AND a.organization_id = public.current_org()
  )
$function$;
REVOKE ALL ON FUNCTION public.contact_was_deleted(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contact_was_deleted(uuid) TO authenticated;

CREATE INDEX IF NOT EXISTS audit_logs_contact_deleted_idx ON public.audit_logs (entity_id) WHERE action = 'contact.deleted';