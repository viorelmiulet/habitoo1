-- CR6: ștergerea unui contract generat. Contractul se ascunde, nu se distruge; adminul agenției șterge și restaurează,
-- agentul poate doar cere ștergerea. Numărul tipărit se eliberează numai dacă nu a semnat nimeni.
-- Site-ul publicat (cod vechi) merge ca înainte: coloanele noi au valori implicite, iar regulile noi privesc numai
-- contractele șterse și ștergerea definitivă, pe care codul vechi nu le folosește.

ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by uuid,
  ADD COLUMN IF NOT EXISTS deletion_requested_by uuid,
  ADD COLUMN IF NOT EXISTS deletion_reason text,
  ADD COLUMN IF NOT EXISTS doc_number_released boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.contracts.deleted_at IS 'CR6: momentul ștergerii (contract ascuns, nu distrus). Scris numai de delete_contract / decide_contract_deletion_request / restore_contract.';
COMMENT ON COLUMN public.contracts.doc_number_released IS 'CR6: numărul tipărit al unui contract șters fără nicio semnătură este liber pentru refolosire.';
CREATE INDEX IF NOT EXISTS contracts_deleted_idx ON public.contracts (organization_id, deleted_at DESC) WHERE deleted_at IS NOT NULL;

-- Numărul de pornire ales în Setări, păstrat separat de numărul următor: un număr eliberat mai mic nu se refolosește.
ALTER TABLE public.contract_number_series ADD COLUMN IF NOT EXISTS start_number integer;
UPDATE public.contract_number_series s
   SET start_number = least(s.next_number, coalesce((
     SELECT min(c.doc_number) FROM public.contracts c
      WHERE c.organization_id = s.organization_id AND c.kind = s.kind AND coalesce(c.doc_series, '') = s.series), s.next_number))
 WHERE s.start_number IS NULL;

-- Unicitatea numărului tipărit: numerele eliberate nu mai ocupă locul.
DROP INDEX IF EXISTS public.contracts_c2_document_number_uidx;
CREATE UNIQUE INDEX contracts_c2_document_number_uidx
  ON public.contracts (organization_id, kind, coalesce(doc_series, ''), doc_number)
  WHERE doc_number IS NOT NULL AND NOT doc_number_released;

-- Cererile de ștergere făcute de agenți.
CREATE TABLE public.contract_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) >= 5 AND length(reason) <= 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'refused', 'withdrawn')),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text CHECK (decision_note IS NULL OR length(decision_note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX contract_deletion_requests_open_uidx ON public.contract_deletion_requests (contract_id) WHERE status = 'open';
CREATE INDEX contract_deletion_requests_contract_idx ON public.contract_deletion_requests (contract_id, created_at DESC);
CREATE INDEX contract_deletion_requests_org_idx ON public.contract_deletion_requests (organization_id, created_at DESC);
GRANT SELECT ON public.contract_deletion_requests TO authenticated;
GRANT ALL ON public.contract_deletion_requests TO service_role;
ALTER TABLE public.contract_deletion_requests ENABLE ROW LEVEL SECURITY;

-- Accesul la contract: un contract șters nu mai este vizibil prin regulile obișnuite (nici părțile, documentele sau linkurile lui).
CREATE OR REPLACE FUNCTION public.can_access_contract(_contract_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT EXISTS(SELECT 1 FROM public.contracts c WHERE c.id=_contract_id AND c.deleted_at IS NULL AND (public.is_superadmin() OR (c.organization_id=public.current_org() AND (public.is_org_admin() OR c.created_by=auth.uid() OR c.assigned_to=auth.uid()))));
$function$;

CREATE POLICY contract_deletion_requests_select ON public.contract_deletion_requests FOR SELECT TO authenticated
  USING (organization_id = (SELECT public.current_org())
         AND ((SELECT public.is_org_admin()) OR requested_by = (SELECT auth.uid()) OR public.can_access_contract(contract_id)));

-- Nimeni nu șterge definitiv un contract din aplicație.
DROP POLICY IF EXISTS contracts_delete ON public.contracts;
REVOKE DELETE ON public.contracts FROM authenticated, anon;

-- Câmpurile de ștergere se scriu numai prin operațiile de mai jos.
CREATE FUNCTION public.contracts_cr6_deletion_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.deleted_at := NULL; NEW.deleted_by := NULL; NEW.deletion_requested_by := NULL; NEW.deletion_reason := NULL; NEW.doc_number_released := false;
    RETURN NEW;
  END IF;
  IF (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at OR NEW.deleted_by IS DISTINCT FROM OLD.deleted_by
      OR NEW.deletion_requested_by IS DISTINCT FROM OLD.deletion_requested_by OR NEW.deletion_reason IS DISTINCT FROM OLD.deletion_reason
      OR NEW.doc_number_released IS DISTINCT FROM OLD.doc_number_released)
     AND coalesce(current_setting('habitoo.contract_soft_delete', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Contractele se șterg și se restaurează numai din aplicație, de către administratorul agenției.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER contracts_cr6_deletion_guard BEFORE INSERT OR UPDATE ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.contracts_cr6_deletion_guard();

-- O semnătură nu intră niciodată pe un contract șters: ori intră înaintea ștergerii, ori este refuzată.
CREATE FUNCTION public.contract_parties_cr6_sign_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _deleted timestamptz;
BEGIN
  SELECT c.deleted_at INTO _deleted FROM public.contracts c WHERE c.id = NEW.contract_id FOR KEY SHARE;
  IF _deleted IS NOT NULL THEN
    RAISE EXCEPTION 'Documentul nu mai este disponibil. Contactează agenția.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.contract_parties_cr6_sign_guard() FROM PUBLIC;
CREATE TRIGGER contract_parties_cr6_sign_guard BEFORE UPDATE OF signed_at ON public.contract_parties
  FOR EACH ROW WHEN (OLD.signed_at IS NULL AND NEW.signed_at IS NOT NULL)
  EXECUTE FUNCTION public.contract_parties_cr6_sign_guard();

-- Numerotarea: cel mai mic număr eliberat din aceeași serie (nu sub pornirea aleasă), apoi numerotarea obișnuită.
CREATE OR REPLACE FUNCTION public.contracts_c2_document_number() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE s text; n integer; used integer; st integer; freed integer;
BEGIN
 NEW.doc_series:=NULL; NEW.doc_number:=NULL;
 IF NEW.kind IN ('commission','viewing','exclusive_representation') THEN
  PERFORM 1 FROM public.organizations WHERE id=NEW.organization_id FOR UPDATE;
  INSERT INTO public.contract_number_series(organization_id,kind,start_number) VALUES(NEW.organization_id,NEW.kind,1) ON CONFLICT DO NOTHING;
  SELECT series,next_number,coalesce(start_number,1) INTO s,n,st FROM public.contract_number_series WHERE organization_id=NEW.organization_id AND kind=NEW.kind;
  SELECT coalesce(max(doc_number),0) INTO used FROM public.contracts WHERE organization_id=NEW.organization_id AND kind=NEW.kind AND coalesce(doc_series,'')=s AND NOT doc_number_released;
  n:=greatest(n,used+1);
  SELECT min(d.doc_number) INTO freed FROM public.contracts d
   WHERE d.organization_id=NEW.organization_id AND d.kind=NEW.kind AND coalesce(d.doc_series,'')=s AND d.doc_number_released
     AND d.doc_number>=st AND d.doc_number<n
     AND NOT EXISTS(SELECT 1 FROM public.contracts a WHERE a.organization_id=d.organization_id AND a.kind=d.kind
                     AND coalesce(a.doc_series,'')=s AND a.doc_number=d.doc_number AND NOT a.doc_number_released);
  NEW.doc_series:=s;
  IF freed IS NOT NULL THEN
   NEW.doc_number:=freed;
  ELSE
   NEW.doc_number:=n;
   UPDATE public.contract_number_series SET next_number=n+1,updated_at=now() WHERE organization_id=NEW.organization_id AND kind=NEW.kind;
  END IF;
 END IF;
 NEW.data:=coalesce(NEW.data,'{}'::jsonb)||jsonb_build_object('contractNumber',coalesce(NEW.doc_number::text,''),'contractSeries',coalesce(NEW.doc_series,''),'internalContractNumber',NEW.number);
 NEW.body:=replace(replace(replace(coalesce(NEW.body,''),'{{contract.numar_intern}}',NEW.number),'{{contract.serie}}',coalesce(NEW.doc_series,'')),'{{contract.numar}}',coalesce(NEW.doc_number::text,''));
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.save_contract_number_series(_kind text,_series text,_next_number integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE org uuid; used integer; s text;
BEGIN
 org:=public.current_org();
 IF auth.uid() IS NULL OR org IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND organization_id=org AND role='agency_admin') THEN RAISE EXCEPTION 'Doar administratorul agenției poate modifica numerotarea.' USING ERRCODE='42501'; END IF;
 IF _kind IS NULL OR _kind NOT IN ('commission','viewing','exclusive_representation') OR _next_number IS NULL OR _next_number<1 THEN RAISE EXCEPTION 'Tip sau număr de început invalid.'; END IF;
 s:=btrim(coalesce(_series,''));
 IF length(s)>20 OR s ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'Seria trebuie să aibă maximum 20 de caractere, fără caractere de control.'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=org FOR UPDATE;
 SELECT coalesce(max(doc_number),0) INTO used FROM public.contracts WHERE organization_id=org AND kind=_kind AND coalesce(doc_series,'')=s AND NOT doc_number_released;
 IF _next_number<=used THEN RAISE EXCEPTION 'Numărul de început trebuie să fie mai mare decât % (ultimul număr folosit în această serie).',used; END IF;
 INSERT INTO public.contract_number_series(organization_id,kind,series,next_number,start_number,updated_by) VALUES(org,_kind,s,_next_number,_next_number,auth.uid())
 ON CONFLICT(organization_id,kind) DO UPDATE SET series=excluded.series,next_number=excluded.next_number,start_number=excluded.start_number,updated_by=excluded.updated_by,updated_at=now();
END $$;

-- Cine poate șterge, restaura și răspunde la cereri: adminul activ al agenției contractului (sau superadministratorul).
CREATE FUNCTION public.contract_deletion_admin(_org uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND coalesce(p.is_active, true))
     AND (public.is_superadmin()
          OR (_org = public.current_org()
              AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.organization_id = _org AND r.role = 'agency_admin')));
$$;
REVOKE ALL ON FUNCTION public.contract_deletion_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contract_deletion_admin(uuid) TO authenticated, service_role;

CREATE FUNCTION public.contract_printed_number(_series text, _number integer) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN _number IS NULL THEN NULL WHEN coalesce(_series, '') = '' THEN _number::text ELSE _series || ' ' || _number END;
$$;

-- Ștergerea propriu-zisă (internă): blochează numerotarea agenției și contractul, apoi decide soarta numărului.
CREATE FUNCTION public.contract_soft_delete_apply(_contract_id uuid, _actor uuid, _requested_by uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.contracts%ROWTYPE; _signed integer; _total integer; _release boolean;
BEGIN
  SELECT * INTO c FROM public.contracts WHERE id = _contract_id;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Contractul nu a fost găsit.' USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM public.organizations WHERE id = c.organization_id FOR UPDATE;
  SELECT * INTO c FROM public.contracts WHERE id = _contract_id FOR UPDATE;
  IF c.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Contractul este deja șters.'; END IF;
  SELECT count(*) FILTER (WHERE signed_at IS NOT NULL), count(*) INTO _signed, _total FROM public.contract_parties WHERE contract_id = _contract_id;
  _release := _signed = 0 AND c.doc_number IS NOT NULL;
  PERFORM set_config('habitoo.contract_soft_delete', 'on', true);
  UPDATE public.contracts SET deleted_at = now(), deleted_by = _actor, deletion_requested_by = _requested_by,
         deletion_reason = nullif(btrim(coalesce(_reason, '')), ''), doc_number_released = _release WHERE id = _contract_id;
  PERFORM set_config('habitoo.contract_soft_delete', 'off', true);
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values)
  VALUES (c.organization_id, _actor, 'contract.deleted', 'contracts', _contract_id,
          jsonb_build_object('title', c.title, 'status', c.status, 'number', c.number, 'printed_number', public.contract_printed_number(c.doc_series, c.doc_number)),
          jsonb_build_object('deleted', true, 'signed_parties', _signed, 'parties', _total, 'number_released', _release,
                             'requested_by', _requested_by, 'reason', nullif(btrim(coalesce(_reason, '')), '')));
END $$;
REVOKE ALL ON FUNCTION public.contract_soft_delete_apply(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;

-- Adminul agenției șterge fără aprobare. O cerere deschisă pentru același contract se închide ca aprobată.
CREATE FUNCTION public.delete_contract(_contract_id uuid, _reason text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _org uuid; _title text; r public.contract_deletion_requests%ROWTYPE; uid uuid := auth.uid();
BEGIN
  SELECT organization_id, title INTO _org, _title FROM public.contracts WHERE id = _contract_id;
  IF _org IS NULL OR NOT public.contract_deletion_admin(_org) THEN
    RAISE EXCEPTION 'Doar administratorul agenției poate șterge contractul.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO r FROM public.contract_deletion_requests WHERE contract_id = _contract_id AND status = 'open' FOR UPDATE;
  PERFORM public.contract_soft_delete_apply(_contract_id, uid, r.requested_by, coalesce(nullif(btrim(coalesce(_reason, '')), ''), r.reason));
  IF r.id IS NOT NULL THEN
    UPDATE public.contract_deletion_requests SET status = 'approved', decided_by = uid, decided_at = now() WHERE id = r.id;
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
    VALUES (_org, uid, 'contract.deletion_approved', 'contracts', _contract_id, jsonb_build_object('request_id', r.id, 'requested_by', r.requested_by));
    IF r.requested_by <> uid THEN
      INSERT INTO public.notifications (organization_id, user_id, type, title, body, link)
      VALUES (_org, r.requested_by, 'contract', 'Ștergerea contractului a fost aprobată', _title, '/app/contracts');
    END IF;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.delete_contract(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_contract(uuid, text) TO authenticated;

CREATE FUNCTION public.restore_contract(_contract_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.contracts%ROWTYPE; uid uuid := auth.uid();
BEGIN
  SELECT * INTO c FROM public.contracts WHERE id = _contract_id;
  IF c.id IS NULL OR NOT public.contract_deletion_admin(c.organization_id) THEN
    RAISE EXCEPTION 'Doar administratorul agenției poate restaura contractul.' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.organizations WHERE id = c.organization_id FOR UPDATE;
  SELECT * INTO c FROM public.contracts WHERE id = _contract_id FOR UPDATE;
  IF c.deleted_at IS NULL THEN RAISE EXCEPTION 'Contractul nu este șters.'; END IF;
  IF c.doc_number_released AND EXISTS (
       SELECT 1 FROM public.contracts a WHERE a.id <> c.id AND a.organization_id = c.organization_id AND a.kind = c.kind
          AND coalesce(a.doc_series, '') = coalesce(c.doc_series, '') AND a.doc_number = c.doc_number AND NOT a.doc_number_released) THEN
    RAISE EXCEPTION 'Numărul % a fost folosit între timp la alt contract, de aceea contractul nu poate fi restaurat.', public.contract_printed_number(c.doc_series, c.doc_number);
  END IF;
  PERFORM set_config('habitoo.contract_soft_delete', 'on', true);
  UPDATE public.contracts SET deleted_at = NULL, deleted_by = NULL, deletion_requested_by = NULL, deletion_reason = NULL, doc_number_released = false WHERE id = _contract_id;
  PERFORM set_config('habitoo.contract_soft_delete', 'off', true);
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values)
  VALUES (c.organization_id, uid, 'contract.restored', 'contracts', _contract_id,
          jsonb_build_object('deleted_at', c.deleted_at, 'deleted_by', c.deleted_by, 'requested_by', c.deletion_requested_by, 'reason', c.deletion_reason),
          jsonb_build_object('restored', true, 'number_was_released', c.doc_number_released));
END $$;
REVOKE ALL ON FUNCTION public.restore_contract(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_contract(uuid) TO authenticated;

-- Agentul cu acces la contract cere ștergerea; adminii activi ai agenției primesc numai notificare în aplicație.
CREATE FUNCTION public.request_contract_deletion(_contract_id uuid, _reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.contracts%ROWTYPE; uid uuid := auth.uid(); _id uuid; _why text := btrim(coalesce(_reason, '')); _who text;
BEGIN
  IF uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = uid AND coalesce(p.is_active, true))
     OR NOT public.can_access_contract(_contract_id) THEN
    RAISE EXCEPTION 'Contractul nu a fost găsit.' USING ERRCODE = '42501';
  END IF;
  IF length(_why) < 5 THEN RAISE EXCEPTION 'Scrie motivul ștergerii (minimum 5 caractere).'; END IF;
  IF length(_why) > 1000 THEN RAISE EXCEPTION 'Motivul este prea lung (maximum 1000 de caractere).'; END IF;
  SELECT * INTO c FROM public.contracts WHERE id = _contract_id;
  BEGIN
    INSERT INTO public.contract_deletion_requests (contract_id, organization_id, requested_by, reason)
    VALUES (_contract_id, c.organization_id, uid, _why) RETURNING id INTO _id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Există deja o cerere de ștergere pentru acest contract.';
  END;
  SELECT coalesce(nullif(btrim(full_name), ''), email, 'Un agent') INTO _who FROM public.profiles WHERE id = uid;
  INSERT INTO public.notifications (organization_id, user_id, type, title, body, link)
  SELECT c.organization_id, a.user_id, 'contract', 'Cerere de ștergere a unui contract', c.title || ' — cerută de ' || _who, '/app/contracts/' || _contract_id
    FROM (SELECT DISTINCT r.user_id FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id
           WHERE r.organization_id = c.organization_id AND r.role = 'agency_admin' AND coalesce(p.is_active, true) AND r.user_id <> uid) a;
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
  VALUES (c.organization_id, uid, 'contract.deletion_requested', 'contracts', _contract_id, jsonb_build_object('request_id', _id, 'reason', _why));
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.request_contract_deletion(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_contract_deletion(uuid, text) TO authenticated;

CREATE FUNCTION public.withdraw_contract_deletion_request(_request_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.contract_deletion_requests%ROWTYPE; uid uuid := auth.uid();
BEGIN
  SELECT * INTO r FROM public.contract_deletion_requests WHERE id = _request_id FOR UPDATE;
  IF r.id IS NULL OR uid IS NULL OR r.requested_by <> uid THEN
    RAISE EXCEPTION 'Cererea nu a fost găsită.' USING ERRCODE = '42501';
  END IF;
  IF r.status <> 'open' THEN RAISE EXCEPTION 'Cererea a primit deja răspuns și nu mai poate fi retrasă.'; END IF;
  UPDATE public.contract_deletion_requests SET status = 'withdrawn', decided_by = uid, decided_at = now() WHERE id = r.id;
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
  VALUES (r.organization_id, uid, 'contract.deletion_request_withdrawn', 'contracts', r.contract_id, jsonb_build_object('request_id', r.id));
END $$;
REVOKE ALL ON FUNCTION public.withdraw_contract_deletion_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_contract_deletion_request(uuid) TO authenticated;

-- Răspunsul adminului. Dacă altcineva a răspuns deja, nu se execută nimic a doua oară.
CREATE FUNCTION public.decide_contract_deletion_request(_request_id uuid, _approve boolean, _note text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.contract_deletion_requests%ROWTYPE; uid uuid := auth.uid(); _title text; _by text; _memo text := nullif(btrim(coalesce(_note, '')), '');
BEGIN
  SELECT * INTO r FROM public.contract_deletion_requests WHERE id = _request_id FOR UPDATE;
  IF r.id IS NULL OR NOT public.contract_deletion_admin(r.organization_id) THEN
    RAISE EXCEPTION 'Doar administratorul agenției poate răspunde la cererea de ștergere.' USING ERRCODE = '42501';
  END IF;
  IF r.status <> 'open' THEN
    SELECT coalesce(nullif(btrim(full_name), ''), email, 'un coleg') INTO _by FROM public.profiles WHERE id = r.decided_by;
    RAISE EXCEPTION '%', CASE r.status
      WHEN 'approved' THEN 'Cererea a fost deja aprobată de ' || coalesce(_by, 'un coleg') || '.'
      WHEN 'refused' THEN 'Cererea a fost deja refuzată de ' || coalesce(_by, 'un coleg') || '.'
      ELSE 'Cererea a fost retrasă de agent.' END;
  END IF;
  IF length(coalesce(_memo, '')) > 1000 THEN RAISE EXCEPTION 'Motivul este prea lung (maximum 1000 de caractere).'; END IF;
  SELECT title INTO _title FROM public.contracts WHERE id = r.contract_id;
  IF _approve THEN
    PERFORM public.contract_soft_delete_apply(r.contract_id, uid, r.requested_by, r.reason);
    UPDATE public.contract_deletion_requests SET status = 'approved', decided_by = uid, decided_at = now(), decision_note = _memo WHERE id = r.id;
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
    VALUES (r.organization_id, uid, 'contract.deletion_approved', 'contracts', r.contract_id, jsonb_build_object('request_id', r.id, 'requested_by', r.requested_by));
    INSERT INTO public.notifications (organization_id, user_id, type, title, body, link)
    VALUES (r.organization_id, r.requested_by, 'contract', 'Ștergerea contractului a fost aprobată', _title, '/app/contracts');
  ELSE
    UPDATE public.contract_deletion_requests SET status = 'refused', decided_by = uid, decided_at = now(), decision_note = _memo WHERE id = r.id;
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
    VALUES (r.organization_id, uid, 'contract.deletion_refused', 'contracts', r.contract_id, jsonb_build_object('request_id', r.id, 'requested_by', r.requested_by, 'note', _memo));
    INSERT INTO public.notifications (organization_id, user_id, type, title, body, link)
    VALUES (r.organization_id, r.requested_by, 'contract', 'Ștergerea contractului a fost refuzată',
            _title || CASE WHEN _memo IS NULL THEN '' ELSE ' — ' || _memo END, '/app/contracts/' || r.contract_id);
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.decide_contract_deletion_request(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_contract_deletion_request(uuid, boolean, text) TO authenticated;

-- „Contract șters”: numai faptul că un contract al agenției apelantului este șters, fără alte date.
CREATE FUNCTION public.contract_is_deleted(_contract_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = _contract_id AND c.deleted_at IS NOT NULL
                  AND (public.is_superadmin() OR c.organization_id = public.current_org()));
$$;
REVOKE ALL ON FUNCTION public.contract_is_deleted(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contract_is_deleted(uuid) TO authenticated;
