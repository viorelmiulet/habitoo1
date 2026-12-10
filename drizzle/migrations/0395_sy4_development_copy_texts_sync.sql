-- lovable-cron-fallback-reviewed: no new schedule; reuses the bounded SY1 retry queue (armed only on a failed or locked copy update, unscheduled when drained or after 8 attempts)
-- SY4: copiile din ansambluri preiau textele per portal ale anunțului original.
-- Nu aliniază textele niciunei copii existente: sincronizarea pornește doar la schimbări ulterioare ale textelor originalului.

-- Coada existentă primește al treilea fel de lucru („texts”).
ALTER TABLE public.property_copy_sync_queue DROP CONSTRAINT IF EXISTS property_copy_sync_queue_kind_check;
ALTER TABLE public.property_copy_sync_queue ADD CONSTRAINT property_copy_sync_queue_kind_check CHECK (kind IN ('content','state','texts'));

-- Coloanele care rămân ale fiecărui rând (identitate și urme); orice altă coloană, și una adăugată ulterior, se preia.
CREATE OR REPLACE FUNCTION public.property_copy_texts_kept() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT ARRAY['id','organization_id','property_id','portal_key','created_by','updated_by','created_at','updated_at']
$$;

-- Face textele per portal ale unei copii identice cu ale originalului ei. Nu așteaptă după rânduri blocate
-- și nu aruncă erori: eșecul rămâne în coadă, cu mesajul lui, pentru reîncercare.
CREATE OR REPLACE FUNCTION public.property_copy_texts_apply(_copy_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q public.property_copy_sync_queue; c public.properties; o public.properties;
  kept text[] := public.property_copy_texts_kept(); before jsonb; after jsonb; changed text[];
  cols text; src text; sets text; jobs jsonb; actor uuid; old_diff jsonb; new_diff jsonb;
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
    SELECT coalesce(jsonb_object_agg(t.portal_key, to_jsonb(t) - kept), '{}'::jsonb) INTO before
      FROM public.property_portal_texts t WHERE t.property_id = c.id;
    SELECT coalesce(jsonb_object_agg(t.portal_key, to_jsonb(t) - kept), '{}'::jsonb) INTO after
      FROM public.property_portal_texts t WHERE t.property_id = o.id;
    SELECT array_agg(k ORDER BY k) INTO changed
      FROM (SELECT jsonb_object_keys(before) UNION SELECT jsonb_object_keys(after)) x(k)
     WHERE (before -> k) IS DISTINCT FROM (after -> k);
    IF changed IS NOT NULL THEN
      -- Textele care există doar pe copie se șterg.
      DELETE FROM public.property_portal_texts t WHERE t.property_id = c.id AND NOT (after ? t.portal_key);
      -- Restul devin identice cu ale originalului, pentru toate coloanele de conținut ale tabelului.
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
      SELECT coalesce(jsonb_object_agg(k, before -> k) FILTER (WHERE before ? k), '{}'::jsonb),
             coalesce(jsonb_object_agg(k, after -> k) FILTER (WHERE after ? k), '{}'::jsonb)
        INTO old_diff, new_diff FROM unnest(changed) k;
      INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
      VALUES (c.organization_id, q.requested_by, 'property_portal_texts.synced_from_original', 'property', c.id, old_diff,
              jsonb_build_object('source', 'original_sync', 'original_id', o.id, 'original_reference', o.reference,
                                 'copy_reference', c.reference, 'portals', to_jsonb(changed), 'texts', new_diff), q.requested_by);
      -- Ca la salvarea manuală a textelor: actualizare doar pe portalurile unde copia e deja publicată,
      -- aici restrânsă la portalurile al căror text s-a schimbat. Nu se creează selecții și nu se publică nimic nou.
      SELECT jsonb_agg(jsonb_build_object('property_id', c.id, 'portal_key', l.portal_key, 'next_attempt_at', to_jsonb(now())) ORDER BY l.portal_key)
        INTO jobs
        FROM (SELECT DISTINCT pl.portal_key FROM public.portal_listings pl
               WHERE pl.property_id = c.id AND pl.organization_id = c.organization_id
                 AND pl.portal_key = ANY (changed) AND pl.status IN ('published','in_feed')) l;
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

-- Reîncercarea comună: conținut, stare și texte per portal, în ordinea cererilor.
CREATE OR REPLACE FUNCTION public.property_copy_sync_tick() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, cron AS $$
DECLARE r record; n integer := 0; res text;
BEGIN
  FOR r IN SELECT copy_id, kind FROM public.property_copy_sync_queue
            WHERE next_attempt_at <= now() AND attempts < 8 ORDER BY requested_at, kind LIMIT 200 LOOP
    IF r.kind = 'state' THEN res := public.property_copy_state_apply(r.copy_id);
    ELSIF r.kind = 'texts' THEN res := public.property_copy_texts_apply(r.copy_id);
    ELSE res := public.property_copy_sync_apply(r.copy_id); END IF;
    IF res = 'synced' THEN n := n + 1; END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.property_copy_sync_queue WHERE attempts < 8) THEN
    BEGIN
      PERFORM cron.unschedule('property-copy-sync');
    EXCEPTION WHEN OTHERS THEN NULL; -- programarea era deja oprită
    END;
  END IF;
  RETURN n;
END $$;

-- La orice schimbare a textelor per portal ale unui original, copiile lui se aliniază pe loc.
-- Nimic de aici nu poate opri salvarea textelor originalului.
CREATE OR REPLACE FUNCTION public.property_copy_texts_enqueue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid; org uuid; actor uuid; c record;
  meta text[] := ARRAY['id','created_by','updated_by','created_at','updated_at'];
BEGIN
  IF pg_trigger_depth() > 8 THEN RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN pid := OLD.property_id; actor := OLD.updated_by;
  ELSE pid := NEW.property_id; actor := NEW.updated_by; END IF;
  IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - meta) IS NOT DISTINCT FROM (to_jsonb(OLD) - meta) THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.properties p WHERE p.cloned_from_property_id = pid
                   AND p.development_id IS NOT NULL AND p.deleted_at IS NULL) THEN RETURN NULL; END IF;
  BEGIN
    SELECT p.organization_id INTO org FROM public.properties p WHERE p.id = pid;
    IF NOT FOUND THEN RETURN NULL; END IF;
    actor := coalesce(auth.uid(), actor);
    FOR c IN SELECT p.id FROM public.properties p WHERE p.cloned_from_property_id = pid
               AND p.development_id IS NOT NULL AND p.deleted_at IS NULL ORDER BY p.id LOOP
      INSERT INTO public.property_copy_sync_queue (copy_id, kind, original_id, organization_id, requested_by)
      VALUES (c.id, 'texts', pid, org, actor)
      ON CONFLICT (copy_id, kind) DO UPDATE SET original_id = EXCLUDED.original_id, requested_by = EXCLUDED.requested_by,
        requested_at = now(), attempts = 0, last_error = NULL, next_attempt_at = now();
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

REVOKE ALL ON FUNCTION public.property_copy_texts_kept() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_texts_apply(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_texts_enqueue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_sync_tick() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS property_portal_texts_z_copy_sync ON public.property_portal_texts;
CREATE TRIGGER property_portal_texts_z_copy_sync AFTER INSERT OR UPDATE OR DELETE ON public.property_portal_texts
  FOR EACH ROW EXECUTE FUNCTION public.property_copy_texts_enqueue();