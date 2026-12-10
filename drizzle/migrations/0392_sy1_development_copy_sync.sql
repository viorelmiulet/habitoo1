-- lovable-cron-fallback-reviewed: bounded retry queue, armed only on a failed or locked copy update, unscheduled when drained or after 8 attempts
-- SY1: copiile din ansambluri preiau conținutul anunțului original.
-- Nu aliniază copiile existente: sincronizarea pornește doar la modificări ulterioare ale originalului.

CREATE TABLE IF NOT EXISTS public.property_copy_sync_queue (
  copy_id uuid PRIMARY KEY REFERENCES public.properties(id) ON DELETE CASCADE,
  original_id uuid NOT NULL,
  organization_id uuid,
  requested_by uuid,
  requested_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  last_attempt_at timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.property_copy_sync_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.property_copy_sync_queue FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.property_copy_sync_queue TO authenticated;
GRANT ALL ON public.property_copy_sync_queue TO service_role;
DROP POLICY IF EXISTS property_copy_sync_queue_superadmin ON public.property_copy_sync_queue;
CREATE POLICY property_copy_sync_queue_superadmin ON public.property_copy_sync_queue
  FOR SELECT TO authenticated USING (public.is_superadmin());

-- Coloanele care rămân ale copiei. Orice altă coloană din properties (și cele viitoare) se sincronizează.
CREATE OR REPLACE FUNCTION public.property_copy_sync_excluded() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT ARRAY[
    -- identitate
    'id','organization_id','reference','external_id','public_slug','created_at','created_by','updated_at','updated_by',
    -- legătura cu ansamblul
    'development_id','market','cloned_from_property_id','development_withdrawn_at',
    -- localizarea pe care unitatea o ia de la ansamblu
    'county','city','county_siruta_code','uat_siruta_code','locality_siruta_code','district','street','street_number',
    'address','lat','lng','location_precise','postal_code','postal_code_source','postal_code_resolved_at','postal_code_resolved_from',
    -- agentul responsabil
    'assigned_to',
    -- starea (SY2)
    'status','publish_status','published_at','archived_at','archived_by','pre_archive_status','deleted_at','deleted_by','pre_delete_status'
  ]::text[]
$$;

CREATE OR REPLACE FUNCTION public.property_copy_sync_arm() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, cron AS $$
BEGIN
  -- Programarea cu același nume se suprascrie, deci apelul repetat nu creează dubluri.
  PERFORM cron.schedule('property-copy-sync', '* * * * *', 'select public.property_copy_sync_tick()');
END $$;

-- Aduce o copie la conținutul curent al originalului ei. Nu așteaptă după rânduri blocate și nu aruncă erori:
-- eșecul rămâne în coadă, cu mesajul lui, pentru reîncercare.
CREATE OR REPLACE FUNCTION public.property_copy_sync_apply(_copy_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q public.property_copy_sync_queue; c public.properties; o public.properties;
  ex text[] := public.property_copy_sync_excluded(); sets text; before jsonb; after jsonb; old_diff jsonb; new_diff jsonb;
BEGIN
  SELECT * INTO q FROM public.property_copy_sync_queue WHERE copy_id = _copy_id FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  BEGIN
    SELECT * INTO c FROM public.properties WHERE id = _copy_id FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN
      IF EXISTS (SELECT 1 FROM public.properties WHERE id = _copy_id) THEN
        UPDATE public.property_copy_sync_queue SET next_attempt_at = now() WHERE copy_id = _copy_id;
        RETURN 'locked';
      END IF;
      DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id;
      RETURN 'skipped';
    END IF;
    IF c.deleted_at IS NOT NULL OR c.development_id IS NULL OR c.cloned_from_property_id IS NULL THEN
      DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id;
      RETURN 'skipped';
    END IF;
    SELECT * INTO o FROM public.properties WHERE id = c.cloned_from_property_id;
    IF NOT FOUND THEN
      DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id;
      RETURN 'skipped';
    END IF;
    before := to_jsonb(c) - ex; after := to_jsonb(o) - ex;
    IF before IS DISTINCT FROM after THEN
      SELECT string_agg(format('%1$I = o.%1$I', a.attname), ', ' ORDER BY a.attnum) INTO sets
        FROM pg_attribute a
       WHERE a.attrelid = 'public.properties'::regclass AND a.attnum > 0 AND NOT a.attisdropped
         AND a.attgenerated = '' AND a.attname <> ALL (ex);
      EXECUTE format('UPDATE public.properties c SET %s, updated_by = coalesce($2, c.updated_by) FROM public.properties o WHERE c.id = $1 AND o.id = c.cloned_from_property_id', sets)
        USING _copy_id, q.requested_by;
      SELECT coalesce(jsonb_object_agg(k, before -> k), '{}'::jsonb), coalesce(jsonb_object_agg(k, after -> k), '{}'::jsonb)
        INTO old_diff, new_diff
        FROM jsonb_object_keys(after) k WHERE (before -> k) IS DISTINCT FROM (after -> k);
      INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
      VALUES (c.organization_id, q.requested_by, 'property.synced_from_original', 'property', c.id, old_diff,
              jsonb_build_object('source', 'original_sync', 'original_id', o.id, 'original_reference', o.reference,
                                 'copy_reference', c.reference, 'fields', new_diff), q.requested_by);
    END IF;
    DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id;
    RETURN 'synced';
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.property_copy_sync_queue
       SET attempts = attempts + 1, last_error = left(SQLERRM, 500), last_attempt_at = now(),
           next_attempt_at = now() + least(interval '1 minute' * power(2, attempts), interval '1 hour')
     WHERE copy_id = _copy_id;
    RETURN 'failed';
  END;
END $$;

-- Reîncercarea: rulează doar cât timp există copii neactualizate, apoi se oprește singură.
CREATE OR REPLACE FUNCTION public.property_copy_sync_tick() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, cron AS $$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN SELECT copy_id FROM public.property_copy_sync_queue
            WHERE next_attempt_at <= now() AND attempts < 8 ORDER BY requested_at LIMIT 200 LOOP
    IF public.property_copy_sync_apply(r.copy_id) = 'synced' THEN n := n + 1; END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.property_copy_sync_queue WHERE attempts < 8) THEN
    BEGIN
      PERFORM cron.unschedule('property-copy-sync');
    EXCEPTION WHEN OTHERS THEN NULL; -- programarea era deja oprită
    END;
  END IF;
  RETURN n;
END $$;

-- La modificarea conținutului unui original, copiile lui din ansambluri sunt puse în coadă și actualizate pe loc.
-- Nimic de aici nu poate opri salvarea originalului.
CREATE OR REPLACE FUNCTION public.property_copy_sync_enqueue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ex text[]; actor uuid; c record;
BEGIN
  IF pg_trigger_depth() > 8 THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.properties p WHERE p.cloned_from_property_id = NEW.id
                   AND p.development_id IS NOT NULL AND p.deleted_at IS NULL) THEN RETURN NULL; END IF;
  ex := public.property_copy_sync_excluded();
  IF (to_jsonb(NEW) - ex) IS NOT DISTINCT FROM (to_jsonb(OLD) - ex) THEN RETURN NULL; END IF;
  BEGIN
    actor := coalesce(auth.uid(), NEW.updated_by);
    FOR c IN SELECT p.id FROM public.properties p WHERE p.cloned_from_property_id = NEW.id
               AND p.development_id IS NOT NULL AND p.deleted_at IS NULL ORDER BY p.id LOOP
      INSERT INTO public.property_copy_sync_queue (copy_id, original_id, organization_id, requested_by)
      VALUES (c.id, NEW.id, NEW.organization_id, actor)
      ON CONFLICT (copy_id) DO UPDATE SET original_id = EXCLUDED.original_id, requested_by = EXCLUDED.requested_by,
        requested_at = now(), attempts = 0, last_error = NULL, next_attempt_at = now();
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

REVOKE ALL ON FUNCTION public.property_copy_sync_apply(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_sync_tick() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_sync_arm() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_sync_enqueue() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS properties_z_copy_sync ON public.properties;
CREATE TRIGGER properties_z_copy_sync AFTER UPDATE ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.property_copy_sync_enqueue();