-- CD1: Colaborare fără duplicate. Gruparea stă separat de `properties` (nimic nu se rescrie acolo):
-- `collaboration_offer_index` are câte un rând pentru fiecare ofertă aflată acum în Colaborare, cu grupul ei
-- și cu „reprezentanta” grupului. O ofertă este ascunsă când reprezentanta ei este altă ofertă.
CREATE TABLE public.collaboration_offer_index (
  property_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  base_key text NOT NULL,
  family_id uuid NOT NULL,
  price_key text,
  is_original boolean NOT NULL,
  listed_at timestamptz NOT NULL,
  group_key text NOT NULL,
  representative_id uuid NOT NULL,
  hidden boolean GENERATED ALWAYS AS (representative_id <> property_id) STORED,
  refreshed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX collaboration_offer_index_bucket_idx ON public.collaboration_offer_index (organization_id, base_key);
CREATE INDEX collaboration_offer_index_hidden_idx ON public.collaboration_offer_index (organization_id) WHERE hidden;
ALTER TABLE public.collaboration_offer_index ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.collaboration_offer_index FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.collaboration_offer_index TO service_role;

-- Regula de duplicat, într-un singur loc. `base_key`: tip, tranzacție, camere, etaj și suprafață rotunjită la 1 mp
-- (la terenuri suprafața terenului și localitatea; la case, și localitatea). `price_key` există numai cu suprafață și preț.
CREATE FUNCTION public.collaboration_offer_key(p public.properties, OUT eligible boolean, OUT base_key text, OUT price_key text)
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE s numeric; tx text; place text := '';
BEGIN
  eligible := p.collaboration IS TRUE AND p.deleted_at IS NULL
    AND p.status::text IN ('active','reserved','negotiation')
    AND NOT (p.development_id IS NOT NULL AND p.cloned_from_property_id IS NOT NULL);
  s := CASE WHEN p.property_type = 'land' THEN p.land_surface ELSE p.surface END;
  tx := CASE WHEN p.for_sale AND p.for_rent THEN 'both' WHEN p.for_rent THEN 'rent' WHEN p.for_sale THEN 'sale' ELSE p.transaction_kind::text END;
  IF p.property_type IN ('land','house','villa') THEN
    place := lower(regexp_replace(btrim(coalesce(p.city, '')), '\s+', ' ', 'g'));
  END IF;
  base_key := concat_ws('|', coalesce(p.property_type, ''), coalesce(tx, ''), coalesce(p.rooms::text, ''), coalesce(p.floor::text, ''), coalesce(round(s)::text, ''), place);
  price_key := CASE WHEN s IS NOT NULL AND p.price IS NOT NULL THEN round(p.price, 2)::text || ' ' || coalesce(p.currency, '') END;
END $$;

-- Familia de clone: originalul din capătul lanțului `cloned_from_property_id`.
CREATE FUNCTION public.collaboration_family_root(_id uuid, _parent uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE cur uuid := _id; nxt uuid := _parent; i integer := 0;
BEGIN
  WHILE nxt IS NOT NULL AND i < 25 LOOP
    cur := nxt; i := i + 1;
    SELECT cloned_from_property_id INTO nxt FROM public.properties WHERE id = cur;
    IF NOT FOUND THEN EXIT; END IF;
  END LOOP;
  RETURN cur;
END $$;

-- Recalculează grupurile și reprezentantele unui singur „raft” (aceeași agenție, același `base_key`).
-- Ordinea reprezentantei: propunere în lucru sau acceptată, originalul, mai multe poze, cea mai veche, apoi id.
CREATE FUNCTION public.collaboration_offer_refresh(_org uuid, _base text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('cd1:' || _org::text || '/' || _base, 0));
  DELETE FROM public.collaboration_offer_index i
   WHERE i.organization_id = _org AND i.base_key = _base
     AND NOT EXISTS (SELECT 1 FROM public.properties p WHERE p.id = i.property_id);
  UPDATE public.collaboration_offer_index i SET group_key = i.property_id::text
   WHERE i.organization_id = _org AND i.base_key = _base AND i.group_key <> i.property_id::text;
  LOOP
    WITH m AS (
      SELECT i.property_id,
             least(min(i.group_key) OVER (PARTITION BY i.family_id),
                   CASE WHEN i.price_key IS NOT NULL THEN min(i.group_key) OVER (PARTITION BY i.price_key) END) AS g
        FROM public.collaboration_offer_index i
       WHERE i.organization_id = _org AND i.base_key = _base)
    UPDATE public.collaboration_offer_index i SET group_key = m.g
      FROM m WHERE i.property_id = m.property_id AND m.g < i.group_key;
    EXIT WHEN NOT FOUND;
  END LOOP;
  WITH s AS (
    SELECT i.property_id, i.group_key, i.is_original, i.listed_at,
           EXISTS (SELECT 1 FROM public.collaboration_proposals c
                    WHERE c.property_id = i.property_id AND c.status IN ('pending','accepted','viewing')) AS busy,
           (SELECT count(*) FROM public.property_images g
             WHERE g.property_id = i.property_id AND g.is_confidential IS NOT TRUE) AS photos
      FROM public.collaboration_offer_index i
     WHERE i.organization_id = _org AND i.base_key = _base),
  r AS (
    SELECT s.property_id,
           first_value(s.property_id) OVER (PARTITION BY s.group_key
             ORDER BY s.busy DESC, s.is_original DESC, s.photos DESC, s.listed_at ASC, s.property_id::text ASC) AS rep
      FROM s)
  UPDATE public.collaboration_offer_index i SET representative_id = r.rep, refreshed_at = now()
    FROM r WHERE i.property_id = r.property_id AND i.representative_id IS DISTINCT FROM r.rep;
END $$;

-- Rafturile atinse de o instrucțiune se țin minte pe tranzacție și se recalculează o singură dată, la sfârșitul ei.
CREATE FUNCTION public.collaboration_offer_mark(_org uuid, _base text) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE cur text := coalesce(current_setting('habitoo.collab_dirty', true), '');
        item text := _org::text || '/' || replace(_base, E'\n', ' ') || E'\n';
BEGIN
  IF position(item IN cur) = 0 THEN PERFORM set_config('habitoo.collab_dirty', cur || item, true); END IF;
END $$;

CREATE FUNCTION public.collaboration_offer_index_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE was public.collaboration_offer_index%ROWTYPE; k record; fam uuid; pid uuid;
BEGIN
  BEGIN
    pid := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
    SELECT * INTO was FROM public.collaboration_offer_index WHERE property_id = pid;
    IF TG_OP <> 'DELETE' THEN SELECT * INTO k FROM public.collaboration_offer_key(NEW); END IF;
    IF TG_OP = 'DELETE' OR NOT k.eligible THEN
      IF was.property_id IS NOT NULL THEN
        DELETE FROM public.collaboration_offer_index WHERE property_id = pid;
        PERFORM public.collaboration_offer_mark(was.organization_id, was.base_key);
      END IF;
      RETURN NULL;
    END IF;
    fam := public.collaboration_family_root(NEW.id, NEW.cloned_from_property_id);
    IF was.property_id IS NOT NULL AND was.organization_id = NEW.organization_id AND was.base_key = k.base_key
       AND was.family_id = fam AND was.price_key IS NOT DISTINCT FROM k.price_key
       AND was.is_original = (NEW.cloned_from_property_id IS NULL) THEN
      RETURN NULL;
    END IF;
    INSERT INTO public.collaboration_offer_index (property_id, organization_id, base_key, family_id, price_key, is_original, listed_at, group_key, representative_id)
    VALUES (NEW.id, NEW.organization_id, k.base_key, fam, k.price_key, NEW.cloned_from_property_id IS NULL, NEW.created_at, NEW.id::text, NEW.id)
    ON CONFLICT (property_id) DO UPDATE SET organization_id = EXCLUDED.organization_id, base_key = EXCLUDED.base_key,
      family_id = EXCLUDED.family_id, price_key = EXCLUDED.price_key, is_original = EXCLUDED.is_original,
      group_key = EXCLUDED.group_key, representative_id = EXCLUDED.representative_id;
    PERFORM public.collaboration_offer_mark(NEW.organization_id, k.base_key);
    IF was.property_id IS NOT NULL AND (was.organization_id <> NEW.organization_id OR was.base_key <> k.base_key) THEN
      PERFORM public.collaboration_offer_mark(was.organization_id, was.base_key);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- Gruparea nu oprește niciodată salvarea unui anunț.
    RAISE WARNING 'collaboration_offer_index_row: %', SQLERRM;
  END;
  RETURN NULL;
END $$;

CREATE FUNCTION public.collaboration_offer_index_flush() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE cur text := coalesce(current_setting('habitoo.collab_dirty', true), ''); item text;
BEGIN
  IF cur = '' THEN RETURN NULL; END IF;
  PERFORM set_config('habitoo.collab_dirty', '', true);
  BEGIN
    FOR item IN SELECT DISTINCT x FROM unnest(string_to_array(cur, E'\n')) AS x WHERE x <> '' ORDER BY x LOOP
      PERFORM public.collaboration_offer_refresh(left(item, 36)::uuid, substr(item, 38));
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'collaboration_offer_index_flush: %', SQLERRM;
  END;
  RETURN NULL;
END $$;

CREATE TRIGGER properties_zz_collaboration_index
  AFTER INSERT OR DELETE OR UPDATE OF collaboration, deleted_at, status, property_type, transaction_kind, for_sale, for_rent,
    rooms, floor, surface, land_surface, city, price, currency, development_id, cloned_from_property_id, organization_id
  ON public.properties FOR EACH ROW EXECUTE FUNCTION public.collaboration_offer_index_row();
CREATE TRIGGER properties_zz_collaboration_index_flush
  AFTER INSERT OR DELETE OR UPDATE OF collaboration, deleted_at, status, property_type, transaction_kind, for_sale, for_rent,
    rooms, floor, surface, land_surface, city, price, currency, development_id, cloned_from_property_id, organization_id
  ON public.properties FOR EACH STATEMENT EXECUTE FUNCTION public.collaboration_offer_index_flush();

-- O propunere nouă sau o schimbare de stare poate muta reprezentanta grupului.
CREATE FUNCTION public.collaboration_offer_index_proposal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE i record;
BEGIN
  BEGIN
    FOR i IN SELECT DISTINCT organization_id, base_key FROM public.collaboration_offer_index
              WHERE property_id = NEW.property_id OR (TG_OP = 'UPDATE' AND property_id = OLD.property_id)
              ORDER BY 1, 2 LOOP
      PERFORM public.collaboration_offer_refresh(i.organization_id, i.base_key);
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'collaboration_offer_index_proposal: %', SQLERRM;
  END;
  RETURN NULL;
END $$;
CREATE TRIGGER collaboration_proposals_offer_index
  AFTER INSERT OR UPDATE OF status, property_id ON public.collaboration_proposals
  FOR EACH ROW EXECUTE FUNCTION public.collaboration_offer_index_proposal();

-- Câmp calculat pentru citiri: oferta se vede în Colaborare când nu este reprezentată de alta.
CREATE FUNCTION public.collaboration_visible(p public.properties) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.collaboration_offer_index i WHERE i.property_id = p.id AND i.hidden)
$$;

-- Reprezentanta pe care ar avea-o un anunț dacă ar intra acum în Colaborare (NULL = niciuna).
CREATE FUNCTION public.collaboration_duplicate_of(_property uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.properties%ROWTYPE; k record; fam uuid; rep uuid;
BEGIN
  SELECT * INTO p FROM public.properties WHERE id = _property;
  IF NOT FOUND OR (p.development_id IS NOT NULL AND p.cloned_from_property_id IS NOT NULL) THEN RETURN NULL; END IF;
  SELECT * INTO k FROM public.collaboration_offer_key(p);
  fam := public.collaboration_family_root(p.id, p.cloned_from_property_id);
  SELECT i.representative_id INTO rep
    FROM public.collaboration_offer_index i
   WHERE i.organization_id = p.organization_id AND i.base_key = k.base_key AND i.property_id <> p.id
     AND (i.family_id = fam OR (k.price_key IS NOT NULL AND i.price_key = k.price_key))
   ORDER BY i.property_id::text LIMIT 1;
  IF rep = p.id THEN RETURN NULL; END IF;
  RETURN rep;
END $$;

REVOKE ALL ON FUNCTION public.collaboration_offer_key(public.properties) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.collaboration_family_root(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.collaboration_offer_refresh(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.collaboration_offer_mark(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.collaboration_offer_index_row() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.collaboration_offer_index_flush() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.collaboration_offer_index_proposal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.collaboration_visible(public.properties) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.collaboration_duplicate_of(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.collaboration_offer_key(public.properties) TO service_role;
GRANT EXECUTE ON FUNCTION public.collaboration_family_root(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.collaboration_offer_refresh(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.collaboration_visible(public.properties) TO service_role;
GRANT EXECUTE ON FUNCTION public.collaboration_duplicate_of(uuid) TO service_role;

-- Ofertele existente: numai citire din `properties`, scriere numai în tabelul nou.
INSERT INTO public.collaboration_offer_index (property_id, organization_id, base_key, family_id, price_key, is_original, listed_at, group_key, representative_id)
SELECT p.id, p.organization_id, k.base_key, public.collaboration_family_root(p.id, p.cloned_from_property_id), k.price_key,
       p.cloned_from_property_id IS NULL, p.created_at, p.id::text, p.id
  FROM public.properties p CROSS JOIN LATERAL public.collaboration_offer_key(p) k
 WHERE p.collaboration IS TRUE AND k.eligible;
DO $$
DECLARE b record;
BEGIN
  FOR b IN SELECT DISTINCT organization_id, base_key FROM public.collaboration_offer_index ORDER BY 1, 2 LOOP
    PERFORM public.collaboration_offer_refresh(b.organization_id, b.base_key);
  END LOOP;
END $$;
