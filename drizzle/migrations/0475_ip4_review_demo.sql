-- IP4 — agenția demonstrativă pentru verificarea din magazinele de aplicații.
-- Regula ține de un marcaj al agenției (`organizations.review_demo`), niciodată de nume sau de identificator.
-- Totul este aditiv: nicio dată existentă nu este ștearsă sau retrasă.

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS review_demo boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.organizations.review_demo IS 'IP4: agenție demonstrativă pentru verificatorul din magazinul de aplicații. Date inventate; fără publicare, colaborare, mesaje către clienți, feeduri sau pagini publice.';

CREATE OR REPLACE FUNCTION public.org_is_review_demo(_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT o.review_demo FROM public.organizations o WHERE o.id = _org), false)
$$;
REVOKE ALL ON FUNCTION public.org_is_review_demo(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.org_is_review_demo(uuid) TO authenticated, service_role;

-- Aceleași propoziții ca în `src/lib/review-demo.ts` (comparate într-un test).
CREATE OR REPLACE FUNCTION public.review_demo_message(_kind text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE _kind
    WHEN 'publish' THEN 'Aceasta este o agenție demonstrativă. Publicarea, programarea și promovarea pe portaluri sunt oprite, iar anunțurile ei nu ajung pe niciun portal.'
    WHEN 'activation' THEN 'Aceasta este o agenție demonstrativă. Activarea portalurilor și a feedurilor este oprită.'
    WHEN 'collaboration' THEN 'Aceasta este o agenție demonstrativă. Colaborarea cu alte agenții este oprită.'
    WHEN 'message' THEN 'Aceasta este o agenție demonstrativă. E-mailurile, SMS-urile și mesajele WhatsApp către clienți nu se trimit: contactele ei sunt exemple.'
    WHEN 'remote_sign' THEN 'Aceasta este o agenție demonstrativă. Semnarea la distanță este oprită. Semnarea pe ecran, din aplicația de telefon („Semnează pe loc”), funcționează.'
    WHEN 'chat' THEN 'Aceasta este o agenție demonstrativă. Chatul cu agenți din alte agenții este oprit.'
    ELSE 'Aceasta este o agenție demonstrativă. Acțiunea este oprită.'
  END
$$;

-- Marcajul îl schimbă numai platforma; cât este pus, agenția nu participă la colaborare și nu are profil public.
CREATE OR REPLACE FUNCTION public.organizations_review_demo_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.review_demo IS DISTINCT FROM OLD.review_demo
     AND auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Marcajul de agenție demonstrativă poate fi schimbat doar de platformă.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.review_demo AND auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Marcajul de agenție demonstrativă poate fi schimbat doar de platformă.' USING ERRCODE = '42501';
  END IF;
  IF NEW.review_demo THEN
    NEW.collaboration_enabled := false;
    NEW.collaboration_auto_enabled := false;
    NEW.public_profile_enabled := false;
    NEW.public_partner_enabled := false;
    NEW.public_hidden_by_admin := true;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zz_organizations_review_demo_guard ON public.organizations;
CREATE TRIGGER zz_organizations_review_demo_guard BEFORE INSERT OR UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.organizations_review_demo_guard();

-- O singură funcție de pază; primul argument spune ce se verifică.
CREATE OR REPLACE FUNCTION public.review_demo_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE _what text := TG_ARGV[0]; _row jsonb := to_jsonb(NEW); _old jsonb := '{}'::jsonb;
        _org uuid; _a uuid; _b uuid; _on boolean; _was boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN _old := to_jsonb(OLD); END IF;
  IF _what = 'publication' THEN
    IF NOT public.org_is_review_demo((_row->>'organization_id')::uuid) THEN RETURN NEW; END IF;
    IF (coalesce((_row->>'enabled')::boolean, false) AND NOT coalesce((_old->>'enabled')::boolean, false))
       OR (coalesce((_row->>'promoted')::boolean, false) AND NOT coalesce((_old->>'promoted')::boolean, false)) THEN
      RAISE EXCEPTION '%', public.review_demo_message('publish') USING ERRCODE = '42501';
    END IF;
  ELSIF _what = 'publish_job' THEN
    -- Coada primește rânduri de la mai multe agenții într-o singură scriere: rândul agenției demonstrative este sărit,
    -- fără eroare, ca lucrările celorlalte agenții să nu fie oprite. Retragerile (enabled = false) trec.
    IF public.org_is_review_demo((_row->>'organization_id')::uuid) AND coalesce((_row->>'enabled')::boolean, false) THEN RETURN NULL; END IF;
  ELSIF _what = 'schedule' THEN
    IF public.org_is_review_demo((_row->>'organization_id')::uuid) THEN
      RAISE EXCEPTION '%', public.review_demo_message('publish') USING ERRCODE = '42501';
    END IF;
  ELSIF _what = 'activation' THEN
    -- `flag` = coloana care pornește legătura (activated / enabled / active); fără ea, orice rând nou este refuzat.
    IF NOT public.org_is_review_demo((_row->>'organization_id')::uuid) THEN RETURN NEW; END IF;
    IF TG_ARGV[1] IS NULL THEN
      RAISE EXCEPTION '%', public.review_demo_message('activation') USING ERRCODE = '42501';
    END IF;
    _on := coalesce((_row->>TG_ARGV[1])::boolean, false); _was := coalesce((_old->>TG_ARGV[1])::boolean, false);
    IF _on AND NOT _was THEN RAISE EXCEPTION '%', public.review_demo_message('activation') USING ERRCODE = '42501'; END IF;
  ELSIF _what = 'development_selection' THEN
    SELECT d.organization_id INTO _org FROM public.developments d WHERE d.id = (_row->>'development_id')::uuid;
    IF public.org_is_review_demo(_org) AND coalesce((_row->>'enabled')::boolean, false) AND NOT coalesce((_old->>'enabled')::boolean, false) THEN
      RAISE EXCEPTION '%', public.review_demo_message('publish') USING ERRCODE = '42501';
    END IF;
  ELSIF _what = 'development_job' THEN
    IF public.org_is_review_demo((_row->>'organization_id')::uuid) AND coalesce((_row->>'enabled')::boolean, false) THEN
      RAISE EXCEPTION '%', public.review_demo_message('publish') USING ERRCODE = '42501';
    END IF;
  ELSIF _what = 'collaboration_proposal' THEN
    IF public.org_is_review_demo((_row->>'owner_organization_id')::uuid) OR public.org_is_review_demo((_row->>'requester_organization_id')::uuid) THEN
      RAISE EXCEPTION '%', public.review_demo_message('collaboration') USING ERRCODE = '42501';
    END IF;
  ELSIF _what = 'collaboration_message' THEN
    SELECT p.owner_organization_id, p.requester_organization_id INTO _a, _b FROM public.collaboration_proposals p WHERE p.id = (_row->>'proposal_id')::uuid;
    IF public.org_is_review_demo((_row->>'sender_organization_id')::uuid) OR public.org_is_review_demo(_a) OR public.org_is_review_demo(_b) THEN
      RAISE EXCEPTION '%', public.review_demo_message('collaboration') USING ERRCODE = '42501';
    END IF;
  ELSIF _what = 'collaboration_import' THEN
    IF public.org_is_review_demo((_row->>'organization_id')::uuid) OR public.org_is_review_demo((_row->>'source_organization_id')::uuid) THEN
      RAISE EXCEPTION '%', public.review_demo_message('collaboration') USING ERRCODE = '42501';
    END IF;
  ELSIF _what = 'collaboration_row' THEN
    IF public.org_is_review_demo((_row->>'organization_id')::uuid) THEN
      RAISE EXCEPTION '%', public.review_demo_message('collaboration') USING ERRCODE = '42501';
    END IF;
  ELSIF _what = 'client_message' THEN
    IF public.org_is_review_demo((_row->>'organization_id')::uuid) THEN
      RAISE EXCEPTION '%', public.review_demo_message('message') USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.portal_publications;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT OR UPDATE ON public.portal_publications FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('publication');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.portal_publish_jobs;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT ON public.portal_publish_jobs FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('publish_job');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.portal_publish_schedules;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT ON public.portal_publish_schedules FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('schedule');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.portal_connections;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT OR UPDATE ON public.portal_connections FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('activation', 'activated');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.portal_integrations;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT OR UPDATE ON public.portal_integrations FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('activation', 'enabled');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.partner_api_agency_state;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT OR UPDATE ON public.partner_api_agency_state FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('activation', 'active');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.portal_activation_requests;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT ON public.portal_activation_requests FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('activation');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.portal_api_keys;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT ON public.portal_api_keys FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('activation');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.development_portal_selections;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT OR UPDATE ON public.development_portal_selections FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('development_selection');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.development_portal_jobs;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT ON public.development_portal_jobs FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('development_job');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.collaboration_proposals;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT ON public.collaboration_proposals FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('collaboration_proposal');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.collaboration_messages;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT ON public.collaboration_messages FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('collaboration_message');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.collaboration_imports;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT ON public.collaboration_imports FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('collaboration_import');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.neutral_offer_links;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT ON public.neutral_offer_links FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('collaboration_row');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.collaborator_offer_deliveries;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT ON public.collaborator_offer_deliveries FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('collaboration_row');
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.offer_client_deliveries;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT ON public.offer_client_deliveries FOR EACH ROW EXECUTE FUNCTION public.review_demo_guard('client_message');

-- Chatul dintre agenți: un om din agenția demonstrativă vorbește numai cu colegii lui și cu echipa platformei.
CREATE OR REPLACE FUNCTION public.chat_pair_allowed(_a uuid, _b uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN NOT (public.org_is_review_demo(pa.organization_id) OR public.org_is_review_demo(pb.organization_id)) THEN true
    WHEN pa.organization_id IS NOT DISTINCT FROM pb.organization_id THEN true
    WHEN public.chat_is_platform_admin(_a) OR public.chat_is_platform_admin(_b) THEN true
    ELSE false
  END
  FROM (SELECT (SELECT organization_id FROM public.profiles WHERE id = _a) AS organization_id) pa,
       (SELECT (SELECT organization_id FROM public.profiles WHERE id = _b) AS organization_id) pb
$$;
REVOKE ALL ON FUNCTION public.chat_pair_allowed(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_pair_allowed(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.chat_directory()
 RETURNS TABLE(user_id uuid, full_name text, avatar_path text, organization_id uuid, organization_name text, last_seen_at timestamp with time zone)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select p.id, coalesce(nullif(btrim(p.full_name), ''), 'Agent'), p.avatar_url,
    case when public.chat_is_platform_admin(p.id) then '00000000-0000-0000-0000-000000000000'::uuid else o.id end,
    case when public.chat_is_platform_admin(p.id) then 'Habitoo' else o.name end,
    pr.last_seen_at
  from public.profiles p
  left join public.organizations o on o.id = p.organization_id
  left join public.chat_presence pr on pr.user_id = p.id
  where auth.uid() is not null and public.chat_user_eligible(auth.uid())
    and (public.chat_is_platform_admin(p.id)
      or (coalesce(p.is_active, true) and o.status in ('active','trial') and o.archived_at is null))
    and public.chat_pair_allowed(auth.uid(), p.id)
$function$;

CREATE OR REPLACE FUNCTION public.chat_open_conversation(_other uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare _me uuid := auth.uid(); _a uuid; _b uuid; _id uuid;
begin
  if _me is null then raise exception 'Neautentificat'; end if;
  if _other is null or _other = _me then raise exception 'Destinatar invalid'; end if;
  if not public.chat_user_eligible(_me) or not public.chat_user_eligible(_other) then
    raise exception 'Utilizatorul nu este disponibil pentru chat';
  end if;
  if not public.chat_pair_allowed(_me, _other) then
    raise exception '%', public.review_demo_message('chat') using errcode = '42501';
  end if;
  _a := least(_me, _other); _b := greatest(_me, _other);
  insert into public.chat_conversations(user_a, user_b) values (_a, _b)
    on conflict (user_a, user_b) do nothing;
  select id into _id from public.chat_conversations where user_a = _a and user_b = _b;
  insert into public.chat_participants(conversation_id, user_id) values (_id, _a), (_id, _b)
    on conflict do nothing;
  return _id;
end $function$;

CREATE OR REPLACE FUNCTION public.chat_review_demo_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE _a uuid; _b uuid;
BEGIN
  SELECT c.user_a, c.user_b INTO _a, _b FROM public.chat_conversations c WHERE c.id = NEW.conversation_id;
  IF _a IS NOT NULL AND NOT public.chat_pair_allowed(_a, _b) THEN
    RAISE EXCEPTION '%', public.review_demo_message('chat') USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zz_review_demo_guard ON public.chat_messages;
CREATE TRIGGER zz_review_demo_guard BEFORE INSERT ON public.chat_messages FOR EACH ROW EXECUTE FUNCTION public.chat_review_demo_guard();

-- Identificatori stabili pentru rândurile inventate: refacerea le găsește fără o listă păstrată.
CREATE OR REPLACE FUNCTION public.review_demo_id(_org uuid, _key text)
RETURNS uuid LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT md5(_org::text || ':review-demo:' || _key)::uuid
$$;

-- Textul standard al contractului de închiriere, cu locuri pentru valorile de exemplu.
CREATE OR REPLACE FUNCTION public.review_demo_rental_body(_landlord text, _tenant text, _property text, _rooms text, _rent text, _signed text, _start text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
  SELECT replace(replace(replace(replace(replace(replace(replace(replace(replace($tpl$Incheiat astazi, {{DATA}} intre:

1. PROPRIETAR (LOCATOR):
Nume: {{PROPRIETAR}}
CNP: __________
C.I.: nr. __________
Eliberat de: __________ la data de __________
Domiciliu: {{ADRESA_PROPRIETAR}}
Cetatenie: __________

2. CHIRIAS (LOCATAR):
Nume: {{CHIRIAS}}
CNP: __________
C.I.: nr. __________
Eliberat de: __________ la data de __________
Domiciliu: {{ADRESA_CHIRIAS}}
Cetatenie: __________

I. OBIECTUL CONTRACTULUI
Proprietarul inchiriaza chiriasului imobilul format din {{CAMERE}} camera/camere situat in {{IMOBIL}}

II. DESTINATIA
Imobilul va fi folosit de chirias cu destinatia locuință. Destinatia spatiului inchiriat nu poate fi schimbata.

III. DURATA
Acest contract este incheiat pentru o perioada de 12 luni, incepand cu data de {{START}}.
Cu 30 de zile inaintea expirarii contractului, chiriasul va putea prelungi acest contract pentru aceeasi perioada sau pentru o perioada mai mica, numai cu acordul scris al proprietarului.

IV. CHIRIA SI MODALITATI DE PLATA
Chiria lunara convenita de comun acord este de {{CHIRIE}} EUR/luna.
Garantia in valoare de {{CHIRIE}} EUR s-a achitat astazi, la data semnarii contractului de inchiriere.
Garantia se va restitui in termen de 30 de zile de la incetarea prezentului contract, numai daca chiriasul elibereaza imobilul cu respectarea prevederilor contractului: la expirarea duratei prevazute la cap. III sau, inainte de expirarea acesteia, cu o notificare scrisa transmisa proprietarului cu cel putin 60 de zile inainte. Din garantie se retin cheltuielile curente care cad in sarcina chiriasului potrivit prezentului contract.
In situatia in care chiriasul elibereaza imobilul inainte de expirarea duratei contractului, fara respectarea preavizului de 60 de zile, acesta este de acord sa piarda suma achitata cu titlu de garantie, care ramane proprietarului. Prevederea nu se aplica daca eliberarea are loc prin acordul scris al partilor, din culpa proprietarului sau din motive de forta majora. Retinerea garantiei nu il scuteste pe chirias de plata chiriei si a utilitatilor datorate pana la data predarii imobilului. Chiriasul declara ca a citit, a inteles si accepta expres aceasta clauza.
Neplata chiriei in termen de 5 zile constituie o incalcare a contractului, proprietarul avand dreptul in acest caz sa rezilieze contractul de inchiriere fara nici o alta formalitate.

V. OBLIGATIILE SI DREPTURILE PROPRIETARULUI
Obligatii: sa predea imobilul in stare buna; sa asigure folosinta imobilului; sa achite taxele legale; sa suporte reparatiile partilor comune.
Drepturi: sa viziteze imobilul cu anunt prealabil; sa accepte sau sa respinga modificarile propuse; sa verifice platile curente.

VI. OBLIGATIILE SI DREPTURILE CHIRIASULUI
Obligatii: sa foloseasca imobilul conform destinatiei; sa nu subinchirieze; sa achite utilitatile; sa mentina bunurile in buna stare; sa predea spatiul in starea initiala.
Drepturi: sa utilizeze imobilul in exclusivitate; sa faca imbunatatiri cu acordul proprietarului.

VII. PREDAREA IMOBILULUI
Dupa expirarea contractului chiriasul va preda imobilul in starea in care l-a primit.

VIII. CLAUZA DE FORTA MAJORA
Forta majora, indiferent de natura acesteia, exonereaza de raspundere partea care o invoca.
Partea care invoca forta majora are obligatia sa comunice celeilalte parti in termen de 5 zile producerea evenimentului.

IX. CONDITIILE DE INCETARE A CONTRACTULUI
1. la expirarea duratei pentru care a fost incheiat;
2. in situatia nerespectarii clauzelor contractuale de catre una din parti;
3. clauza fortei majore;
4. prin denuntare unilaterala de catre oricare dintre parti, cu o notificare scrisa prealabila de cel putin 60 de zile.

X. DISPOZITII FINALE
Prezentul contract reprezinta vointa partilor si inlatura orice intelegere anterioara.
Orice modificare sau completare a prezentului contract se face numai prin act aditional semnat de ambele parti.
Litigiile se vor solutiona pe cale amiabila sau, in caz contrar, de instantele judecatoresti competente.$tpl$,
    '{{PROPRIETAR}}', _landlord), '{{CHIRIAS}}', _tenant), '{{IMOBIL}}', _property), '{{CAMERE}}', _rooms), '{{CHIRIE}}', _rent),
    '{{DATA}}', _signed), '{{START}}', _start), '{{ADRESA_PROPRIETAR}}', 'Str. Exemplului nr. 1, București (adresă de exemplu)'),
    '{{ADRESA_CHIRIAS}}', 'Str. Modelului nr. 2, București (adresă de exemplu)')
$fn$;

-- Readuce datele inventate ale agenției demonstrative. Refuză orice agenție fără marcaj și nu atinge altă agenție.
CREATE OR REPLACE FUNCTION public.review_demo_reset(_org uuid, _agent uuid, _actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _props uuid[]; _n int; _need int; _today date := (now() AT TIME ZONE 'Europe/Bucharest')::date;
  _ro_date text := to_char(now() AT TIME ZONE 'Europe/Bucharest', 'DD.MM.YYYY');
  _contacts uuid[]; _leads uuid[]; _requests uuid[]; _acts uuid[]; _contracts uuid[];
  _cancelled uuid[]; _signed uuid; _draft uuid; _viewings int; _moved int := 0;
  _at timestamptz; _req record;
BEGIN
  PERFORM 1 FROM public.organizations WHERE id = _org AND review_demo FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Datele demo se refac numai pentru o agenție marcată ca demonstrativă.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _agent AND organization_id = _org) THEN
    RAISE EXCEPTION 'Agentul demo nu face parte din agenția demonstrativă.' USING ERRCODE = '42501';
  END IF;

  -- Identificatorii rândurilor inventate.
  SELECT array_agg(public.review_demo_id(_org, 'contact:' || g)) INTO _contacts FROM generate_series(1, 8) g;
  SELECT array_agg(public.review_demo_id(_org, 'lead:' || g)) INTO _leads FROM generate_series(1, 12) g;
  SELECT array_agg(public.review_demo_id(_org, 'request:' || g)) INTO _requests FROM generate_series(1, 5) g;
  SELECT array_agg(public.review_demo_id(_org, 'activity:' || g)) INTO _acts FROM generate_series(1, 200) g;
  _draft := public.review_demo_id(_org, 'contract:draft'); _signed := public.review_demo_id(_org, 'contract:signed');
  _contracts := ARRAY[_draft, _signed];

  -- Cererea de ștergere a contului, dacă există și nu a început: se anulează, iar contul redevine activ.
  FOR _req IN
    UPDATE public.account_deletion_requests r
       SET status = 'cancelled', cancelled_at = now(), cancelled_by = _actor, cancel_note = 'Refă datele demo', updated_at = now()
     WHERE r.organization_id = _org AND r.status IN ('pending', 'failed')
     RETURNING r.user_id, r.kind, r.previous_org_status, r.previous_suspended_reason
  LOOP
    _cancelled := array_append(_cancelled, _req.user_id);
    UPDATE public.profiles SET is_active = true, updated_at = now() WHERE id = _req.user_id AND organization_id = _org;
    IF _req.kind = 'sole_admin' THEN
      UPDATE public.organizations
         SET status = coalesce(_req.previous_org_status, 'active')::public.org_status, suspended_reason = _req.previous_suspended_reason
       WHERE id = _org AND status = 'suspended' AND suspended_reason = 'account_deletion_requested';
    END IF;
  END LOOP;

  -- Rândurile inventate dinainte, numai ale acestei agenții.
  DELETE FROM public.activities WHERE organization_id = _org AND id = ANY (_acts);
  DELETE FROM public.contracts WHERE organization_id = _org AND id = ANY (_contracts);
  DELETE FROM public.leads WHERE organization_id = _org AND id = ANY (_leads);
  DELETE FROM public.requests WHERE organization_id = _org AND id = ANY (_requests);
  DELETE FROM public.contacts WHERE organization_id = _org AND id = ANY (_contacts);

  -- Zece anunțuri pe agentul demo: numai anunțuri fără nicio legătură cu un portal și nepublicate pe site.
  SELECT count(*) INTO _n FROM public.properties WHERE organization_id = _org AND assigned_to = _agent AND deleted_at IS NULL;
  _need := greatest(10 - _n, 0);
  IF _need > 0 THEN
    WITH pick AS (
      SELECT p.id FROM (
        SELECT p.id, p.reference, row_number() OVER (PARTITION BY p.property_type, p.transaction_kind ORDER BY p.reference, p.id) AS rn
          FROM public.properties p
         WHERE p.organization_id = _org AND p.deleted_at IS NULL AND p.archived_at IS NULL AND p.status = 'active'
           AND p.assigned_to IS DISTINCT FROM _agent AND p.development_id IS NULL
           AND coalesce(p.publish_status, 'unpublished') <> 'published'
           AND NOT EXISTS (SELECT 1 FROM public.portal_publications pp WHERE pp.property_id = p.id)
           AND NOT EXISTS (SELECT 1 FROM public.portal_listings pl WHERE pl.property_id = p.id)
      ) p ORDER BY p.rn, p.reference, p.id LIMIT _need)
    UPDATE public.properties p SET assigned_to = _agent FROM pick WHERE p.id = pick.id;
    GET DIAGNOSTICS _moved = ROW_COUNT;
  END IF;
  SELECT array_agg(id) INTO _props FROM (
    SELECT id FROM public.properties WHERE organization_id = _org AND assigned_to = _agent AND deleted_at IS NULL
     ORDER BY reference, id LIMIT 10) s;
  _n := coalesce(array_length(_props, 1), 0);

  -- Opt persoane inventate. Fără acord de marketing, fără acte.
  INSERT INTO public.contacts (id, organization_id, type, first_name, last_name, phone, email, source, tags, notes, gdpr_consent, status, assigned_to, created_by, updated_by)
  SELECT _contacts[v.n], _org, v.kind::public.contact_type, v.first_name, v.last_name, '+1 202 555 01' || lpad(v.n::text, 2, '0'),
         v.mail || '@example.com', 'Exemplu', ARRAY['exemplu'], 'Persoană inventată, pentru demonstrație. Nu există în realitate.', false, 'active', _agent, _agent, _agent
    FROM (VALUES
      (1, 'buyer', 'Ioana', 'Exemplu', 'ioana.exemplu'), (2, 'buyer', 'Andrei', 'Model', 'andrei.model'),
      (3, 'tenant', 'Maria', 'Test', 'maria.test'), (4, 'buyer', 'Mihai', 'Demonstrativ', 'mihai.demonstrativ'),
      (5, 'investor', 'Elena', 'Specimen', 'elena.specimen'), (6, 'owner', 'Radu', 'Fictiv', 'radu.fictiv'),
      (7, 'tenant', 'Ana', 'Mostră', 'ana.mostra'), (8, 'owner', 'George', 'Probă', 'george.proba')
    ) AS v(n, kind, first_name, last_name, mail);

  -- Cinci cereri, potrivite cu primele cinci anunțuri ale agentului.
  INSERT INTO public.requests (id, organization_id, contact_id, kind, title, property_type, budget_min, budget_max, currency, cities, areas, rooms_min, rooms_max, features, priority, status, source, notes, assigned_to, created_by, updated_by)
  SELECT _requests[g], _org, _contacts[g],
         (CASE WHEN p.transaction_kind = 'rent' THEN 'rent' ELSE 'buy' END)::public.request_kind,
         'Exemplu: ' || CASE WHEN p.transaction_kind = 'rent' THEN 'închiriere' ELSE 'cumpărare' END || coalesce(' în ' || nullif(btrim(p.city), ''), ''),
         p.property_type, round(coalesce(p.price, 50000) * 0.85), round(coalesce(p.price, 50000) * 1.10), coalesce(p.currency, 'EUR'),
         CASE WHEN nullif(btrim(p.city), '') IS NULL THEN ARRAY[]::text[] ELSE ARRAY[p.city] END, ARRAY[]::text[],
         p.rooms, p.rooms, ARRAY[]::text[], CASE WHEN g <= 2 THEN 'high' ELSE 'normal' END, 'active', 'Exemplu',
         'Cerere inventată, pentru demonstrație.', _agent, _agent, _agent
    FROM generate_series(1, least(5, _n)) g JOIN public.properties p ON p.id = _props[g];
  -- Fără alerte de potrivire: rândurile puse în așteptare de aceste cereri se scot pe loc.
  DELETE FROM public.active_match_queue WHERE organization_id = _org AND request_id = ANY (_requests);

  -- Douăsprezece lead-uri, în etape diferite.
  INSERT INTO public.leads (id, organization_id, contact_id, property_id, request_id, name, phone, email, source, stage, score, assigned_to, last_interaction_at, next_followup_at, notes, value, lost_reason, created_at, created_by, updated_by)
  SELECT _leads[v.n], _org, CASE WHEN v.n <= 8 THEN _contacts[v.n] END,
         CASE WHEN _n > 0 THEN _props[1 + (v.n - 1) % _n] END,
         CASE WHEN v.n <= least(5, _n) THEN _requests[v.n] END,
         v.name, '+1 202 555 01' || lpad(v.n::text, 2, '0'), v.mail || '@example.com', v.source, v.stage::public.lead_stage, v.score, _agent,
         now() - make_interval(days => v.ago), CASE WHEN v.stage IN ('won', 'lost') THEN NULL ELSE now() + make_interval(days => v.next) END,
         'Exemplu: ' || v.note, v.amount, v.lost, now() - make_interval(days => v.ago + 6), _agent, _agent
    FROM (VALUES
      (1, 'Ioana Exemplu', 'ioana.exemplu', 'Site agenție', 'viewing', 82, 1, 1, 'a cerut o vizionare în această săptămână.', 2400, NULL),
      (2, 'Andrei Model', 'andrei.model', 'Recomandare', 'offer', 88, 2, 2, 'a făcut o ofertă, așteaptă răspunsul proprietarului.', 3100, NULL),
      (3, 'Maria Test', 'maria.test', 'Telefon', 'qualified', 70, 3, 3, 'buget confirmat, caută mutare în două luni.', 650, NULL),
      (4, 'Mihai Demonstrativ', 'mihai.demonstrativ', 'Site agenție', 'negotiation', 91, 1, 1, 'negociază prețul, diferență mică.', 3600, NULL),
      (5, 'Elena Specimen', 'elena.specimen', 'Recomandare', 'contacted', 55, 4, 4, 'investiție, a primit două variante.', 2800, NULL),
      (6, 'Radu Fictiv', 'radu.fictiv', 'Telefon', 'won', 96, 9, 0, 'tranzacție încheiată.', 2900, NULL),
      (7, 'Ana Mostră', 'ana.mostra', 'Site agenție', 'viewing', 76, 2, 2, 'a văzut un apartament, mai vrea unul.', 700, NULL),
      (8, 'George Probă', 'george.proba', 'Recomandare', 'lost', 20, 14, 0, 'a renunțat.', NULL, 'A ales altă zonă'),
      (9, 'Paul Exemplu', 'paul.exemplu', 'Site agenție', 'new', 40, 0, 1, 'cerere nouă de pe site, încă nesunat.', NULL, NULL),
      (10, 'Diana Model', 'diana.model', 'Telefon', 'new', 35, 0, 1, 'a sunat pentru detalii, de revenit.', NULL, NULL),
      (11, 'Vlad Test', 'vlad.test', 'Recomandare', 'contacted', 58, 2, 3, 'a primit oferta, răspunde până vineri.', 1900, NULL),
      (12, 'Sorina Fictiv', 'sorina.fictiv', 'Site agenție', 'qualified', 66, 3, 4, 'credit aprobat în principiu.', 2200, NULL)
    ) AS v(n, name, mail, source, stage, score, ago, next, note, amount, lost);

  INSERT INTO public.lead_events (organization_id, lead_id, from_stage, to_stage, note, actor_id, created_at)
  SELECT _org, l.id, NULL::public.lead_stage, 'new'::public.lead_stage, 'Lead inventat, pentru demonstrație.', _agent, l.created_at FROM public.leads l WHERE l.id = ANY (_leads)
  UNION ALL
  SELECT _org, l.id, 'new'::public.lead_stage, l.stage, 'Exemplu: etapă schimbată.', _agent, l.last_interaction_at FROM public.leads l WHERE l.id = ANY (_leads) AND l.stage <> 'new';

  -- Vizionări în fiecare zi din următoarele 45 de zile: una la 11:00 și, din două în două zile, una la 17:30.
  _viewings := 0;
  FOR d IN 0..45 LOOP
    _at := ((_today + d)::timestamp + interval '11 hours') AT TIME ZONE 'Europe/Bucharest';
    _viewings := _viewings + 1;
    INSERT INTO public.activities (id, organization_id, kind, title, description, starts_at, ends_at, duration_minutes, done, status, contact_id, property_id, lead_id, assigned_to, created_by, updated_by)
    SELECT _acts[_viewings], _org, 'viewing'::public.activity_kind, 'Vizionare cu ' || l.name, 'Exemplu: vizionare inventată, pentru demonstrație.', _at, _at + interval '45 minutes', 45, false, 'planned'::public.activity_status,
           l.contact_id, l.property_id, l.id, _agent, _agent, _agent
      FROM public.leads l WHERE l.id = _leads[1 + d % 8];
    IF d % 2 = 0 THEN
      _at := ((_today + d)::timestamp + interval '17 hours 30 minutes') AT TIME ZONE 'Europe/Bucharest';
      _viewings := _viewings + 1;
      INSERT INTO public.activities (id, organization_id, kind, title, description, starts_at, ends_at, duration_minutes, done, status, contact_id, property_id, lead_id, assigned_to, created_by, updated_by)
      SELECT _acts[_viewings], _org, 'viewing'::public.activity_kind, 'Vizionare cu ' || l.name, 'Exemplu: vizionare inventată, pentru demonstrație.', _at, _at + interval '45 minutes', 45, false, 'planned'::public.activity_status,
             l.contact_id, l.property_id, l.id, _agent, _agent, _agent
        FROM public.leads l WHERE l.id = _leads[1 + (d + 3) % 8];
    END IF;
  END LOOP;

  -- Activități trecute și sarcini: apeluri, întâlniri, vizionări făcute, reveniri și notițe.
  INSERT INTO public.activities (id, organization_id, kind, title, description, starts_at, ends_at, duration_minutes, done, status, contact_id, property_id, lead_id, assigned_to, created_by, updated_by)
  SELECT _acts[100 + v.n], _org, v.kind::public.activity_kind, v.title || CASE WHEN v.named THEN ' ' || l.name ELSE '' END, 'Exemplu: ' || v.body,
         CASE WHEN v.kind = 'note' THEN NULL ELSE ((_today + v.day)::timestamp + make_interval(hours => v.hour)) AT TIME ZONE 'Europe/Bucharest' END,
         CASE WHEN v.kind = 'note' THEN NULL ELSE ((_today + v.day)::timestamp + make_interval(hours => v.hour, mins => v.mins)) AT TIME ZONE 'Europe/Bucharest' END,
         CASE WHEN v.kind = 'note' THEN NULL ELSE v.mins END, v.day < 0 OR v.kind = 'note', (CASE WHEN v.day < 0 OR v.kind = 'note' THEN 'done' ELSE 'planned' END)::public.activity_status,
         l.contact_id, l.property_id, l.id, _agent, _agent, _agent
    FROM (VALUES
      (1, 'call', 'Apel cu', true, 1, -1, 10, 15, 'a confirmat vizionarea.'),
      (2, 'viewing', 'Vizionare cu', true, 2, -2, 16, 45, 'i-a plăcut apartamentul, revine cu o ofertă.'),
      (3, 'meeting', 'Întâlnire cu', true, 4, -3, 12, 60, 'discuție despre preț și termene.'),
      (4, 'call', 'Apel cu', true, 5, -4, 9, 10, 'a cerut încă două variante.'),
      (5, 'viewing', 'Vizionare cu', true, 7, -5, 17, 45, 'vizionare făcută, mai vrea să vadă unul.'),
      (6, 'call', 'Apel cu', true, 3, -6, 11, 20, 'a confirmat bugetul.'),
      (7, 'followup', 'Revenire la', true, 11, 1, 10, 15, 'de sunat pentru răspunsul la ofertă.'),
      (8, 'followup', 'Revenire la', true, 9, 0, 15, 15, 'primul apel către un lead nou.'),
      (9, 'task', 'Pregătește documentele pentru', true, 2, 2, 9, 30, 'acte de pregătit înainte de ofertă.'),
      (10, 'task', 'Actualizează fotografiile anunțului', false, 6, 3, 14, 30, 'de refăcut două poze.'),
      (11, 'meeting', 'Întâlnire cu', true, 12, 4, 13, 60, 'discuție despre credit.'),
      (12, 'call', 'Apel cu', true, 10, 1, 12, 10, 'de revenit cu detalii.'),
      (13, 'note', 'Notiță despre', true, 1, 0, 0, 0, 'preferă etajele mijlocii și o zonă liniștită.'),
      (14, 'note', 'Notiță despre', true, 2, 0, 0, 0, 'plătește din economii, fără credit.'),
      (15, 'note', 'Notiță despre', true, 4, 0, 0, 0, 'vrea predarea până la sfârșitul lunii viitoare.'),
      (16, 'note', 'Notiță despre', true, 7, 0, 0, 0, 'are un animal de companie.'),
      (17, 'note', 'Notiță despre', true, 12, 0, 0, 0, 'răspunde mai ușor după ora 17.')
    ) AS v(n, kind, title, named, lead, day, hour, mins, body)
    JOIN public.leads l ON l.id = _leads[v.lead];

  -- Două contracte de închiriere de exemplu: unul în lucru, unul semnat de ambele părți. Fără CNP și fără acte.
  INSERT INTO public.contracts (id, organization_id, kind, title, status, body, data, price, currency, sent_at, signed_at, created_by, assigned_to)
  VALUES
    (_draft, _org, 'rent_agreement', 'Exemplu — Contract de închiriere, Str. Exemplului nr. 10', 'draft',
     public.review_demo_rental_body('Radu Fictiv (exemplu)', 'Maria Test (exemplu)', 'Str. Exemplului nr. 10, ap. 1, București (adresă de exemplu)', '2', '650', _ro_date, to_char(_today + 14, 'DD.MM.YYYY')),
     jsonb_build_object('fields', '{}'::jsonb, 'gdprNotice', NULL, 'viewingProperties', '[]'::jsonb, 'contractNumber', NULL, 'signingDate', _ro_date,
       'exclusiveProperty', NULL, 'negotiable', NULL, 'reviewDemo', true,
       'rental', jsonb_build_object('signingDate', _ro_date, 'destination', 'locuință', 'durationMonths', 12, 'startDate', to_char(_today + 14, 'YYYY-MM-DD'), 'deposit', 650, 'propertyAddress', 'Str. Exemplului nr. 10, ap. 1, București (adresă de exemplu)'),
       'inventory', jsonb_build_object('included', false, 'items', '[]'::jsonb, 'propertyAddress', 'Str. Exemplului nr. 10, ap. 1, București (adresă de exemplu)', 'handoverDate', to_char(_today + 14, 'YYYY-MM-DD'))),
     650, 'EUR', NULL, NULL, _agent, _agent),
    (_signed, _org, 'rent_agreement', 'Exemplu — Contract de închiriere semnat, Str. Modelului nr. 20', 'signed',
     public.review_demo_rental_body('George Probă (exemplu)', 'Ana Mostră (exemplu)', 'Str. Modelului nr. 20, ap. 2, București (adresă de exemplu)', '3', '900', to_char(_today - 2, 'DD.MM.YYYY'), to_char(_today + 5, 'DD.MM.YYYY')),
     jsonb_build_object('fields', '{}'::jsonb, 'gdprNotice', NULL, 'viewingProperties', '[]'::jsonb, 'contractNumber', NULL, 'signingDate', to_char(_today - 2, 'DD.MM.YYYY'),
       'exclusiveProperty', NULL, 'negotiable', NULL, 'reviewDemo', true,
       'rental', jsonb_build_object('signingDate', to_char(_today - 2, 'DD.MM.YYYY'), 'destination', 'locuință', 'durationMonths', 12, 'startDate', to_char(_today + 5, 'YYYY-MM-DD'), 'deposit', 900, 'propertyAddress', 'Str. Modelului nr. 20, ap. 2, București (adresă de exemplu)'),
       'inventory', jsonb_build_object('included', false, 'items', '[]'::jsonb, 'propertyAddress', 'Str. Modelului nr. 20, ap. 2, București (adresă de exemplu)', 'handoverDate', to_char(_today + 5, 'YYYY-MM-DD'))),
     900, 'EUR', now() - interval '2 days 3 hours', now() - interval '2 days', _agent, _agent);

  INSERT INTO public.contract_parties (id, contract_id, organization_id, role, full_name, phone, address, citizenship, sign_order, signed_at, signature_path)
  VALUES
    (public.review_demo_id(_org, 'party:draft:1'), _draft, _org, 'landlord', 'Radu Fictiv (exemplu)', '+1 202 555 0106', 'Str. Exemplului nr. 1, București (adresă de exemplu)', 'română', 1, NULL, NULL),
    (public.review_demo_id(_org, 'party:draft:2'), _draft, _org, 'tenant', 'Maria Test (exemplu)', '+1 202 555 0103', 'Str. Modelului nr. 2, București (adresă de exemplu)', 'română', 2, NULL, NULL),
    (public.review_demo_id(_org, 'party:signed:1'), _signed, _org, 'landlord', 'George Probă (exemplu)', '+1 202 555 0108', 'Str. Exemplului nr. 1, București (adresă de exemplu)', 'română', 1, now() - interval '2 days 1 hour', _org::text || '/demo/semnatura-proprietar.png'),
    (public.review_demo_id(_org, 'party:signed:2'), _signed, _org, 'tenant', 'Ana Mostră (exemplu)', '+1 202 555 0107', 'Str. Modelului nr. 2, București (adresă de exemplu)', 'română', 2, now() - interval '2 days', _org::text || '/demo/semnatura-chirias.png');

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values, created_by)
  VALUES (_org, _actor, 'review_demo.reset', 'organizations', _org,
          jsonb_build_object('properties_moved', _moved, 'viewings', _viewings, 'deletion_requests_cancelled', coalesce(array_length(_cancelled, 1), 0)), _actor);

  RETURN jsonb_build_object(
    'properties', _n, 'propertiesMoved', _moved, 'contacts', 8, 'requests', least(5, _n), 'leads', 12,
    'viewings', _viewings, 'activities', _viewings + 17, 'contracts', 2,
    'signedContractId', _signed, 'draftContractId', _draft,
    'cancelledDeletionUsers', coalesce(to_jsonb(_cancelled), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.review_demo_reset(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_demo_reset(uuid, uuid, uuid) TO service_role;
