-- SY3: copiile din ansambluri preiau pozele anunțului original.
-- Nu aliniază galeriile copiilor existente: sincronizarea pornește doar la schimbări ulterioare ale pozelor originalului.
-- Fără programare nouă: lucrătorul rulează în cel existent al clonării în ansamblu (pornit la cerere și o dată pe minut).

-- Copiile ale căror poze trebuie aliniate. Baza de date doar notează cererea; fișierele se copiază în fundal.
CREATE TABLE IF NOT EXISTS public.property_copy_image_sync_queue (
  copy_id uuid PRIMARY KEY REFERENCES public.properties(id) ON DELETE CASCADE,
  original_id uuid NOT NULL,
  organization_id uuid,
  requested_by uuid,
  requested_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  last_attempt_at timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz
);
CREATE INDEX IF NOT EXISTS property_copy_image_sync_queue_due_idx ON public.property_copy_image_sync_queue (next_attempt_at);
REVOKE ALL ON public.property_copy_image_sync_queue FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.property_copy_image_sync_queue TO authenticated;
GRANT ALL ON public.property_copy_image_sync_queue TO service_role;
ALTER TABLE public.property_copy_image_sync_queue ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS property_copy_image_sync_queue_superadmin ON public.property_copy_image_sync_queue;
CREATE POLICY property_copy_image_sync_queue_superadmin ON public.property_copy_image_sync_queue
  FOR SELECT TO authenticated USING (public.is_superadmin());

-- Fișierele copiilor care trebuie șterse din stocare (doar fișiere din folderul unei copii).
CREATE TABLE IF NOT EXISTS public.property_copy_image_removals (
  path text PRIMARY KEY,
  organization_id uuid,
  copy_id uuid,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  next_attempt_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.property_copy_image_removals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.property_copy_image_removals TO authenticated;
GRANT ALL ON public.property_copy_image_removals TO service_role;
ALTER TABLE public.property_copy_image_removals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS property_copy_image_removals_superadmin ON public.property_copy_image_removals;
CREATE POLICY property_copy_image_removals_superadmin ON public.property_copy_image_removals
  FOR SELECT TO authenticated USING (public.is_superadmin());

-- Un fișier se șterge doar dacă nu mai e folosit de nicio poză.
CREATE INDEX IF NOT EXISTS property_images_storage_path_idx ON public.property_images (storage_path) WHERE storage_path IS NOT NULL;

-- Galeria pe care trebuie să o aibă copia: pozele originalului, în ordinea lui, cu fișiere în folderul copiei
-- (același nume de fișier ca la clonare).
CREATE OR REPLACE FUNCTION public.property_copy_images_desired(_copy_id uuid)
RETURNS TABLE (source_id uuid, pos integer, source_path text, target_path text, target_url text, is_confidential boolean,
               include_in_publish boolean, alt text, width integer, height integer, source_url text, is_floor_plan boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH src AS (
    SELECT i.*, c.organization_id AS copy_org, regexp_replace(i.storage_path, '^.*/', '') AS base,
           row_number() OVER (PARTITION BY regexp_replace(i.storage_path, '^.*/', '') ORDER BY i.created_at, i.id) AS dup,
           row_number() OVER (ORDER BY i.position ASC NULLS LAST, i.created_at ASC, i.id ASC) - 1 AS ord
      FROM public.properties c JOIN public.property_images i ON i.property_id = c.cloned_from_property_id
     WHERE c.id = _copy_id
  ), named AS (
    SELECT s.*, CASE WHEN s.storage_path IS NOT NULL
                     THEN s.copy_org::text || '/' || _copy_id::text || '/' || CASE WHEN s.dup = 1 THEN s.base ELSE s.id::text || '-' || s.base END END AS tpath
      FROM src s
  )
  SELECT n.id, n.ord::integer, n.storage_path, n.tpath,
         CASE WHEN n.storage_path IS NOT NULL AND n.url = n.storage_path THEN n.tpath ELSE n.url END,
         n.is_confidential, n.include_in_publish, n.alt, n.width, n.height, n.source_url, n.is_floor_plan
    FROM named n
$$;

-- La orice schimbare a pozelor unui anunț, copiile lui din ansambluri sunt notate pentru aliniere.
-- Nimic de aici nu poate opri sau întârzia salvarea pozelor originalului.
CREATE OR REPLACE FUNCTION public.property_copy_images_enqueue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ignored text[] := ARRAY['updated_at','updated_by','created_at','created_by']; pids uuid[]; actor uuid; c record; fresh boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - ignored) IS NOT DISTINCT FROM (to_jsonb(OLD) - ignored) THEN RETURN NULL; END IF;
  BEGIN
    IF TG_OP = 'INSERT' THEN pids := ARRAY[NEW.property_id]; actor := coalesce(NEW.updated_by, NEW.created_by);
    ELSIF TG_OP = 'DELETE' THEN pids := ARRAY[OLD.property_id]; actor := OLD.updated_by;
    ELSE pids := ARRAY[NEW.property_id, OLD.property_id]; actor := NEW.updated_by; END IF;
    actor := coalesce(auth.uid(), actor);
    FOR c IN SELECT p.id, p.cloned_from_property_id AS original_id, p.organization_id FROM public.properties p
              WHERE p.cloned_from_property_id = ANY (pids) AND p.development_id IS NOT NULL AND p.deleted_at IS NULL
                AND EXISTS (SELECT 1 FROM public.properties o WHERE o.id = p.cloned_from_property_id)
              ORDER BY p.id LOOP
      IF NOT fresh AND NOT EXISTS (SELECT 1 FROM public.property_copy_image_sync_queue q WHERE q.copy_id = c.id) THEN fresh := true; END IF;
      INSERT INTO public.property_copy_image_sync_queue (copy_id, original_id, organization_id, requested_by)
      VALUES (c.id, c.original_id, c.organization_id, actor)
      ON CONFLICT (copy_id) DO UPDATE SET original_id = EXCLUDED.original_id,
        requested_by = coalesce(EXCLUDED.requested_by, public.property_copy_image_sync_queue.requested_by),
        requested_at = now(), version = public.property_copy_image_sync_queue.version + 1,
        attempts = 0, last_error = NULL, next_attempt_at = now();
    END LOOP;
    -- O singură pornire a lucrătorului pentru cereri noi; restul le ia rularea de pe minut.
    IF fresh THEN PERFORM public.development_clone_kick(); END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'property_copy_images_sync: % (anunț %)', SQLERRM, coalesce(pids[1]::text, '?');
  END;
  RETURN NULL;
END $$;

-- Lucrătorul își rezervă câteva copii, cu termen: o rulare întreruptă le eliberează singură.
CREATE OR REPLACE FUNCTION public.property_copy_images_claim(_limit integer DEFAULT 5, _lease_seconds integer DEFAULT 120)
RETURNS SETOF public.property_copy_image_sync_queue
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  UPDATE public.property_copy_image_sync_queue q
     SET locked_until = now() + make_interval(secs => greatest(_lease_seconds, 10)), last_attempt_at = now()
   WHERE q.copy_id IN (SELECT x.copy_id FROM public.property_copy_image_sync_queue x
                        WHERE x.next_attempt_at <= now() AND x.attempts < 8 AND (x.locked_until IS NULL OR x.locked_until < now())
                        ORDER BY x.requested_at LIMIT greatest(_limit, 1) FOR UPDATE SKIP LOCKED)
  RETURNING q.*;
END $$;

-- Ce fișiere trebuie copiate pentru copie înainte ca pozele noi să poată apărea în galeria ei.
CREATE OR REPLACE FUNCTION public.property_copy_images_plan(_copy_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.property_copy_image_sync_queue; c public.properties; files jsonb;
BEGIN
  SELECT * INTO q FROM public.property_copy_image_sync_queue WHERE copy_id = _copy_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('skip', true); END IF;
  SELECT * INTO c FROM public.properties WHERE id = _copy_id;
  IF NOT FOUND OR c.deleted_at IS NOT NULL OR c.development_id IS NULL OR c.cloned_from_property_id IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.properties o WHERE o.id = c.cloned_from_property_id) THEN
    DELETE FROM public.property_copy_image_sync_queue WHERE copy_id = _copy_id;
    RETURN jsonb_build_object('skip', true);
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('from', d.source_path, 'to', d.target_path) ORDER BY d.pos), '[]'::jsonb) INTO files
    FROM public.property_copy_images_desired(_copy_id) d
   WHERE d.target_path IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.property_images m WHERE m.property_id = _copy_id AND m.storage_path = d.target_path);
  RETURN jsonb_build_object('skip', false, 'version', q.version, 'files', files);
END $$;

-- Aduce galeria copiei la cea a originalului, într-o singură tranzacție. O poză nouă intră în galerie doar dacă
-- fișierul ei a fost deja copiat (`_copied`); restul rămân în așteptare, fără niciun rând în galeria copiei.
-- Scrie doar pozele copiei: originalul și fișierele lui nu sunt atinse.
CREATE OR REPLACE FUNCTION public.property_copy_images_apply(_copy_id uuid, _version integer, _copied text[] DEFAULT '{}', _partial boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q public.property_copy_image_sync_queue; c public.properties; o public.properties;
  w jsonb; keep uuid[]; prefix text; gone text[]; order_changed boolean; floor_row jsonb;
  n_add integer := 0; n_del integer := 0; n_upd integer := 0; n_pending integer := 0; finished boolean := false;
  floor_before text; floor_after text;
BEGIN
  SELECT * INTO q FROM public.property_copy_image_sync_queue WHERE copy_id = _copy_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'skipped'); END IF;
  -- Nu așteaptă după o copie blocată de altă salvare: reîncearcă la rularea următoare.
  SELECT * INTO c FROM public.properties WHERE id = _copy_id FOR UPDATE SKIP LOCKED;
  IF NOT FOUND AND EXISTS (SELECT 1 FROM public.properties WHERE id = _copy_id) THEN
    UPDATE public.property_copy_image_sync_queue SET locked_until = NULL, next_attempt_at = now() WHERE copy_id = _copy_id;
    RETURN jsonb_build_object('status', 'locked');
  END IF;
  prefix := c.organization_id::text || '/' || _copy_id::text || '/';
  IF c.id IS NOT NULL THEN SELECT * INTO o FROM public.properties WHERE id = c.cloned_from_property_id; END IF;
  IF c.id IS NULL OR c.deleted_at IS NOT NULL OR c.development_id IS NULL OR o.id IS NULL THEN
    -- Copia nu mai e de sincronizat: fișierele abia copiate, nefolosite, se șterg.
    INSERT INTO public.property_copy_image_removals (path, organization_id, copy_id)
    SELECT DISTINCT p, c.organization_id, _copy_id FROM unnest(coalesce(_copied, '{}')) p
     WHERE c.id IS NOT NULL AND left(p, length(prefix)) = prefix
       AND NOT EXISTS (SELECT 1 FROM public.property_images i WHERE i.storage_path = p)
    ON CONFLICT (path) DO NOTHING;
    DELETE FROM public.property_copy_image_sync_queue WHERE copy_id = _copy_id;
    RETURN jsonb_build_object('status', 'skipped');
  END IF;

  -- Planul complet, calculat o singură dată, înaintea oricărei scrieri.
  WITH d AS (
    SELECT d.*, m.id AS match_id, m.position AS match_pos,
           (d.target_path IS NULL OR m.id IS NOT NULL OR d.target_path = ANY (coalesce(_copied, '{}'))) AS available
      FROM public.property_copy_images_desired(_copy_id) d
      LEFT JOIN LATERAL (
        SELECT i.id, i.position FROM public.property_images i
         WHERE i.property_id = _copy_id
           AND ((d.target_path IS NOT NULL AND i.storage_path = d.target_path)
             OR (d.target_path IS NULL AND i.storage_path IS NULL AND i.url = d.target_url))
         ORDER BY i.created_at, i.id LIMIT 1) m ON true
  ), p AS (
    SELECT d.*, (d.available AND d.pos = (SELECT min(x.pos) FROM d x WHERE x.available)) AS prim FROM d
  )
  SELECT coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object('floor', p.is_floor_plan AND p.available AND NOT p.prim) ORDER BY p.pos), '[]'::jsonb)
    INTO w FROM p;

  SELECT coalesce(array_agg((e ->> 'match_id')::uuid) FILTER (WHERE e ->> 'match_id' IS NOT NULL), '{}') ,
         count(*) FILTER (WHERE NOT (e ->> 'available')::boolean)
    INTO keep, n_pending FROM jsonb_array_elements(w) e;
  SELECT e INTO floor_row FROM jsonb_array_elements(w) e WHERE (e ->> 'floor')::boolean LIMIT 1;
  order_changed := EXISTS (SELECT 1 FROM public.property_images i WHERE i.property_id = _copy_id AND i.id <> ALL (keep))
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(w) e WHERE (e ->> 'available')::boolean
                AND (e ->> 'match_id' IS NULL OR (e ->> 'match_pos')::integer IS DISTINCT FROM (e ->> 'pos')::integer));

  SELECT coalesce(i.storage_path, i.url) INTO floor_before FROM public.property_images i WHERE i.property_id = _copy_id AND i.is_floor_plan LIMIT 1;

  -- 1. Pozele care există doar pe copie se șterg.
  WITH del AS (DELETE FROM public.property_images i WHERE i.property_id = _copy_id AND i.id <> ALL (keep) RETURNING i.storage_path)
  SELECT count(*), coalesce(array_agg(storage_path) FILTER (WHERE storage_path IS NOT NULL), '{}') INTO n_del, gone FROM del;

  -- 2. Marcajul de releveu se scoate cât timp se schimbă ordinea, ca regula „coperta nu e releveu” să nu fie încălcată pe parcurs.
  UPDATE public.property_images i SET is_floor_plan = false
   WHERE i.property_id = _copy_id AND i.is_floor_plan
     AND (order_changed OR floor_row IS NULL OR i.id IS DISTINCT FROM (floor_row ->> 'match_id')::uuid);

  -- 3. Pozele rămase primesc ordinea și atributele originalului.
  UPDATE public.property_images i
     SET position = (e ->> 'pos')::integer, is_primary = (e ->> 'prim')::boolean, url = e ->> 'target_url',
         is_confidential = (e ->> 'is_confidential')::boolean, include_in_publish = (e ->> 'include_in_publish')::boolean,
         alt = e ->> 'alt', width = (e ->> 'width')::integer, height = (e ->> 'height')::integer, source_url = e ->> 'source_url',
         updated_by = coalesce(q.requested_by, i.updated_by)
    FROM jsonb_array_elements(w) e
   WHERE i.id = (e ->> 'match_id')::uuid
     AND (i.position, i.url, i.is_confidential, i.include_in_publish, i.alt, i.width, i.height, i.source_url)
         IS DISTINCT FROM ((e ->> 'pos')::integer, e ->> 'target_url', (e ->> 'is_confidential')::boolean, (e ->> 'include_in_publish')::boolean,
                           e ->> 'alt', (e ->> 'width')::integer, (e ->> 'height')::integer, e ->> 'source_url');
  GET DIAGNOSTICS n_upd = ROW_COUNT;

  -- 4. Pozele noi intră doar cu fișierul lor deja copiat în folderul copiei.
  INSERT INTO public.property_images (organization_id, property_id, url, position, is_primary, is_confidential, include_in_publish,
                                      alt, width, height, storage_path, source_url, is_floor_plan, created_by, updated_by)
  SELECT c.organization_id, _copy_id, e ->> 'target_url', (e ->> 'pos')::integer, false, (e ->> 'is_confidential')::boolean,
         (e ->> 'include_in_publish')::boolean, e ->> 'alt', (e ->> 'width')::integer, (e ->> 'height')::integer,
         e ->> 'target_path', e ->> 'source_url', false, q.requested_by, q.requested_by
    FROM jsonb_array_elements(w) e
   WHERE (e ->> 'available')::boolean AND e ->> 'match_id' IS NULL
   ORDER BY (e ->> 'pos')::integer;
  GET DIAGNOSTICS n_add = ROW_COUNT;

  -- 5. Releveul, la final, pe poza care îl are în original (niciodată pe copertă).
  IF floor_row IS NOT NULL THEN
    UPDATE public.property_images i SET is_floor_plan = true
     WHERE i.property_id = _copy_id AND NOT i.is_floor_plan AND NOT i.is_primary
       AND ((floor_row ->> 'target_path' IS NOT NULL AND i.storage_path = floor_row ->> 'target_path')
         OR (floor_row ->> 'target_path' IS NULL AND i.storage_path IS NULL AND i.url = floor_row ->> 'target_url'));
  END IF;
  SELECT coalesce(i.storage_path, i.url) INTO floor_after FROM public.property_images i WHERE i.property_id = _copy_id AND i.is_floor_plan LIMIT 1;
  IF floor_after IS DISTINCT FROM floor_before THEN n_upd := n_upd + 1; END IF;

  -- 6. Fișierele rămase fără poză (șterse de pe copie sau copiate degeaba) se șterg în fundal; doar din folderul copiei.
  INSERT INTO public.property_copy_image_removals (path, organization_id, copy_id)
  SELECT DISTINCT p, c.organization_id, _copy_id FROM unnest(gone || coalesce(_copied, '{}')) p
   WHERE left(p, length(prefix)) = prefix AND NOT EXISTS (SELECT 1 FROM public.property_images i WHERE i.storage_path = p)
  ON CONFLICT (path) DO NOTHING;
  DELETE FROM public.property_copy_image_removals r
   WHERE r.copy_id = _copy_id AND EXISTS (SELECT 1 FROM public.property_images i WHERE i.storage_path = r.path);

  IF n_add + n_del + n_upd > 0 THEN
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
    VALUES (c.organization_id, q.requested_by, 'property.images_synced_from_original', 'property', c.id, NULL,
            jsonb_build_object('source', 'original_sync', 'original_id', o.id, 'original_reference', o.reference, 'copy_reference', c.reference,
                               'added', n_add, 'removed', n_del, 'updated', n_upd, 'pending', n_pending), q.requested_by);
  END IF;

  -- Cererea se închide doar când galeria e completă și originalul nu s-a mai schimbat între timp.
  IF n_pending = 0 THEN
    DELETE FROM public.property_copy_image_sync_queue WHERE copy_id = _copy_id AND version = _version;
    finished := FOUND;
    IF NOT finished THEN
      UPDATE public.property_copy_image_sync_queue SET locked_until = NULL, next_attempt_at = now() WHERE copy_id = _copy_id;
    END IF;
  ELSIF _partial THEN
    UPDATE public.property_copy_image_sync_queue SET locked_until = NULL, next_attempt_at = now() WHERE copy_id = _copy_id;
  ELSE
    UPDATE public.property_copy_image_sync_queue
       SET locked_until = NULL, last_error = 'Fișierul unei poze nu a putut fi copiat.',
           attempts = CASE WHEN version = _version THEN attempts + 1 ELSE attempts END,
           next_attempt_at = CASE WHEN version = _version THEN now() + least(interval '1 minute' * power(2, attempts), interval '1 hour') ELSE now() END
     WHERE copy_id = _copy_id;
  END IF;

  RETURN jsonb_build_object('status', 'synced', 'added', n_add, 'removed', n_del, 'updated', n_upd, 'pending', n_pending,
                            'finished', finished, 'published', c.publish_status = 'published',
                            'organization_id', c.organization_id, 'actor', q.requested_by);
END $$;

-- Eroare la o rulare: cererea rămâne, cu mesajul ei, și se reîncearcă (cel mult 8 încercări până la următoarea schimbare).
CREATE OR REPLACE FUNCTION public.property_copy_images_fail(_copy_id uuid, _error text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.property_copy_image_sync_queue
     SET attempts = attempts + 1, last_error = left(coalesce(_error, 'eroare necunoscută'), 500), last_attempt_at = now(), locked_until = NULL,
         next_attempt_at = now() + least(interval '1 minute' * power(2, attempts), interval '1 hour')
   WHERE copy_id = _copy_id
$$;

-- Fișierele de șters: niciodată unul folosit încă de o poză.
CREATE OR REPLACE FUNCTION public.property_copy_image_removals_claim(_limit integer DEFAULT 100) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE paths text[];
BEGIN
  DELETE FROM public.property_copy_image_removals r WHERE EXISTS (SELECT 1 FROM public.property_images i WHERE i.storage_path = r.path);
  SELECT coalesce(array_agg(x.path), '{}') INTO paths
    FROM (SELECT r.path FROM public.property_copy_image_removals r WHERE r.attempts < 8 AND r.next_attempt_at <= now()
           ORDER BY r.created_at LIMIT greatest(_limit, 1)) x;
  RETURN paths;
END $$;

CREATE OR REPLACE FUNCTION public.property_copy_image_removals_finish(_paths text[], _ok boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _ok THEN
    DELETE FROM public.property_copy_image_removals WHERE path = ANY (_paths);
  ELSE
    UPDATE public.property_copy_image_removals
       SET attempts = attempts + 1, next_attempt_at = now() + least(interval '1 minute' * power(2, attempts), interval '1 hour')
     WHERE path = ANY (_paths);
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.property_copy_images_desired(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_images_enqueue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_images_claim(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_images_plan(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_images_apply(uuid, integer, text[], boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_images_fail(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_image_removals_claim(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_image_removals_finish(text[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.property_copy_images_claim(integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.property_copy_images_plan(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.property_copy_images_apply(uuid, integer, text[], boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.property_copy_images_fail(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.property_copy_image_removals_claim(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.property_copy_image_removals_finish(text[], boolean) TO service_role;

DROP TRIGGER IF EXISTS property_images_z_copy_sync ON public.property_images;
CREATE TRIGGER property_images_z_copy_sync AFTER INSERT OR UPDATE OR DELETE ON public.property_images
  FOR EACH ROW EXECUTE FUNCTION public.property_copy_images_enqueue();