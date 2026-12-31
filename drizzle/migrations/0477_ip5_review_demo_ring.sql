-- IP5 — agențiile demonstrative colaborează numai între ele, iar verificatorul vede mesajele, raportarea și blocarea.
-- Regula ține tot de marcaj (`organizations.review_demo`). Totul este aditiv: nicio dată reală nu este ștearsă.

-- Agenția pereche a unei agenții demonstrative: cu cine colaborează verificatorul. Arată spre agenția pe lângă care a fost făcută.
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS review_demo_partner_of uuid REFERENCES public.organizations(id) ON DELETE CASCADE;
COMMENT ON COLUMN public.organizations.review_demo_partner_of IS 'IP5: agenție pereche, cu date inventate, a agenției demonstrative arătate. Fără firmă reală și fără conturi în care se poate intra.';

-- Aceleași propoziții ca în `src/lib/review-demo.ts` (comparate într-un test).
CREATE OR REPLACE FUNCTION public.review_demo_message(_kind text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE _kind
    WHEN 'publish' THEN 'Aceasta este o agenție demonstrativă. Publicarea, programarea și promovarea pe portaluri sunt oprite, iar anunțurile ei nu ajung pe niciun portal.'
    WHEN 'activation' THEN 'Aceasta este o agenție demonstrativă. Activarea portalurilor și a feedurilor este oprită.'
    WHEN 'collaboration' THEN 'Aceasta este o agenție demonstrativă. Colaborează numai cu altă agenție demonstrativă, nu cu agenții reale.'
    WHEN 'import' THEN 'Aceasta este o agenție demonstrativă. Importul unei oferte din Colaborare în portofoliu este oprit.'
    WHEN 'message' THEN 'Aceasta este o agenție demonstrativă. E-mailurile, SMS-urile și mesajele WhatsApp către clienți nu se trimit: contactele ei sunt exemple.'
    WHEN 'remote_sign' THEN 'Aceasta este o agenție demonstrativă. Semnarea la distanță este oprită. Semnarea pe ecran, din aplicația de telefon („Semnează pe loc”), funcționează.'
    WHEN 'chat' THEN 'Aceasta este o agenție demonstrativă. Chatul cu agenți din alte agenții este oprit.'
    ELSE 'Aceasta este o agenție demonstrativă. Acțiunea este oprită.'
  END
$$;

-- Două agenții pot colabora numai dacă sunt amândouă demonstrative sau niciuna.
CREATE OR REPLACE FUNCTION public.review_demo_ring_allows(_a uuid, _b uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.org_is_review_demo(_a) = public.org_is_review_demo(_b)
$$;
REVOKE ALL ON FUNCTION public.review_demo_ring_allows(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_demo_ring_allows(uuid, uuid) TO authenticated, service_role;

-- Marcajul și legătura de pereche le schimbă numai platforma. O agenție pereche este mereu demonstrativă.
-- Setarea de colaborare rămâne oprită: toate celelalte citiri (statistici, analize, liste) o exclud în continuare;
-- colaborarea dintre agențiile demonstrative se sprijină pe marcaj.
CREATE OR REPLACE FUNCTION public.organizations_review_demo_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.review_demo IS DISTINCT FROM OLD.review_demo OR NEW.review_demo_partner_of IS DISTINCT FROM OLD.review_demo_partner_of)
     AND auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Marcajul de agenție demonstrativă poate fi schimbat doar de platformă.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' AND (NEW.review_demo OR NEW.review_demo_partner_of IS NOT NULL) AND auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Marcajul de agenție demonstrativă poate fi schimbat doar de platformă.' USING ERRCODE = '42501';
  END IF;
  IF NEW.review_demo_partner_of IS NOT NULL THEN NEW.review_demo := true; END IF;
  IF NEW.review_demo THEN
    NEW.collaboration_enabled := false;
    NEW.collaboration_auto_enabled := false;
    NEW.public_profile_enabled := false;
    NEW.public_partner_enabled := false;
    NEW.public_hidden_by_admin := true;
  END IF;
  RETURN NEW;
END $$;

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
    -- IP5: o propunere leagă numai două agenții demonstrative sau două agenții obișnuite.
    IF NOT public.review_demo_ring_allows((_row->>'owner_organization_id')::uuid, (_row->>'requester_organization_id')::uuid) THEN
      RAISE EXCEPTION '%', public.review_demo_message('collaboration') USING ERRCODE = '42501';
    END IF;
  ELSIF _what = 'collaboration_message' THEN
    SELECT p.owner_organization_id, p.requester_organization_id INTO _a, _b FROM public.collaboration_proposals p WHERE p.id = (_row->>'proposal_id')::uuid;
    IF NOT public.review_demo_ring_allows(_a, _b) OR NOT public.review_demo_ring_allows((_row->>'sender_organization_id')::uuid, _a) THEN
      RAISE EXCEPTION '%', public.review_demo_message('collaboration') USING ERRCODE = '42501';
    END IF;
  ELSIF _what = 'collaboration_import' THEN
    _a := (_row->>'organization_id')::uuid; _b := (_row->>'source_organization_id')::uuid;
    IF public.org_is_review_demo(_a) AND public.org_is_review_demo(_b) THEN
      RAISE EXCEPTION '%', public.review_demo_message('import') USING ERRCODE = '42501';
    ELSIF public.org_is_review_demo(_a) OR public.org_is_review_demo(_b) THEN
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

-- Statisticile din SuperAdmin tratează agențiile demonstrative ca pe cele de probă: apar numai cu „include demo”.
DO $$
DECLARE r record; _def text; _new text;
BEGIN
  FOR r IN SELECT p.oid, p.proname FROM pg_proc p
            WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('superadmin_agency_stats', 'superadmin_inactive_agencies', 'superadmin_platform_totals') LOOP
    _def := pg_get_functiondef(r.oid);
    IF position('review_demo' in _def) > 0 THEN CONTINUE; END IF;
    _new := replace(_def, 'not coalesce(o.is_demo,false))', 'not (coalesce(o.is_demo,false) or coalesce(o.review_demo,false)))');
    _new := replace(_new, 'not coalesce(is_demo,false))', 'not (coalesce(is_demo,false) or coalesce(review_demo,false)))');
    IF _new = _def THEN RAISE EXCEPTION 'IP5: funcția % nu are filtrul așteptat pentru agențiile de probă.', r.proname; END IF;
    EXECUTE _new;
  END LOOP;
END $$;

-- Datele de colaborare ale agenției demonstrative: agenția pereche, patru oferte ale ei, o propunere trimisă și una primită.
-- Nu trimite nimic: fără notificări, fără e-mailuri, fără portaluri. Nu atinge nicio agenție nemarcată.
CREATE OR REPLACE FUNCTION public.review_demo_collab_reset(_org uuid, _agent uuid, _actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _partner uuid := public.review_demo_id(_org, 'partner-org');
  _tech uuid := public.review_demo_id(_org, 'partner-user');
  _offers uuid[]; _mine uuid; _contact uuid; _lead uuid; _unblocked int := 0; _proposals int := 0; _messages int := 0;
  _out uuid := public.review_demo_id(_org, 'proposal:out'); _in uuid := public.review_demo_id(_org, 'proposal:in');
BEGIN
  PERFORM 1 FROM public.organizations WHERE id = _org AND review_demo AND review_demo_partner_of IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Datele demo se refac numai pentru o agenție marcată ca demonstrativă.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _agent AND organization_id = _org) THEN
    RAISE EXCEPTION 'Agentul demo nu face parte din agenția demonstrativă.' USING ERRCODE = '42501';
  END IF;

  -- Agenția pereche: fără firmă, fără CUI, fără date de contact, ascunsă de marcaj din orice listă publică.
  INSERT INTO public.organizations (id, name, slug, city, county, plan, status, review_demo, review_demo_partner_of, created_by_superadmin, created_by, updated_by)
  VALUES (_partner, 'Agenția Model (demo)', 'agentia-model-demo-' || left(_partner::text, 8), 'București', 'București', 'unlimited', 'active'::public.org_status, true, _org, true, _actor, _actor)
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, status = 'active'::public.org_status, archived_at = NULL, review_demo = true, review_demo_partner_of = _org, updated_by = _actor;

  -- Autorul mesajelor ei: un rând de profil fără cont de intrare (nu există utilizator, deci nici parolă), inactiv, cu adresă @example.com.
  INSERT INTO public.profiles (id, organization_id, full_name, email, is_active)
  VALUES (_tech, _partner, 'Agent Model (demo)', 'agent.model@example.com', false)
  ON CONFLICT (id) DO UPDATE SET organization_id = _partner, full_name = EXCLUDED.full_name, email = EXCLUDED.email, is_active = false;

  -- Patru oferte de colaborare inventate, nepublicate.
  SELECT array_agg(public.review_demo_id(_org, 'offer:' || g) ORDER BY g) INTO _offers FROM generate_series(1, 4) g;
  INSERT INTO public.properties (id, organization_id, reference, title, description, property_type, transaction_kind, status, publish_status, price, currency,
      for_sale, for_rent, sale_price, rent_price, rooms, bathrooms, surface, usable_surface, floor, build_year, city, county, district, features, utilities,
      collaboration, collab_commission_percent, collab_terms, assigned_to, created_by, updated_by)
  SELECT _offers[v.n], _partner, 'DEMO-' || v.n, v.title, 'Ofertă de exemplu, pentru demonstrație. ' || v.body, v.kind, v.deal::public.transaction_kind, 'active'::public.property_status, 'unpublished',
         v.price, 'EUR', v.deal = 'sale', v.deal = 'rent', CASE WHEN v.deal = 'sale' THEN v.price END, CASE WHEN v.deal = 'rent' THEN v.price END,
         v.rooms, v.baths, v.surface, v.surface, v.floor, v.built, 'București', 'București', v.district, ARRAY[]::text[], ARRAY['Curent electric', 'Apă', 'Canalizare', 'Gaz'],
         true, 50, 'Comision împărțit în mod egal (exemplu).', _tech, _tech, _tech
    FROM (VALUES
      (1, 'Apartament 2 camere luminos, exemplu', 'apartment', 'sale', 89000, 2, 1, 54, 3, 2019, 'Zona Exemplu Nord', 'Living cu ferestre mari, bucătărie separată și balcon. Adresa și datele sunt inventate.'),
      (2, 'Casă cu grădină, exemplu', 'house', 'sale', 215000, 4, 2, 140, 0, 2021, 'Zona Exemplu Vest', 'Casă pe două niveluri, cu living deschis spre grădină și garaj. Adresa și datele sunt inventate.'),
      (3, 'Garsonieră mobilată de închiriat, exemplu', 'studio', 'rent', 380, 1, 1, 32, 2, 2017, 'Zona Exemplu Centru', 'Garsonieră mobilată și utilată, gata de mutat. Adresa și datele sunt inventate.'),
      (4, 'Apartament 3 camere cu balcon, exemplu', 'apartment', 'sale', 132000, 3, 2, 78, 5, 2020, 'Zona Exemplu Sud', 'Trei camere decomandate, două băi și balcon. Adresa și datele sunt inventate.')
    ) AS v(n, title, kind, deal, price, rooms, baths, surface, floor, built, district, body)
  ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description, property_type = EXCLUDED.property_type, transaction_kind = EXCLUDED.transaction_kind,
      status = EXCLUDED.status, price = EXCLUDED.price, currency = EXCLUDED.currency, for_sale = EXCLUDED.for_sale, for_rent = EXCLUDED.for_rent, sale_price = EXCLUDED.sale_price,
      rent_price = EXCLUDED.rent_price, rooms = EXCLUDED.rooms, bathrooms = EXCLUDED.bathrooms, surface = EXCLUDED.surface, usable_surface = EXCLUDED.usable_surface, floor = EXCLUDED.floor,
      build_year = EXCLUDED.build_year, city = EXCLUDED.city, county = EXCLUDED.county, district = EXCLUDED.district, collaboration = true,
      collab_commission_percent = EXCLUDED.collab_commission_percent, collab_terms = EXCLUDED.collab_terms, assigned_to = _tech, updated_by = _tech;

  -- Fotografii generice, câte două pe ofertă; fișierele stau în folderul agenției pereche.
  INSERT INTO public.property_images (id, organization_id, property_id, url, storage_path, position, is_primary, include_in_publish, is_confidential, alt, width, height, created_by)
  SELECT public.review_demo_id(_org, 'offer-image:' || g || ':' || s.letter), _partner, _offers[g],
         _partner::text || '/demo/oferta-' || g || '-' || s.letter || '.jpg', _partner::text || '/demo/oferta-' || g || '-' || s.letter || '.jpg',
         s.pos, s.pos = 0, true, false, 'Fotografie de exemplu', 1280, 960, _tech
    FROM generate_series(1, 4) g CROSS JOIN (VALUES ('a', 0), ('b', 1)) AS s(letter, pos)
  ON CONFLICT (id) DO UPDATE SET property_id = EXCLUDED.property_id, url = EXCLUDED.url, storage_path = EXCLUDED.storage_path, position = EXCLUDED.position,
      is_primary = EXCLUDED.is_primary, include_in_publish = true, is_confidential = false;

  -- O blocare dintre cele două agenții este ridicată.
  UPDATE public.collaboration_blocks SET removed_at = now(), removed_by = _actor
   WHERE removed_at IS NULL AND ((blocker_organization_id = _org AND blocked_organization_id = _partner) OR (blocker_organization_id = _partner AND blocked_organization_id = _org));
  GET DIAGNOSTICS _unblocked = ROW_COUNT;

  -- Propunerile dintre cele două agenții (și mesajele lor) se scriu din nou. Propunerile cu alte agenții nu sunt atinse.
  DELETE FROM public.collaboration_proposals
   WHERE (owner_organization_id = _org AND requester_organization_id = _partner) OR (owner_organization_id = _partner AND requester_organization_id = _org);

  SELECT c.id INTO _contact FROM public.contacts c WHERE c.id = public.review_demo_id(_org, 'contact:1') AND c.organization_id = _org;
  SELECT l.id INTO _lead FROM public.leads l WHERE l.id = public.review_demo_id(_org, 'lead:1') AND l.organization_id = _org;
  SELECT p.id INTO _mine FROM public.properties p
   WHERE p.organization_id = _org AND p.assigned_to = _agent AND p.deleted_at IS NULL ORDER BY p.reference, p.id LIMIT 1;

  -- Trimisă de agentul demo, pentru prima ofertă a agenției pereche.
  INSERT INTO public.collaboration_proposals (id, property_id, owner_organization_id, requester_organization_id, requester_user_id, contact_id, lead_id, client_label, message, status, created_at, updated_at)
  VALUES (_out, _offers[1], _partner, _org, _agent, _contact, _lead, 'Ioana Exemplu',
          'Exemplu: am o clientă interesată de acest apartament. Putem stabili o vizionare săptămâna aceasta?', 'accepted', now() - interval '2 days', now() - interval '3 hours');
  INSERT INTO public.collaboration_messages (id, proposal_id, sender_id, sender_organization_id, body, created_at) VALUES
    (public.review_demo_id(_org, 'message:out:1'), _out, _agent, _org, 'Bună ziua! Clienta mea caută un apartament cu două camere în zonă. Se poate o vizionare joi după-amiază? (mesaj de exemplu)', now() - interval '2 days'),
    (public.review_demo_id(_org, 'message:out:2'), _out, _tech, _partner, 'Bună ziua! Da, joi la 17:00 apartamentul este liber. Ne vedem la adresa din ofertă. (mesaj de exemplu)', now() - interval '1 day 20 hours'),
    (public.review_demo_id(_org, 'message:out:3'), _out, _agent, _org, 'Mulțumesc, confirm joi la 17:00. Comisionul rămâne cel din ofertă? (mesaj de exemplu)', now() - interval '1 day 2 hours'),
    (public.review_demo_id(_org, 'message:out:4'), _out, _tech, _partner, 'Da, comisionul se împarte în mod egal, cum scrie în ofertă. (mesaj de exemplu)', now() - interval '3 hours');
  _proposals := 1; _messages := 4;

  -- Primită de agentul demo, pentru primul lui anunț.
  IF _mine IS NOT NULL THEN
    INSERT INTO public.collaboration_proposals (id, property_id, owner_organization_id, requester_organization_id, requester_user_id, client_label, message, status, created_at, updated_at)
    VALUES (_in, _mine, _org, _partner, _tech, 'Client Exemplu',
            'Exemplu: am un client care caută acest tip de proprietate. Mai este disponibilă?', 'pending', now() - interval '1 day', now() - interval '2 hours');
    INSERT INTO public.collaboration_messages (id, proposal_id, sender_id, sender_organization_id, body, created_at) VALUES
      (public.review_demo_id(_org, 'message:in:1'), _in, _tech, _partner, 'Bună ziua! Am un client pentru acest anunț. Mai este disponibil? (mesaj de exemplu)', now() - interval '1 day'),
      (public.review_demo_id(_org, 'message:in:2'), _in, _agent, _org, 'Bună ziua! Da, este disponibil. Când ar putea veni la vizionare? (mesaj de exemplu)', now() - interval '20 hours'),
      (public.review_demo_id(_org, 'message:in:3'), _in, _tech, _partner, 'Sâmbătă dimineață, dacă se poate. Revin cu ora exactă. (mesaj de exemplu)', now() - interval '2 hours');
    _proposals := 2; _messages := 7;
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values, created_by)
  VALUES (_org, _actor, 'review_demo.collaboration_reset', 'organizations', _partner,
          jsonb_build_object('offers', 4, 'proposals', _proposals, 'messages', _messages, 'blocks_removed', _unblocked), _actor);

  RETURN jsonb_build_object('partnerId', _partner, 'offers', 4, 'proposals', _proposals, 'messages', _messages, 'blocksRemoved', _unblocked);
END $$;
REVOKE ALL ON FUNCTION public.review_demo_collab_reset(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_demo_collab_reset(uuid, uuid, uuid) TO service_role;

-- „Refă datele demo”: datele agentului și cele de colaborare, într-o singură tranzacție.
CREATE OR REPLACE FUNCTION public.review_demo_reset_all(_org uuid, _agent uuid, _actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE _base jsonb; _collab jsonb;
BEGIN
  IF EXISTS (SELECT 1 FROM public.organizations WHERE id = _org AND review_demo_partner_of IS NOT NULL) THEN
    RAISE EXCEPTION 'Datele demo se refac din agenția demonstrativă a verificatorului, nu din agenția ei pereche.' USING ERRCODE = '42501';
  END IF;
  _base := public.review_demo_reset(_org, _agent, _actor);
  _collab := public.review_demo_collab_reset(_org, _agent, _actor);
  RETURN _base || jsonb_build_object('collaboration', _collab);
END $$;
REVOKE ALL ON FUNCTION public.review_demo_reset_all(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_demo_reset_all(uuid, uuid, uuid) TO service_role;
