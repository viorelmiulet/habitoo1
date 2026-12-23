-- ENR1: cererea de înscriere este primită doar pentru o firmă găsită la ANAF (dovada: rândul din company_lookup_cache).

ALTER TABLE public.agency_registration_requests
  ADD COLUMN anaf_status text,
  ADD COLUMN anaf_inactive_since date,
  ADD COLUMN anaf_verified_at timestamptz;

CREATE FUNCTION public.registration_company_check(_cui text, _user_id uuid)
RETURNS TABLE (
  ok boolean,
  message text,
  cui_digits text,
  legal_name text,
  trade_registry_number text,
  company_status text,
  inactive_since date,
  verified_at timestamptz
)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $fn$
#variable_conflict use_column
DECLARE
  -- La fel ca normalizeCui: fără spații, puncte, cratime și fără prefixul RO.
  _v text := regexp_replace(regexp_replace(upper(coalesce(_cui, '')), '[\s.-]', '', 'g'), '^RO', '');
  _valid boolean := false;
  _body text;
  _sum integer := 0;
  _c integer;
  _found boolean;
  _result jsonb;
  _fetched timestamptz;
  _since text;
BEGIN
  ok := false;

  -- a) cifra de control, la fel ca isValidCuiChecksum (cheia 753217532)
  IF _v ~ '^\d{2,10}$' THEN
    _body := lpad(left(_v, -1), 9, '0');
    FOR i IN 1..9 LOOP
      _sum := _sum + substr(_body, i, 1)::integer * substr('753217532', i, 1)::integer;
    END LOOP;
    _c := (_sum * 10) % 11;
    IF _c = 10 THEN _c := 0; END IF;
    _valid := _c = right(_v, 1)::integer;
  END IF;
  IF NOT _valid THEN
    message := 'CUI invalid. Verifică cifrele.';
    RETURN NEXT; RETURN;
  END IF;
  cui_digits := _v;

  -- b) la fel ca cuiTakenBy: organizațiile anulate nu se numără
  IF EXISTS (
    SELECT 1 FROM public.organizations o
     WHERE o.status <> 'cancelled'
       AND regexp_replace(coalesce(o.cui, ''), '\D', '', 'g') = _v
  ) THEN
    message := 'Există deja o agenție înregistrată cu acest CUI. Cere administratorului agenției o invitație în echipă.';
    RETURN NEXT; RETURN;
  END IF;

  -- c) cererea în așteptare a altui utilizator
  IF EXISTS (
    SELECT 1 FROM public.agency_registration_requests r
     WHERE r.status = 'pending'
       AND regexp_replace(coalesce(r.cui, ''), '\D', '', 'g') = _v
       AND (_user_id IS NULL OR r.user_id <> _user_id)
  ) THEN
    message := 'Există deja o cerere de înscriere în așteptare pentru această firmă. Dacă nu ai trimis-o tu, scrie-ne la contact@habitoo.ro.';
    RETURN NEXT; RETURN;
  END IF;

  -- d) dovada căutării la ANAF, nu mai veche de 48 de ore
  SELECT c.found, c.result, c.fetched_at INTO _found, _result, _fetched
    FROM public.company_lookup_cache c
   WHERE c.cui = _v AND c.fetched_at >= now() - interval '48 hours';
  IF NOT FOUND THEN
    message := 'Firma nu este verificată la ANAF. Apasă „Caută firma” și trimite din nou cererea.';
    RETURN NEXT; RETURN;
  END IF;

  -- e) firma a fost găsită (cu denumire)
  IF _found IS NOT TRUE OR coalesce(btrim(_result->>'legalName'), '') = '' THEN
    message := 'Nu am găsit firma la ANAF. Verifică CUI-ul.';
    RETURN NEXT; RETURN;
  END IF;

  -- f) firma nu este radiată; o firmă inactivă trece
  IF _result->>'status' = 'radiata' THEN
    message := 'Firma apare ca radiată la ANAF. Nu putem primi o cerere pentru o firmă radiată.';
    RETURN NEXT; RETURN;
  END IF;

  ok := true;
  legal_name := btrim(_result->>'legalName');
  trade_registry_number := nullif(btrim(_result->>'tradeRegistryNumber'), '');
  company_status := nullif(btrim(_result->>'status'), '');
  verified_at := _fetched;
  _since := _result->>'inactiveSince';
  IF _since ~ '^\d{4}-\d{2}-\d{2}$' THEN
    BEGIN
      inactive_since := _since::date;
    EXCEPTION WHEN OTHERS THEN
      inactive_since := NULL;
    END;
  END IF;
  RETURN NEXT;
END;
$fn$;

REVOKE ALL ON FUNCTION public.registration_company_check(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registration_company_check(text, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.submit_agency_registration_request(_agency_name text, _legal_name text, _cui text, _trade_registry_number text, _full_name text, _phone text DEFAULT NULL::text, _requested_plan text DEFAULT 'basic'::text, _requested_term text DEFAULT '30d'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _id uuid;
  _existing_status text;
  _plan text := lower(coalesce(nullif(btrim(_requested_plan),''), 'basic'));
  _term text := lower(coalesce(nullif(btrim(_requested_term),''), '30d'));
  _chk record;
  _reg text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = _uid AND organization_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Contul aparține deja unei agenții.' USING ERRCODE = 'check_violation';
  END IF;

  IF coalesce(btrim(_agency_name),'') = '' THEN RAISE EXCEPTION 'Numele comercial este obligatoriu.' USING ERRCODE='check_violation'; END IF;
  IF coalesce(btrim(_cui),'') = '' THEN RAISE EXCEPTION 'CUI-ul este obligatoriu.' USING ERRCODE='check_violation'; END IF;
  IF coalesce(btrim(_full_name),'') = '' THEN RAISE EXCEPTION 'Numele complet este obligatoriu.' USING ERRCODE='check_violation'; END IF;
  IF coalesce(btrim(_phone),'') = '' THEN RAISE EXCEPTION 'Numărul de telefon este obligatoriu.' USING ERRCODE='check_violation'; END IF;
  IF _plan NOT IN ('basic','pro','unlimited') THEN RAISE EXCEPTION 'Plan invalid.' USING ERRCODE='check_violation'; END IF;
  IF _term NOT IN ('30d','12m') THEN RAISE EXCEPTION 'Termen de facturare invalid.' USING ERRCODE='check_violation'; END IF;

  SELECT status INTO _existing_status FROM public.agency_registration_requests WHERE user_id = _uid;

  IF _existing_status = 'pending' THEN
    RAISE EXCEPTION 'Ai deja o cerere în așteptare.' USING ERRCODE = 'check_violation';
  ELSIF _existing_status = 'approved' THEN
    RAISE EXCEPTION 'Cererea ta a fost deja aprobată.' USING ERRCODE = 'check_violation';
  END IF;

  -- Firma trebuie să fi fost găsită la ANAF; mesajul ajunge neschimbat la utilizator (P0001).
  SELECT * INTO _chk FROM public.registration_company_check(_cui, _uid);
  IF _chk.ok IS NOT TRUE THEN
    RAISE EXCEPTION '%', _chk.message;
  END IF;

  -- Numărul de la Registrul Comerțului vine din ANAF; cel tastat se folosește doar când ANAF nu îl are.
  _reg := coalesce(_chk.trade_registry_number, nullif(btrim(_trade_registry_number), ''));
  IF _reg IS NULL THEN RAISE EXCEPTION 'Numărul de înregistrare la Registrul Comerțului este obligatoriu.' USING ERRCODE='check_violation'; END IF;

  IF _existing_status IS NOT NULL THEN
    UPDATE public.agency_registration_requests
       SET agency_name = btrim(_agency_name),
           legal_name = _chk.legal_name,
           cui = btrim(_cui),
           trade_registry_number = _reg,
           full_name = btrim(_full_name),
           phone = nullif(btrim(_phone), ''),
           email = (SELECT email FROM auth.users WHERE id = _uid),
           requested_plan = _plan,
           requested_term = _term,
           anaf_status = _chk.company_status,
           anaf_inactive_since = _chk.inactive_since,
           anaf_verified_at = _chk.verified_at,
           status = 'pending',
           rejection_reason = NULL,
           reviewed_by = NULL,
           reviewed_at = NULL
     WHERE user_id = _uid
     RETURNING id INTO _id;
  ELSE
    INSERT INTO public.agency_registration_requests
      (user_id, agency_name, legal_name, cui, trade_registry_number, full_name, phone, email, status, requested_plan, requested_term,
       anaf_status, anaf_inactive_since, anaf_verified_at)
    VALUES (_uid, btrim(_agency_name), _chk.legal_name, btrim(_cui), _reg,
            btrim(_full_name), nullif(btrim(_phone), ''), (SELECT email FROM auth.users WHERE id = _uid), 'pending', _plan, _term,
            _chk.company_status, _chk.inactive_since, _chk.verified_at)
    RETURNING id INTO _id;
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values, created_by)
  VALUES (NULL, _uid, 'agency_registration.submitted', 'agency_registration_requests', _id,
          jsonb_build_object('agency_name', btrim(_agency_name), 'legal_name', _chk.legal_name,
                             'cui', btrim(_cui), 'trade_registry_number', _reg,
                             'requested_plan', _plan, 'requested_term', _term,
                             'anaf_status', _chk.company_status,
                             'anaf_inactive_since', _chk.inactive_since,
                             'anaf_verified_at', _chk.verified_at), _uid);

  RETURN _id;
END; $function$;

-- Celelalte două căi, nefolosite de cod: varianta veche cu șase argumente și inserarea directă din browser.
DROP FUNCTION public.submit_agency_registration_request(text, text, text, text, text, text);
DROP POLICY "own request insert" ON public.agency_registration_requests;