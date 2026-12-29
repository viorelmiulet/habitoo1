-- lovable-cron-fallback-reviewed: no new schedule; reuses the bounded SY1 retry cron `property-copy-sync` (armed only on a failed or locked copy update, unscheduled when drained or after 8 attempts)
-- SV2: ce salvează agentul pe o copie dintr-un ansamblu nu se mai pierde.
--   1. Salvarea unei copii scrie câmpurile de conținut modificate și în original (`properties_y_copy_push`); de acolo ajung la
--      celelalte copii prin sincronizarea existentă. La fel pentru textele per portal (`property_portal_texts_y_copy_push`).
--   2. Fără drept pe original, salvarea copiei este respinsă întreagă (SQLSTATE HB403), cu motivul în clar.
--   3. Sincronizarea unei modificări a originalului scrie în copii numai câmpurile (portalurile) schimbate la acea salvare.
--   4. Alinierea completă («Resincronizează») nu înlocuiește o valoare completată cu una goală: valoarea copiei trece în original,
--      iar dacă mai multe copii au valori diferite câmpul rămâne neschimbat peste tot și este raportat ca nerezolvat.
--   5. Recuperare unică pentru HB-3660/HB-3636 și HB-3661/HB-3635, la finalul fișierului.
-- Nimic de aici nu pornește resincronizarea și nu schimbă selecții de portal, promovări sau stări.

-- Cererile din coadă țin minte ce s-a schimbat. `full_sync` = aliniere completă cu regula «fără goluri peste valori»
-- (resincronizare și cereri vechi); `fields` = câmpurile (sau portalurile, la texte) schimbate la o salvare a originalului.
ALTER TABLE public.property_copy_sync_queue
  ADD COLUMN IF NOT EXISTS fields text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS full_sync boolean NOT NULL DEFAULT true;

-- Bifele pentru care «nebifat» înseamnă «necompletat». Bifele comerciale și de tranzacție au sens și nebifate.
CREATE OR REPLACE FUNCTION public.property_copy_blank_false_columns() RETURNS text[]
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(array_agg(a.attname::text ORDER BY a.attnum), '{}'::text[])
    FROM pg_attribute a
   WHERE a.attrelid = 'public.properties'::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attnotnull
     AND a.atttypid = 'boolean'::regtype
     AND a.attname::text <> ALL (ARRAY['for_sale','for_rent','negotiable','vat_included','collaboration','collaboration_opted_out','collaboration_imported','location_precise'])
$$;

CREATE OR REPLACE FUNCTION public.property_copy_is_blank(_v jsonb, _blank_false boolean) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT _v IS NULL OR _v IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb)
      OR (jsonb_typeof(_v) = 'string' AND btrim(_v #>> '{}') = '')
      OR (coalesce(_blank_false, false) AND _v = 'false'::jsonb)
$$;

-- Două liste cu aceleași elemente în altă ordine sunt aceeași valoare.
CREATE OR REPLACE FUNCTION public.property_copy_norm(_v jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(_v) = 'array'
              THEN coalesce((SELECT jsonb_agg(e ORDER BY e) FROM jsonb_array_elements(_v) e), '[]'::jsonb)
              ELSE _v END
$$;

-- Aceeași regulă ca politicile `properties_upd` și `property_portal_texts_update`, pentru un utilizator dat explicit
-- (la reîncercarea din coadă nu există sesiune). Fără utilizator = lucrare de sistem.
CREATE OR REPLACE FUNCTION public.property_copy_actor_can_write(_actor uuid, _original uuid, _texts boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _actor IS NULL
      OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _actor AND r.role::text = 'superadmin')
      OR EXISTS (
           SELECT 1 FROM public.properties o
             JOIN public.profiles pr ON pr.id = _actor AND pr.organization_id = o.organization_id
             JOIN public.organizations org ON org.id = o.organization_id
                  AND org.status::text NOT IN ('suspended','cancelled','pending_approval') AND org.archived_at IS NULL
            WHERE o.id = _original AND o.deleted_at IS NULL
              AND (EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _actor AND r.role::text = 'agency_admin' AND r.organization_id = o.organization_id)
                   OR o.assigned_to = _actor
                   OR (NOT coalesce(_texts, false) AND o.assigned_to IS NULL AND o.created_by = _actor)))
$$;

-- Scrie într-un anunț valorile date (numai coloane reale, negenerate).
CREATE OR REPLACE FUNCTION public.property_copy_write_values(_property uuid, _values jsonb, _actor uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE sets text;
BEGIN
  SELECT string_agg(format('%1$I = n.%1$I', a.attname), ', ' ORDER BY a.attnum) INTO sets
    FROM pg_attribute a
   WHERE a.attrelid = 'public.properties'::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = ''
     AND a.attname::text <> ALL (public.property_copy_sync_excluded()) AND _values ? a.attname::text;
  IF sets IS NULL THEN RETURN; END IF;
  EXECUTE format('UPDATE public.properties p SET %s, updated_by = coalesce($3, p.updated_by) FROM jsonb_populate_record(NULL::public.properties, $2) n WHERE p.id = $1', sets)
    USING _property, _values, _actor;
END $$;

-- Valorile unei copii trec în original, cu urmă în jurnal. Sincronizarea existentă le duce apoi la celelalte copii.
CREATE OR REPLACE FUNCTION public.property_copy_write_original(_original uuid, _values jsonb, _actor uuid, _source text, _copy uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o public.properties; oj jsonb; old_diff jsonb; copy_ref text;
BEGIN
  SELECT * INTO o FROM public.properties WHERE id = _original;
  IF NOT FOUND THEN RETURN; END IF;
  oj := to_jsonb(o);
  SELECT coalesce(jsonb_object_agg(k, oj -> k), '{}'::jsonb) INTO old_diff FROM jsonb_object_keys(_values) k;
  PERFORM public.property_copy_write_values(_original, _values, _actor);
  SELECT reference INTO copy_ref FROM public.properties WHERE id = _copy;
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
  VALUES (o.organization_id, _actor, 'property.updated_from_copy', 'property', o.id, old_diff,
          jsonb_build_object('source', _source, 'copy_id', _copy, 'copy_reference', copy_ref, 'original_reference', o.reference, 'fields', _values), _actor);
END $$;

-- Ce ar face alinierea completă cu un original: câmpurile goale în original și completate în copii.
-- `fill` = toate copiile completate au aceeași valoare și autorul poate modifica originalul; restul rămân nerezolvate.
CREATE OR REPLACE FUNCTION public.property_copy_resync_plan(_original uuid, _actor uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE ex text[] := public.property_copy_sync_excluded(); bf text[] := public.property_copy_blank_false_columns();
  oj jsonb; fill jsonb := '{}'::jsonb; unresolved text[] := '{}'::text[]; r record; allowed boolean;
BEGIN
  SELECT to_jsonb(o) - ex INTO oj FROM public.properties o WHERE o.id = _original AND o.deleted_at IS NULL;
  IF oj IS NULL THEN RETURN jsonb_build_object('fill', '{}'::jsonb, 'unresolved', '[]'::jsonb, 'denied', false); END IF;
  allowed := public.property_copy_actor_can_write(_actor, _original, false);
  FOR r IN
    SELECT v.key, count(DISTINCT public.property_copy_norm(v.value)) AS n, (array_agg(v.value ORDER BY c.id))[1] AS val
      FROM public.properties c, LATERAL jsonb_each(to_jsonb(c) - ex) v
     WHERE c.cloned_from_property_id = _original AND c.development_id IS NOT NULL AND c.deleted_at IS NULL
       AND public.property_copy_is_blank(oj -> v.key, v.key = ANY (bf))
       AND NOT public.property_copy_is_blank(v.value, v.key = ANY (bf))
     GROUP BY v.key ORDER BY v.key
  LOOP
    IF r.n = 1 AND allowed THEN fill := fill || jsonb_build_object(r.key, r.val);
    ELSE unresolved := unresolved || r.key; END IF;
  END LOOP;
  RETURN jsonb_build_object('fill', fill, 'unresolved', to_jsonb(unresolved), 'denied', NOT allowed AND cardinality(unresolved) > 0);
END $$;

-- Ce ar face alinierea completă cu o copie, fără să scrie nimic (pentru «verifică»).
CREATE OR REPLACE FUNCTION public.property_copy_resync_preview(_copy_id uuid, _actor uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE ex text[] := public.property_copy_sync_excluded(); bf text[] := public.property_copy_blank_false_columns();
  c public.properties; o public.properties; cj jsonb; oj jsonb; plan jsonb; k text;
  n integer := 0; fill text[] := '{}'::text[]; unresolved text[] := '{}'::text[];
BEGIN
  SELECT * INTO c FROM public.properties WHERE id = _copy_id;
  SELECT * INTO o FROM public.properties WHERE id = c.cloned_from_property_id;
  IF c.id IS NULL OR o.id IS NULL THEN RETURN jsonb_build_object('apply', 0, 'fill', '[]'::jsonb, 'unresolved', '[]'::jsonb, 'denied', false); END IF;
  plan := public.property_copy_resync_plan(o.id, _actor);
  cj := to_jsonb(c) - ex; oj := to_jsonb(o) - ex;
  FOR k IN SELECT jsonb_object_keys(oj) ORDER BY 1 LOOP
    IF (cj -> k) IS NOT DISTINCT FROM (oj -> k) THEN CONTINUE; END IF;
    IF NOT public.property_copy_is_blank(oj -> k, k = ANY (bf)) OR public.property_copy_is_blank(cj -> k, k = ANY (bf)) THEN n := n + 1;
    ELSIF (plan -> 'fill') ? k THEN fill := fill || k;
    ELSE unresolved := unresolved || k; END IF;
  END LOOP;
  RETURN jsonb_build_object('apply', n, 'fill', to_jsonb(fill), 'unresolved', to_jsonb(unresolved),
    'denied', coalesce((plan ->> 'denied')::boolean, false) AND cardinality(unresolved) > 0,
    'copy', c.reference, 'original', o.reference);
END $$;

-- Aduce o copie la conținutul originalului ei: câmpurile schimbate la salvarea originalului se scriu întocmai (și golirile);
-- la alinierea completă se aplică regula «fără goluri peste valori». Nu așteaptă după rânduri blocate și nu aruncă erori.
CREATE OR REPLACE FUNCTION public.property_copy_sync_apply(_copy_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q public.property_copy_sync_queue; c public.properties; o public.properties;
  ex text[] := public.property_copy_sync_excluded(); bf text[] := public.property_copy_blank_false_columns();
  cj jsonb; oj jsonb; plan jsonb; target jsonb := '{}'::jsonb; unresolved text[] := '{}'::text[]; k text;
  old_diff jsonb; prev text; was_full boolean; explicit text[];
BEGIN
  SELECT * INTO q FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'content' FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  BEGIN
    SELECT * INTO c FROM public.properties WHERE id = _copy_id FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN
      IF EXISTS (SELECT 1 FROM public.properties WHERE id = _copy_id) THEN
        UPDATE public.property_copy_sync_queue SET next_attempt_at = now() WHERE copy_id = _copy_id AND kind = 'content';
        RETURN 'locked';
      END IF;
      DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'content';
      RETURN 'skipped';
    END IF;
    IF c.deleted_at IS NOT NULL OR c.development_id IS NULL OR c.cloned_from_property_id IS NULL THEN
      DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'content';
      RETURN 'skipped';
    END IF;
    SELECT * INTO o FROM public.properties WHERE id = c.cloned_from_property_id;
    IF NOT FOUND THEN
      DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'content';
      RETURN 'skipped';
    END IF;
    was_full := q.full_sync; explicit := q.fields;
    IF was_full AND o.deleted_at IS NULL THEN
      plan := public.property_copy_resync_plan(o.id, q.requested_by);
      IF (plan -> 'fill') <> '{}'::jsonb THEN
        PERFORM 1 FROM public.properties WHERE id = o.id FOR UPDATE SKIP LOCKED;
        IF NOT FOUND THEN
          UPDATE public.property_copy_sync_queue SET next_attempt_at = now() WHERE copy_id = _copy_id AND kind = 'content';
          RETURN 'locked';
        END IF;
        -- Scrierea în original pornește sincronizarea obișnuită către toate copiile, și către aceasta; cererea ei nu mai
        -- trebuie să fie «completă», altfel s-ar relua de aici.
        UPDATE public.property_copy_sync_queue SET full_sync = false WHERE copy_id = _copy_id AND kind = 'content';
        PERFORM public.property_copy_write_original(o.id, plan -> 'fill', q.requested_by, 'development_resync', c.id);
        SELECT * INTO c FROM public.properties WHERE id = _copy_id;
        SELECT * INTO o FROM public.properties WHERE id = c.cloned_from_property_id;
      END IF;
    END IF;
    cj := to_jsonb(c) - ex; oj := to_jsonb(o) - ex;
    FOR k IN SELECT jsonb_object_keys(oj) ORDER BY 1 LOOP
      IF (cj -> k) IS NOT DISTINCT FROM (oj -> k) THEN CONTINUE; END IF;
      IF k = ANY (explicit) THEN target := target || jsonb_build_object(k, oj -> k);
      ELSIF was_full THEN
        IF NOT public.property_copy_is_blank(oj -> k, k = ANY (bf)) OR public.property_copy_is_blank(cj -> k, k = ANY (bf)) THEN
          target := target || jsonb_build_object(k, oj -> k);
        ELSE unresolved := unresolved || k; END IF;
      END IF;
    END LOOP;
    IF target <> '{}'::jsonb THEN
      SELECT coalesce(jsonb_object_agg(x, cj -> x), '{}'::jsonb) INTO old_diff FROM jsonb_object_keys(target) x;
      -- Scrierea vine din original: copia nu o trimite înapoi.
      prev := coalesce(current_setting('app.copy_sync_writer', true), '');
      PERFORM set_config('app.copy_sync_writer', 'on', true);
      PERFORM public.property_copy_write_values(c.id, target, q.requested_by);
      PERFORM set_config('app.copy_sync_writer', prev, true);
      INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
      VALUES (c.organization_id, q.requested_by, 'property.synced_from_original', 'property', c.id, old_diff,
              jsonb_build_object('source', 'original_sync', 'mode', CASE WHEN was_full THEN 'resync' ELSE 'change' END,
                                 'original_id', o.id, 'original_reference', o.reference, 'copy_reference', c.reference, 'fields', target)
                || CASE WHEN cardinality(unresolved) > 0 THEN jsonb_build_object('unresolved', to_jsonb(unresolved)) ELSE '{}'::jsonb END,
              q.requested_by);
    END IF;
    DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'content';
    RETURN 'synced';
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.property_copy_sync_queue
       SET attempts = attempts + 1, last_error = left(SQLERRM, 500), last_attempt_at = now(),
           next_attempt_at = now() + least(interval '1 minute' * power(2, attempts), interval '1 hour')
     WHERE copy_id = _copy_id AND kind = 'content';
    RETURN 'failed';
  END;
END $$;

-- La modificarea conținutului unui original, copiile lui primesc numai câmpurile schimbate la acea salvare.
-- Nimic de aici nu poate opri salvarea originalului.
CREATE OR REPLACE FUNCTION public.property_copy_sync_enqueue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ex text[]; nj jsonb; oj jsonb; changed text[]; actor uuid; c record;
BEGIN
  IF pg_trigger_depth() > 8 THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.properties p WHERE p.cloned_from_property_id = NEW.id
                   AND p.development_id IS NOT NULL AND p.deleted_at IS NULL) THEN RETURN NULL; END IF;
  ex := public.property_copy_sync_excluded();
  nj := to_jsonb(NEW) - ex; oj := to_jsonb(OLD) - ex;
  IF nj IS NOT DISTINCT FROM oj THEN RETURN NULL; END IF;
  BEGIN
    SELECT coalesce(array_agg(e.key ORDER BY e.key), '{}'::text[]) INTO changed FROM jsonb_each(nj) e WHERE e.value IS DISTINCT FROM (oj -> e.key);
    actor := coalesce(auth.uid(), NEW.updated_by);
    FOR c IN SELECT p.id FROM public.properties p WHERE p.cloned_from_property_id = NEW.id
               AND p.development_id IS NOT NULL AND p.deleted_at IS NULL ORDER BY p.id LOOP
      INSERT INTO public.property_copy_sync_queue AS q (copy_id, kind, original_id, organization_id, requested_by, fields, full_sync)
      VALUES (c.id, 'content', NEW.id, NEW.organization_id, actor, changed, false)
      ON CONFLICT (copy_id, kind) DO UPDATE SET original_id = EXCLUDED.original_id, requested_by = EXCLUDED.requested_by,
        requested_at = now(), attempts = 0, last_error = NULL, next_attempt_at = now(),
        fields = ARRAY(SELECT DISTINCT u FROM unnest(q.fields || EXCLUDED.fields) u ORDER BY u);
      PERFORM public.property_copy_sync_apply(c.id);
    END LOOP;
    IF EXISTS (SELECT 1 FROM public.property_copy_sync_queue WHERE attempts < 8) THEN
      PERFORM public.property_copy_sync_arm();
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'property_copy_sync: % (original %)', SQLERRM, NEW.id;
  END;
  RETURN NULL;
END $$;

-- Salvarea unei copii: câmpurile de conținut schimbate se scriu și în original. Fără drept pe original, salvarea copiei
-- este respinsă întreagă. Scrierile venite din sincronizare, clonarea și copiile fără original (șters) nu trec pe aici.
CREATE OR REPLACE FUNCTION public.property_copy_push_to_original() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ex text[]; nj jsonb; oj jsonb; vals jsonb; o public.properties; actor uuid;
BEGIN
  IF NEW.development_id IS NULL OR NEW.cloned_from_property_id IS NULL OR NEW.deleted_at IS NOT NULL THEN RETURN NULL; END IF;
  IF coalesce(current_setting('app.copy_sync_writer', true), '') = 'on'
     OR coalesce(current_setting('app.property_clone', true), '') = 'on' OR pg_trigger_depth() > 8 THEN RETURN NULL; END IF;
  ex := public.property_copy_sync_excluded();
  nj := to_jsonb(NEW) - ex; oj := to_jsonb(OLD) - ex;
  IF nj IS NOT DISTINCT FROM oj THEN RETURN NULL; END IF;
  SELECT * INTO o FROM public.properties WHERE id = NEW.cloned_from_property_id FOR UPDATE;
  IF NOT FOUND OR o.deleted_at IS NOT NULL THEN RETURN NULL; END IF;
  SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) INTO vals
    FROM jsonb_each(nj) e
   WHERE e.value IS DISTINCT FROM (oj -> e.key) AND e.value IS DISTINCT FROM (to_jsonb(o) -> e.key);
  IF vals = '{}'::jsonb THEN RETURN NULL; END IF;
  actor := auth.uid();
  IF NOT public.property_copy_actor_can_write(actor, o.id, false) THEN
    RAISE EXCEPTION 'Anunțul nu a fost salvat. Este o copie, iar ce modifici pe ea se scrie și în anunțul original %, pe care nu ai drept de modificare. Cere agentului responsabil al originalului sau administratorului agenției să facă modificarea.',
      coalesce(o.reference, '') USING ERRCODE = 'HB403';
  END IF;
  PERFORM public.property_copy_write_original(o.id, vals, coalesce(actor, NEW.updated_by), 'copy_edit', NEW.id);
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS properties_y_copy_push ON public.properties;
CREATE TRIGGER properties_y_copy_push AFTER UPDATE ON public.properties
  FOR EACH ROW WHEN (NEW.development_id IS NOT NULL AND NEW.cloned_from_property_id IS NOT NULL AND NEW.deleted_at IS NULL)
  EXECUTE FUNCTION public.property_copy_push_to_original();

-- ───────────── Textele per portal ─────────────

-- Rândul de text al unui portal trece de pe un anunț (copia) pe originalul lui: creat, actualizat sau șters, ca pe copie.
-- Actualizarea către portal se cere numai unde originalul este deja publicat pe acel portal, ca la salvarea manuală.
CREATE OR REPLACE FUNCTION public.property_copy_texts_write_original(_original uuid, _from uuid, _portal text, _actor uuid, _source text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o public.properties; kept text[] := public.property_copy_texts_kept(); before jsonb; after jsonb;
  cols text; src text; sets text; jobs jsonb; copy_ref text;
BEGIN
  SELECT * INTO o FROM public.properties WHERE id = _original;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT to_jsonb(t) - kept INTO before FROM public.property_portal_texts t WHERE t.property_id = _original AND t.portal_key = _portal;
  SELECT to_jsonb(t) - kept INTO after FROM public.property_portal_texts t WHERE t.property_id = _from AND t.portal_key = _portal;
  IF before IS NOT DISTINCT FROM after THEN RETURN; END IF;
  IF after IS NULL THEN
    DELETE FROM public.property_portal_texts t WHERE t.property_id = _original AND t.portal_key = _portal;
  ELSE
    SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum),
           string_agg(format('t.%I', a.attname), ', ' ORDER BY a.attnum),
           string_agg(format('%1$I = excluded.%1$I', a.attname), ', ' ORDER BY a.attnum)
      INTO cols, src, sets
      FROM pg_attribute a
     WHERE a.attrelid = 'public.property_portal_texts'::regclass AND a.attnum > 0 AND NOT a.attisdropped
       AND a.attgenerated = '' AND a.attname <> ALL (kept);
    EXECUTE format(
      'INSERT INTO public.property_portal_texts AS x (organization_id, property_id, portal_key, created_by, updated_by, %1$s)
       SELECT $1, $2, t.portal_key, $3, $3, %2$s FROM public.property_portal_texts t WHERE t.property_id = $4 AND t.portal_key = $5
       ON CONFLICT (property_id, portal_key) DO UPDATE SET %3$s, updated_by = coalesce($3, x.updated_by), updated_at = now()',
      cols, src, sets) USING o.organization_id, o.id, _actor, _from, _portal;
  END IF;
  SELECT reference INTO copy_ref FROM public.properties WHERE id = _from;
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
  VALUES (o.organization_id, _actor, 'property_portal_texts.updated_from_copy', 'property', o.id,
          CASE WHEN before IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(_portal, before) END,
          jsonb_build_object('source', _source, 'copy_id', _from, 'copy_reference', copy_ref, 'original_reference', o.reference, 'portals', jsonb_build_array(_portal),
                             'texts', CASE WHEN after IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(_portal, after) END), _actor);
  SELECT jsonb_agg(jsonb_build_object('property_id', o.id, 'portal_key', l.portal_key, 'next_attempt_at', to_jsonb(now())))
    INTO jobs
    FROM (SELECT DISTINCT pl.portal AS portal_key FROM public.portal_listings pl
           WHERE pl.property_id = o.id AND pl.organization_id = o.organization_id
             AND pl.portal = _portal AND pl.status IN ('published','updated')) l;
  IF jobs IS NOT NULL THEN
    PERFORM public.start_portal_contact_updates(o.organization_id, coalesce(_actor, o.updated_by, o.assigned_to, o.created_by), false, jobs);
  END IF;
END $$;

-- Alinierea completă a textelor: portalurile pentru care originalul nu are text, iar copiile au.
-- `fill` = portal → copia de la care se ia textul (toate copiile cu text au același text și autorul poate modifica originalul).
CREATE OR REPLACE FUNCTION public.property_copy_texts_resync_plan(_original uuid, _actor uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE kept text[] := public.property_copy_texts_kept(); fill jsonb := '{}'::jsonb; unresolved text[] := '{}'::text[]; r record; allowed boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.properties o WHERE o.id = _original AND o.deleted_at IS NULL) THEN
    RETURN jsonb_build_object('fill', '{}'::jsonb, 'unresolved', '[]'::jsonb, 'denied', false);
  END IF;
  allowed := public.property_copy_actor_can_write(_actor, _original, true);
  FOR r IN
    SELECT t.portal_key, count(DISTINCT to_jsonb(t) - kept) AS n, (array_agg(c.id ORDER BY c.id))[1] AS source
      FROM public.properties c JOIN public.property_portal_texts t ON t.property_id = c.id
     WHERE c.cloned_from_property_id = _original AND c.development_id IS NOT NULL AND c.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.property_portal_texts ot WHERE ot.property_id = _original AND ot.portal_key = t.portal_key)
     GROUP BY t.portal_key ORDER BY t.portal_key
  LOOP
    IF r.n = 1 AND allowed THEN fill := fill || jsonb_build_object(r.portal_key, r.source);
    ELSE unresolved := unresolved || r.portal_key; END IF;
  END LOOP;
  RETURN jsonb_build_object('fill', fill, 'unresolved', to_jsonb(unresolved), 'denied', NOT allowed AND cardinality(unresolved) > 0);
END $$;

CREATE OR REPLACE FUNCTION public.property_copy_texts_resync_preview(_copy_id uuid, _actor uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE kept text[] := public.property_copy_texts_kept(); c public.properties; o public.properties; plan jsonb; before jsonb; after jsonb; k text;
  n integer := 0; fill text[] := '{}'::text[]; unresolved text[] := '{}'::text[];
BEGIN
  SELECT * INTO c FROM public.properties WHERE id = _copy_id;
  SELECT * INTO o FROM public.properties WHERE id = c.cloned_from_property_id;
  IF c.id IS NULL OR o.id IS NULL THEN RETURN jsonb_build_object('apply', 0, 'fill', '[]'::jsonb, 'unresolved', '[]'::jsonb, 'denied', false); END IF;
  plan := public.property_copy_texts_resync_plan(o.id, _actor);
  SELECT coalesce(jsonb_object_agg(t.portal_key, to_jsonb(t) - kept), '{}'::jsonb) INTO before FROM public.property_portal_texts t WHERE t.property_id = c.id;
  SELECT coalesce(jsonb_object_agg(t.portal_key, to_jsonb(t) - kept), '{}'::jsonb) INTO after FROM public.property_portal_texts t WHERE t.property_id = o.id;
  FOR k IN SELECT x FROM (SELECT jsonb_object_keys(before) UNION SELECT jsonb_object_keys(after)) y(x) ORDER BY 1 LOOP
    IF (before -> k) IS NOT DISTINCT FROM (after -> k) THEN CONTINUE; END IF;
    IF after ? k THEN n := n + 1;
    ELSIF (plan -> 'fill') ? k THEN fill := fill || k;
    ELSE unresolved := unresolved || k; END IF;
  END LOOP;
  RETURN jsonb_build_object('apply', n, 'fill', to_jsonb(fill), 'unresolved', to_jsonb(unresolved),
    'denied', coalesce((plan ->> 'denied')::boolean, false) AND cardinality(unresolved) > 0,
    'copy', c.reference, 'original', o.reference);
END $$;

-- Aduce textele per portal ale unei copii la cele ale originalului: portalurile schimbate la salvarea originalului se scriu
-- întocmai (și ștergerile); la alinierea completă un text care există numai pe copie nu se șterge.
CREATE OR REPLACE FUNCTION public.property_copy_texts_apply(_copy_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q public.property_copy_sync_queue; c public.properties; o public.properties;
  kept text[] := public.property_copy_texts_kept(); before jsonb; after jsonb; changed text[]; unresolved text[];
  cols text; src text; sets text; jobs jsonb; actor uuid; old_diff jsonb; new_diff jsonb;
  plan jsonb; was_full boolean; explicit text[]; prev text; f record;
BEGIN
  SELECT * INTO q FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'texts' FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  BEGIN
    SELECT * INTO c FROM public.properties WHERE id = _copy_id FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN
      IF EXISTS (SELECT 1 FROM public.properties WHERE id = _copy_id) THEN
        UPDATE public.property_copy_sync_queue SET next_attempt_at = now() WHERE copy_id = _copy_id AND kind = 'texts';
        RETURN 'locked';
      END IF;
      DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'texts';
      RETURN 'skipped';
    END IF;
    SELECT * INTO o FROM public.properties WHERE id = q.original_id;
    IF NOT FOUND OR c.deleted_at IS NOT NULL OR c.development_id IS NULL
       OR c.cloned_from_property_id IS DISTINCT FROM q.original_id THEN
      DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'texts';
      RETURN 'skipped';
    END IF;
    was_full := q.full_sync; explicit := q.fields;
    IF was_full AND o.deleted_at IS NULL THEN
      plan := public.property_copy_texts_resync_plan(o.id, q.requested_by);
      IF (plan -> 'fill') <> '{}'::jsonb THEN
        PERFORM 1 FROM public.properties WHERE id = o.id FOR UPDATE SKIP LOCKED;
        IF NOT FOUND THEN
          UPDATE public.property_copy_sync_queue SET next_attempt_at = now() WHERE copy_id = _copy_id AND kind = 'texts';
          RETURN 'locked';
        END IF;
        UPDATE public.property_copy_sync_queue SET full_sync = false WHERE copy_id = _copy_id AND kind = 'texts';
        FOR f IN SELECT e.key AS portal, (e.value #>> '{}')::uuid AS source FROM jsonb_each(plan -> 'fill') e ORDER BY e.key LOOP
          PERFORM public.property_copy_texts_write_original(o.id, f.source, f.portal, q.requested_by, 'development_resync');
        END LOOP;
      END IF;
    END IF;
    SELECT coalesce(jsonb_object_agg(t.portal_key, to_jsonb(t) - kept), '{}'::jsonb) INTO before
      FROM public.property_portal_texts t WHERE t.property_id = c.id;
    SELECT coalesce(jsonb_object_agg(t.portal_key, to_jsonb(t) - kept), '{}'::jsonb) INTO after
      FROM public.property_portal_texts t WHERE t.property_id = o.id;
    SELECT array_agg(k ORDER BY k) FILTER (WHERE k = ANY (explicit) OR (was_full AND after ? k)),
           array_agg(k ORDER BY k) FILTER (WHERE NOT (k = ANY (explicit)) AND was_full AND NOT (after ? k))
      INTO changed, unresolved
      FROM (SELECT jsonb_object_keys(before) UNION SELECT jsonb_object_keys(after)) x(k)
     WHERE (before -> k) IS DISTINCT FROM (after -> k);
    IF changed IS NOT NULL THEN
      prev := coalesce(current_setting('app.copy_sync_writer', true), '');
      PERFORM set_config('app.copy_sync_writer', 'on', true);
      DELETE FROM public.property_portal_texts t WHERE t.property_id = c.id AND t.portal_key = ANY (changed) AND NOT (after ? t.portal_key);
      SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum),
             string_agg(format('t.%I', a.attname), ', ' ORDER BY a.attnum),
             string_agg(format('%1$I = excluded.%1$I', a.attname), ', ' ORDER BY a.attnum)
        INTO cols, src, sets
        FROM pg_attribute a
       WHERE a.attrelid = 'public.property_portal_texts'::regclass AND a.attnum > 0 AND NOT a.attisdropped
         AND a.attgenerated = '' AND a.attname <> ALL (kept);
      EXECUTE format(
        'INSERT INTO public.property_portal_texts AS x (organization_id, property_id, portal_key, created_by, updated_by, %1$s)
         SELECT $1, $2, t.portal_key, $3, $3, %2$s FROM public.property_portal_texts t
          WHERE t.property_id = $4 AND t.portal_key = ANY ($5)
         ON CONFLICT (property_id, portal_key) DO UPDATE SET %3$s, updated_by = coalesce($3, x.updated_by), updated_at = now()',
        cols, src, sets) USING c.organization_id, c.id, q.requested_by, o.id, changed;
      PERFORM set_config('app.copy_sync_writer', prev, true);
      SELECT coalesce(jsonb_object_agg(k, before -> k) FILTER (WHERE before ? k), '{}'::jsonb),
             coalesce(jsonb_object_agg(k, after -> k) FILTER (WHERE after ? k), '{}'::jsonb)
        INTO old_diff, new_diff FROM unnest(changed) k;
      INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
      VALUES (c.organization_id, q.requested_by, 'property_portal_texts.synced_from_original', 'property', c.id, old_diff,
              jsonb_build_object('source', 'original_sync', 'mode', CASE WHEN was_full THEN 'resync' ELSE 'change' END,
                                 'original_id', o.id, 'original_reference', o.reference,
                                 'copy_reference', c.reference, 'portals', to_jsonb(changed), 'texts', new_diff)
                || CASE WHEN unresolved IS NOT NULL THEN jsonb_build_object('unresolved', to_jsonb(unresolved)) ELSE '{}'::jsonb END,
              q.requested_by);
      SELECT jsonb_agg(jsonb_build_object('property_id', c.id, 'portal_key', l.portal_key, 'next_attempt_at', to_jsonb(now())) ORDER BY l.portal_key)
        INTO jobs
        FROM (SELECT DISTINCT pl.portal AS portal_key FROM public.portal_listings pl
               WHERE pl.property_id = c.id AND pl.organization_id = c.organization_id
                 AND pl.portal = ANY (changed) AND pl.status IN ('published','updated')) l;
      IF jobs IS NOT NULL THEN
        actor := coalesce(q.requested_by, c.updated_by, c.assigned_to, c.created_by);
        PERFORM public.start_portal_contact_updates(c.organization_id, actor, false, jobs);
      END IF;
    END IF;
    DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'texts';
    RETURN 'synced';
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.property_copy_sync_queue
       SET attempts = attempts + 1, last_error = left(SQLERRM, 500), last_attempt_at = now(),
           next_attempt_at = now() + least(interval '1 minute' * power(2, attempts), interval '1 hour')
     WHERE copy_id = _copy_id AND kind = 'texts';
    RETURN 'failed';
  END;
END $$;

-- La o schimbare a textelor unui original, copiile primesc numai portalul schimbat.
CREATE OR REPLACE FUNCTION public.property_copy_texts_enqueue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid; portal text; org uuid; actor uuid; c record;
  meta text[] := ARRAY['id','created_by','updated_by','created_at','updated_at'];
BEGIN
  IF pg_trigger_depth() > 8 THEN RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN pid := OLD.property_id; portal := OLD.portal_key; actor := OLD.updated_by;
  ELSE pid := NEW.property_id; portal := NEW.portal_key; actor := NEW.updated_by; END IF;
  IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - meta) IS NOT DISTINCT FROM (to_jsonb(OLD) - meta) THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.properties p WHERE p.cloned_from_property_id = pid
                   AND p.development_id IS NOT NULL AND p.deleted_at IS NULL) THEN RETURN NULL; END IF;
  BEGIN
    SELECT p.organization_id INTO org FROM public.properties p WHERE p.id = pid;
    IF NOT FOUND THEN RETURN NULL; END IF;
    actor := coalesce(auth.uid(), actor);
    FOR c IN SELECT p.id FROM public.properties p WHERE p.cloned_from_property_id = pid
               AND p.development_id IS NOT NULL AND p.deleted_at IS NULL ORDER BY p.id LOOP
      INSERT INTO public.property_copy_sync_queue AS q (copy_id, kind, original_id, organization_id, requested_by, fields, full_sync)
      VALUES (c.id, 'texts', pid, org, actor, ARRAY[portal], false)
      ON CONFLICT (copy_id, kind) DO UPDATE SET original_id = EXCLUDED.original_id, requested_by = EXCLUDED.requested_by,
        requested_at = now(), attempts = 0, last_error = NULL, next_attempt_at = now(),
        fields = ARRAY(SELECT DISTINCT u FROM unnest(q.fields || EXCLUDED.fields) u ORDER BY u);
      PERFORM public.property_copy_texts_apply(c.id);
    END LOOP;
    IF EXISTS (SELECT 1 FROM public.property_copy_sync_queue WHERE attempts < 8) THEN
      PERFORM public.property_copy_sync_arm();
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'property_copy_texts_sync: % (original %)', SQLERRM, pid;
  END;
  RETURN NULL;
END $$;

-- Un text per portal salvat, schimbat sau șters pe o copie se scrie la fel și în original.
CREATE OR REPLACE FUNCTION public.property_copy_texts_push_to_original() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid; portal text; c public.properties; o public.properties; actor uuid;
  meta text[] := ARRAY['id','created_by','updated_by','created_at','updated_at'];
BEGIN
  IF coalesce(current_setting('app.copy_sync_writer', true), '') = 'on'
     OR coalesce(current_setting('app.property_clone', true), '') = 'on' OR pg_trigger_depth() > 8 THEN RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN pid := OLD.property_id; portal := OLD.portal_key;
  ELSE pid := NEW.property_id; portal := NEW.portal_key; END IF;
  IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - meta) IS NOT DISTINCT FROM (to_jsonb(OLD) - meta) THEN RETURN NULL; END IF;
  SELECT * INTO c FROM public.properties WHERE id = pid;
  IF NOT FOUND OR c.development_id IS NULL OR c.cloned_from_property_id IS NULL OR c.deleted_at IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO o FROM public.properties WHERE id = c.cloned_from_property_id FOR UPDATE;
  IF NOT FOUND OR o.deleted_at IS NOT NULL THEN RETURN NULL; END IF;
  IF (SELECT to_jsonb(t) - public.property_copy_texts_kept() FROM public.property_portal_texts t WHERE t.property_id = c.id AND t.portal_key = portal)
     IS NOT DISTINCT FROM
     (SELECT to_jsonb(t) - public.property_copy_texts_kept() FROM public.property_portal_texts t WHERE t.property_id = o.id AND t.portal_key = portal)
  THEN RETURN NULL; END IF;
  actor := auth.uid();
  IF NOT public.property_copy_actor_can_write(actor, o.id, true) THEN
    RAISE EXCEPTION 'Textele nu au fost salvate. Anunțul este o copie, iar ce modifici pe ea se scrie și în anunțul original %, pe care nu ai drept de modificare. Cere agentului responsabil al originalului sau administratorului agenției să facă modificarea.',
      coalesce(o.reference, '') USING ERRCODE = 'HB403';
  END IF;
  PERFORM public.property_copy_texts_write_original(o.id, c.id, portal, coalesce(actor, CASE WHEN TG_OP = 'DELETE' THEN OLD.updated_by ELSE NEW.updated_by END), 'copy_edit');
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS property_portal_texts_y_copy_push ON public.property_portal_texts;
CREATE TRIGGER property_portal_texts_y_copy_push AFTER INSERT OR UPDATE OR DELETE ON public.property_portal_texts
  FOR EACH ROW EXECUTE FUNCTION public.property_copy_texts_push_to_original();


-- ───────────── «Resincronizează» ─────────────
-- Aceeași funcție ca în RS1, cu regula SV2: copiile de aliniat sunt numai cele la care alinierea ar scrie ceva, iar rezultatul
-- arată, pe ansamblu, valorile care trec în original (`toOriginal`) și câmpurile lăsate neschimbate (`unresolved`).
CREATE OR REPLACE FUNCTION public.development_resync(_actor_id uuid, _organization_id uuid, _eligible_portals text[], _allowed_portals text[], _start boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '120s'
AS $function$
DECLARE
  dev record; sel record; o record; parent record;
  result jsonb := '[]'::jsonb; skipped jsonb; publish jsonb;
  content_ids uuid[]; text_ids uuid[]; image_ids uuid[]; orphan_ids uuid[]; unit_ids uuid[]; ids uuid[];
  cid uuid; pv jsonb; keep uuid[]; to_original jsonb; unresolved jsonb;
  copies integer; retried integer; reason text; storia_busy boolean; n integer;
  queued integer := 0; need_sync boolean := false; need_kick boolean := false; need_storia boolean := false;
  eligible CONSTANT text[] := coalesce(_eligible_portals, '{}'::text[]);
  excluded CONSTANT text[] := public.property_copy_sync_excluded();
  kept CONSTANT text[] := public.property_copy_texts_kept();
  active CONSTANT text[] := ARRAY['active','reserved','negotiation'];
BEGIN
  IF _actor_id IS NULL OR _organization_id IS NULL THEN RAISE EXCEPTION 'Nu ai drepturi să resincronizezi ansamblurile.' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', _actor_id, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', _actor_id::text, true);

  FOR dev IN
    SELECT d.id, d.name, d.organization_id FROM public.developments d
     WHERE d.organization_id = _organization_id AND d.deleted_at IS NULL AND public.can_access_development(d.id, true)
     ORDER BY d.name, d.id
  LOOP
    -- La pornire, ansamblul este blocat ca la salvarea bifelor: două porniri simultane nu se suprapun.
    IF _start THEN PERFORM 1 FROM public.developments WHERE id = dev.id FOR UPDATE; END IF;
    skipped := '[]'::jsonb; publish := '{}'::jsonb; retried := 0;

    IF EXISTS (SELECT 1 FROM public.development_clone_jobs j
                WHERE j.development_id = dev.id AND j.operation <> 'clone' AND j.status IN ('queued','running')) THEN
      result := result || jsonb_build_object('id', dev.id, 'name', dev.name,
        'align', jsonb_build_object('copies', 0, 'content', 0, 'texts', 0, 'images', 0), 'remove', 0, 'publish', publish, 'storiaRetried', 0,
        'skipped', jsonb_build_array(jsonb_build_object('portal', NULL, 'units', NULL, 'reason', 'O operație pe unități este deja în curs pentru acest ansamblu.')));
      CONTINUE;
    END IF;

    -- b. copii neretrase al căror original este șters.
    SELECT coalesce(array_agg(c.id ORDER BY c.id), '{}'::uuid[]) INTO orphan_ids
      FROM public.properties c JOIN public.properties orig ON orig.id = c.cloned_from_property_id
     WHERE c.development_id = dev.id AND c.deleted_at IS NULL AND c.development_withdrawn_at IS NULL AND orig.deleted_at IS NOT NULL;

    -- a. copii neretrase, cu original neșters, diferite de el și fără o cerere deja în coadă.
    SELECT coalesce(array_agg(c.id ORDER BY c.id), '{}'::uuid[]) INTO content_ids
      FROM public.properties c JOIN public.properties orig ON orig.id = c.cloned_from_property_id
     WHERE c.development_id = dev.id AND c.deleted_at IS NULL AND c.development_withdrawn_at IS NULL AND orig.deleted_at IS NULL
       AND (to_jsonb(c) - excluded) IS DISTINCT FROM (to_jsonb(orig) - excluded)
       AND NOT EXISTS (SELECT 1 FROM public.property_copy_sync_queue q WHERE q.copy_id = c.id AND q.kind = 'content');
    SELECT coalesce(array_agg(c.id ORDER BY c.id), '{}'::uuid[]) INTO text_ids
      FROM public.properties c JOIN public.properties orig ON orig.id = c.cloned_from_property_id
     WHERE c.development_id = dev.id AND c.deleted_at IS NULL AND c.development_withdrawn_at IS NULL AND orig.deleted_at IS NULL
       AND (SELECT coalesce(jsonb_object_agg(t.portal_key, to_jsonb(t) - kept), '{}'::jsonb) FROM public.property_portal_texts t WHERE t.property_id = c.id)
           IS DISTINCT FROM
           (SELECT coalesce(jsonb_object_agg(t.portal_key, to_jsonb(t) - kept), '{}'::jsonb) FROM public.property_portal_texts t WHERE t.property_id = orig.id)
       AND NOT EXISTS (SELECT 1 FROM public.property_copy_sync_queue q WHERE q.copy_id = c.id AND q.kind = 'texts');
    SELECT coalesce(array_agg(c.id ORDER BY c.id), '{}'::uuid[]) INTO image_ids
      FROM public.properties c JOIN public.properties orig ON orig.id = c.cloned_from_property_id
     WHERE c.development_id = dev.id AND c.deleted_at IS NULL AND c.development_withdrawn_at IS NULL AND orig.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.property_copy_image_sync_queue q WHERE q.copy_id = c.id)
       AND EXISTS (
         SELECT 1
           FROM (SELECT coalesce(w.target_path, 'url:' || w.target_url) AS k, w.pos, w.is_confidential, w.include_in_publish, w.alt,
                        (w.is_floor_plan AND w.pos > 0) AS floor
                   FROM public.property_copy_images_desired(c.id) w) want
           FULL JOIN (SELECT coalesce(i.storage_path, 'url:' || i.url) AS k, i.is_confidential, i.include_in_publish, i.alt, i.is_floor_plan,
                             (row_number() OVER (ORDER BY i.position ASC NULLS LAST, i.created_at ASC, i.id ASC) - 1)::integer AS ord
                        FROM public.property_images i WHERE i.property_id = c.id) have ON have.k = want.k
          WHERE want.k IS NULL OR have.k IS NULL OR have.ord <> want.pos
             OR (have.is_confidential, have.include_in_publish, have.alt, have.is_floor_plan)
                IS DISTINCT FROM (want.is_confidential, want.include_in_publish, want.alt, want.floor));
    -- SV2: alinierea nu pune goluri peste valori. Copiile la care nu ar fi nimic de scris nu se numără; valorile care trec în
    -- original și câmpurile nerezolvate (copii cu valori diferite sau fără drept pe original) se arată separat.
    to_original := '[]'::jsonb; unresolved := '[]'::jsonb; keep := '{}'::uuid[];
    FOREACH cid IN ARRAY content_ids LOOP
      pv := public.property_copy_resync_preview(cid, _actor_id);
      IF (pv ->> 'apply')::integer > 0 OR jsonb_array_length(pv -> 'fill') > 0 THEN keep := keep || cid; END IF;
      IF jsonb_array_length(pv -> 'fill') > 0 THEN
        to_original := to_original || jsonb_build_object('copy', pv -> 'copy', 'original', pv -> 'original', 'fields', pv -> 'fill', 'texts', false);
      END IF;
      IF jsonb_array_length(pv -> 'unresolved') > 0 THEN
        unresolved := unresolved || jsonb_build_object('copy', pv -> 'copy', 'original', pv -> 'original', 'fields', pv -> 'unresolved', 'texts', false, 'denied', pv -> 'denied');
      END IF;
    END LOOP;
    content_ids := keep; keep := '{}'::uuid[];
    FOREACH cid IN ARRAY text_ids LOOP
      pv := public.property_copy_texts_resync_preview(cid, _actor_id);
      IF (pv ->> 'apply')::integer > 0 OR jsonb_array_length(pv -> 'fill') > 0 THEN keep := keep || cid; END IF;
      IF jsonb_array_length(pv -> 'fill') > 0 THEN
        to_original := to_original || jsonb_build_object('copy', pv -> 'copy', 'original', pv -> 'original', 'fields', pv -> 'fill', 'texts', true);
      END IF;
      IF jsonb_array_length(pv -> 'unresolved') > 0 THEN
        unresolved := unresolved || jsonb_build_object('copy', pv -> 'copy', 'original', pv -> 'original', 'fields', pv -> 'unresolved', 'texts', true, 'denied', pv -> 'denied');
      END IF;
    END LOOP;
    text_ids := keep;
    SELECT count(DISTINCT u)::integer INTO copies FROM unnest(content_ids || text_ids || image_ids) u;

    -- d. unități cu eroare pe Storia, bifate și active, fără o cerere deja în coada Storia.
    storia_busy := public.development_portal_busy(dev.id, 'storia');
    SELECT coalesce(array_agg(u.id ORDER BY u.id), '{}'::uuid[]) INTO unit_ids
      FROM public.storia_development_units u JOIN public.properties p ON p.id = u.property_id
     WHERE u.development_id = dev.id AND p.development_id = dev.id AND u.status = 'error'
       AND p.deleted_at IS NULL AND p.development_withdrawn_at IS NULL AND p.status::text = ANY(active)
       AND NOT (p.id = ANY(orphan_ids))
       AND ((u.transaction_kind = 'sale' AND p.for_sale) OR (u.transaction_kind = 'rent' AND p.for_rent))
       AND EXISTS (SELECT 1 FROM public.portal_publications pp WHERE pp.property_id = p.id AND pp.portal_key = 'storia' AND pp.enabled)
       AND NOT EXISTS (SELECT 1 FROM public.storia_development_jobs j WHERE j.unit_id = u.id AND j.status IN ('queued','running'));

    IF _start THEN
      -- b. calea existentă: ștergere reversibilă, jurnal, legătura pentru restaurare, retragere prin coada obișnuită.
      FOR o IN
        SELECT c.id, c.organization_id, c.reference, orig.id AS original_id, orig.reference AS original_reference
          FROM public.properties c JOIN public.properties orig ON orig.id = c.cloned_from_property_id
         WHERE c.id = ANY(orphan_ids) ORDER BY c.id
      LOOP
        PERFORM public.property_soft_delete_apply(o.id, _actor_id, jsonb_build_object('source', 'development_resync', 'reason', 'original_deleted',
                  'original_id', o.original_id, 'original_reference', o.original_reference, 'copy_reference', o.reference));
        INSERT INTO public.property_copy_sync_deletions (copy_id, original_id, deleted_at)
        SELECT p.id, o.original_id, p.deleted_at FROM public.properties p WHERE p.id = o.id
        ON CONFLICT (copy_id) DO UPDATE SET original_id = EXCLUDED.original_id, deleted_at = EXCLUDED.deleted_at, created_at = now();
        PERFORM public.property_copy_state_withdraw(o.organization_id, o.id, 'deleted', _actor_id);
      END LOOP;

      -- a. doar cereri în cozile existente, cel mult 25 scadente pe minut; niciun anunț nu este actualizat aici.
      INSERT INTO public.property_copy_sync_queue (copy_id, kind, original_id, organization_id, requested_by, next_attempt_at, fields, full_sync)
      SELECT x.copy_id, x.kind, c.cloned_from_property_id, c.organization_id, _actor_id,
             now() + interval '1 minute' * ((queued + row_number() OVER (ORDER BY x.copy_id, x.kind) - 1) / 25), '{}'::text[], true
        FROM (SELECT u AS copy_id, 'content'::text AS kind FROM unnest(content_ids) u
              UNION ALL SELECT u, 'texts' FROM unnest(text_ids) u) x
        JOIN public.properties c ON c.id = x.copy_id
      ON CONFLICT (copy_id, kind) DO NOTHING;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n > 0 THEN queued := queued + n; need_sync := true; END IF;
      INSERT INTO public.property_copy_image_sync_queue (copy_id, original_id, organization_id, requested_by)
      SELECT c.id, c.cloned_from_property_id, c.organization_id, _actor_id FROM public.properties c WHERE c.id = ANY(image_ids)
      ON CONFLICT (copy_id) DO NOTHING;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n > 0 THEN need_kick := true; END IF;
    END IF;

    -- c. unitățile rămase nebifate pe portalurile bifate la ansamblu (fără cele doar cu ansamblu).
    FOR sel IN
      SELECT s.portal_key FROM public.development_portal_selections s
       WHERE s.development_id = dev.id AND s.enabled AND NOT (s.portal_key = ANY(public.development_parent_only_portals()))
       ORDER BY s.portal_key
    LOOP
      SELECT coalesce(array_agg(u ORDER BY u), '{}'::uuid[]) INTO ids
        FROM unnest(public.development_portal_remaining_units(dev.id, sel.portal_key)) u WHERE NOT (u = ANY(orphan_ids));
      IF cardinality(ids) = 0 THEN CONTINUE; END IF;
      reason := CASE
        WHEN (sel.portal_key = 'storia' AND storia_busy) OR (sel.portal_key <> 'storia' AND public.development_portal_busy(dev.id, sel.portal_key))
          THEN 'O operație este deja în curs pe acest portal.'
        WHEN NOT (sel.portal_key = ANY(eligible)) THEN 'Portalul nu este eligibil pentru ansamblu.'
        WHEN _allowed_portals IS NOT NULL AND NOT (sel.portal_key = ANY(_allowed_portals)) THEN 'Nepermis de administrator'
      END;
      IF reason IS NOT NULL THEN
        skipped := skipped || jsonb_build_object('portal', sel.portal_key, 'units', cardinality(ids), 'reason', reason);
        CONTINUE;
      END IF;
      publish := publish || jsonb_build_object(sel.portal_key, cardinality(ids));
      IF _start THEN
        -- Aceeași operație ca la „Reia unitățile rămase” (PP3): bifa ansamblului nu se scrie, Storia nu este solicitată din nou.
        INSERT INTO public.development_portal_jobs (organization_id, development_id, portal_key, enabled, requested_by, property_ids, total, changes)
        VALUES (dev.organization_id, dev.id, sel.portal_key, true, _actor_id, ids, cardinality(ids),
                jsonb_build_array(jsonb_build_object('portal_key', sel.portal_key, 'enabled', true)));
        need_kick := true;
      END IF;
    END LOOP;

    -- d. o singură cerere nouă pe unitate, în coada Storia existentă, doar cât ansamblul primește unități pe Storia.
    IF cardinality(unit_ids) > 0 THEN
      SELECT pub.status, pub.external_uuid, pub.desired_active INTO parent
        FROM public.development_portal_publications pub WHERE pub.development_id = dev.id AND pub.portal = 'storia';
      reason := CASE
        WHEN storia_busy THEN 'O operație este deja în curs pe acest portal.'
        WHEN NOT ('storia' = ANY(eligible)) THEN 'Portalul nu este eligibil pentru ansamblu.'
        WHEN _allowed_portals IS NOT NULL AND NOT ('storia' = ANY(_allowed_portals)) THEN 'Nepermis de administrator'
        WHEN NOT coalesce((SELECT s.enabled FROM public.development_portal_selections s WHERE s.development_id = dev.id AND s.portal_key = 'storia'), false)
          THEN 'Portalul nu este bifat la ansamblu.'
        WHEN parent.status IS DISTINCT FROM 'published' OR parent.external_uuid IS NULL OR NOT coalesce(parent.desired_active, false)
          THEN 'Ansamblul nu este publicat pe Storia.'
      END;
      IF reason IS NOT NULL THEN
        skipped := skipped || jsonb_build_object('portal', 'storia', 'units', cardinality(unit_ids), 'reason', reason, 'storiaErrors', true);
      ELSE
        retried := cardinality(unit_ids);
        IF _start THEN
          INSERT INTO public.storia_development_jobs (development_id, organization_id, operation, requested_by, unit_id)
          SELECT dev.id, dev.organization_id, 'unit', _actor_id, u FROM unnest(unit_ids) u
          ON CONFLICT DO NOTHING;
          need_storia := true;
        END IF;
      END IF;
    END IF;

    result := result || jsonb_build_object('id', dev.id, 'name', dev.name,
      'align', jsonb_build_object('copies', copies, 'content', cardinality(content_ids), 'texts', cardinality(text_ids), 'images', cardinality(image_ids)),
      'remove', cardinality(orphan_ids), 'publish', publish, 'storiaRetried', retried, 'skipped', skipped,
      'toOriginal', to_original, 'unresolved', unresolved);
  END LOOP;

  -- Pornirile se grupează: fiecare coadă este trezită o singură dată, la final.
  IF need_sync THEN PERFORM public.property_copy_sync_arm(); END IF;
  IF need_storia THEN PERFORM public.portal_publish_arm(); END IF;
  IF need_kick THEN PERFORM public.development_clone_kick(); END IF;
  RETURN jsonb_build_object('started', _start, 'developments', result);
END $function$;
REVOKE ALL ON FUNCTION public.development_resync(uuid, uuid, text[], text[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.development_resync(uuid, uuid, text[], text[], boolean) TO service_role;

REVOKE ALL ON FUNCTION public.property_copy_blank_false_columns() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_is_blank(jsonb, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_norm(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_actor_can_write(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_write_values(uuid, jsonb, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_write_original(uuid, jsonb, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_resync_plan(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_resync_preview(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_sync_apply(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_sync_enqueue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_push_to_original() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_texts_write_original(uuid, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_texts_resync_plan(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_texts_resync_preview(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_texts_apply(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_texts_enqueue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_texts_push_to_original() FROM PUBLIC, anon, authenticated;

-- ───────────── Recuperarea unică ─────────────
-- Valorile șterse de o sincronizare (păstrate în `old_values` ale rândului de jurnal) se pun înapoi în copie numai în câmpurile
-- încă goale; apoi originalul primește, tot numai în câmpurile lui goale, valoarea pe care o are acum copia. Nimic completat nu
-- se înlocuiește, iar a doua rulare nu mai găsește nimic de scris. Funcția există doar pe durata acestei migrări.
CREATE OR REPLACE FUNCTION public.property_copy_recover_from_audit(_audit_id uuid, _copy_ref text, _original_ref text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.audit_logs; c public.properties; o public.properties;
  ex text[] := public.property_copy_sync_excluded(); bf text[] := public.property_copy_blank_false_columns();
  cj jsonb; oj jsonb; vals jsonb; ovals jsonb; old_diff jsonb; prev text;
BEGIN
  SELECT * INTO a FROM public.audit_logs WHERE id = _audit_id AND action = 'property.synced_from_original' AND entity = 'property';
  IF NOT FOUND THEN RETURN jsonb_build_object('skipped', 'rândul de jurnal lipsește'); END IF;
  SELECT * INTO c FROM public.properties WHERE id = a.entity_id AND reference = _copy_ref AND deleted_at IS NULL
     AND development_id IS NOT NULL AND cloned_from_property_id IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('skipped', 'copia lipsește'); END IF;
  SELECT * INTO o FROM public.properties WHERE id = c.cloned_from_property_id AND reference = _original_ref AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('skipped', 'originalul lipsește'); END IF;

  cj := to_jsonb(c);
  SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) INTO vals
    FROM jsonb_each(coalesce(a.old_values, '{}'::jsonb)) e
   WHERE e.key <> ALL (ex) AND cj ? e.key
     AND NOT public.property_copy_is_blank(e.value, e.key = ANY (bf))
     AND public.property_copy_is_blank(cj -> e.key, e.key = ANY (bf));
  IF vals <> '{}'::jsonb THEN
    SELECT coalesce(jsonb_object_agg(k, cj -> k), '{}'::jsonb) INTO old_diff FROM jsonb_object_keys(vals) k;
    -- Scrierea copiei nu trece prin regula «copia scrie în original»: originalul primește mai jos numai câmpurile lui goale.
    prev := coalesce(current_setting('app.copy_sync_writer', true), '');
    PERFORM set_config('app.copy_sync_writer', 'on', true);
    PERFORM public.property_copy_write_values(c.id, vals, NULL);
    PERFORM set_config('app.copy_sync_writer', prev, true);
    INSERT INTO public.audit_logs (organization_id, action, entity, entity_id, old_values, new_values)
    VALUES (c.organization_id, 'property.recovered_after_sync', 'property', c.id, old_diff,
            jsonb_build_object('source', 'sv2_recovery', 'audit_id', a.id, 'copy_reference', c.reference, 'original_reference', o.reference, 'fields', vals));
  END IF;

  SELECT to_jsonb(p) INTO cj FROM public.properties p WHERE p.id = c.id;
  oj := to_jsonb(o);
  SELECT coalesce(jsonb_object_agg(e.key, cj -> e.key), '{}'::jsonb) INTO ovals
    FROM jsonb_each(coalesce(a.old_values, '{}'::jsonb)) e
   WHERE e.key <> ALL (ex) AND oj ? e.key
     AND NOT public.property_copy_is_blank(cj -> e.key, e.key = ANY (bf))
     AND public.property_copy_is_blank(oj -> e.key, e.key = ANY (bf));
  IF ovals <> '{}'::jsonb THEN
    SELECT coalesce(jsonb_object_agg(k, oj -> k), '{}'::jsonb) INTO old_diff FROM jsonb_object_keys(ovals) k;
    PERFORM public.property_copy_write_values(o.id, ovals, NULL);
    INSERT INTO public.audit_logs (organization_id, action, entity, entity_id, old_values, new_values)
    VALUES (o.organization_id, 'property.recovered_after_sync', 'property', o.id, old_diff,
            jsonb_build_object('source', 'sv2_recovery', 'audit_id', a.id, 'copy_reference', c.reference, 'original_reference', o.reference, 'fields', ovals));
  END IF;
  RETURN jsonb_build_object('copy', vals, 'original', ovals);
END $$;
REVOKE ALL ON FUNCTION public.property_copy_recover_from_audit(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- SV2-RECOVERY-RUN
-- HB-3660 (copia lui HB-3636): valorile șterse de sincronizarea din 28 decembrie 2026, 17:34 UTC.
SELECT public.property_copy_recover_from_audit('869adaed-b29e-4f8a-abd2-9e5c39c3d3bf'::uuid, 'HB-3660', 'HB-3636');
-- HB-3661 (copia lui HB-3635): valorile șterse de sincronizarea din 28 decembrie 2026, 22:27 UTC.
SELECT public.property_copy_recover_from_audit('920580be-0bdb-4105-88b6-078b9198cea4'::uuid, 'HB-3661', 'HB-3635');
DROP FUNCTION public.property_copy_recover_from_audit(uuid, text, text);
