-- lovable-cron-fallback-reviewed: no new schedule; reuses the bounded SY1 retry queue (armed only on a failed or locked copy update, unscheduled when drained or after 8 attempts)
-- SY2: copiile din ansambluri preiau starea anunțului original (status, publicare, arhivare, ștergere).
-- Nu schimbă starea niciunei copii existente: sincronizarea pornește doar la schimbări ulterioare ale originalului.

-- Coada existentă primește al doilea fel de lucru („state”), separat de conținut („content”).
ALTER TABLE public.property_copy_sync_queue ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'content';
ALTER TABLE public.property_copy_sync_queue ADD COLUMN IF NOT EXISTS state jsonb;
ALTER TABLE public.property_copy_sync_queue DROP CONSTRAINT IF EXISTS property_copy_sync_queue_kind_check;
ALTER TABLE public.property_copy_sync_queue ADD CONSTRAINT property_copy_sync_queue_kind_check CHECK (kind IN ('content','state'));
ALTER TABLE public.property_copy_sync_queue DROP CONSTRAINT IF EXISTS property_copy_sync_queue_pkey;
ALTER TABLE public.property_copy_sync_queue ADD CONSTRAINT property_copy_sync_queue_pkey PRIMARY KEY (copy_id, kind);

-- Copiile șterse de sincronizare: doar ele sunt restaurate odată cu originalul.
CREATE TABLE IF NOT EXISTS public.property_copy_sync_deletions (
  copy_id uuid PRIMARY KEY REFERENCES public.properties(id) ON DELETE CASCADE,
  original_id uuid NOT NULL,
  deleted_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS property_copy_sync_deletions_original_idx ON public.property_copy_sync_deletions (original_id);
REVOKE ALL ON public.property_copy_sync_deletions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.property_copy_sync_deletions TO authenticated;
GRANT ALL ON public.property_copy_sync_deletions TO service_role;
ALTER TABLE public.property_copy_sync_deletions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS property_copy_sync_deletions_superadmin ON public.property_copy_sync_deletions;
CREATE POLICY property_copy_sync_deletions_superadmin ON public.property_copy_sync_deletions
  FOR SELECT TO authenticated USING (public.is_superadmin());

-- ── Ștergerea și restaurarea: aceleași scrieri ca până acum, mutate într-un nucleu comun.
-- `delete_property` / `restore_property` păstrează verificările de drepturi și apelează nucleul;
-- sincronizarea apelează același nucleu pentru copii (dreptul vine din ștergerea originalului).
CREATE OR REPLACE FUNCTION public.property_soft_delete_apply(_id uuid, _actor uuid, _sync jsonb DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE p record;
BEGIN
  SELECT id, organization_id, status, deleted_at, reference INTO p
    FROM public.properties WHERE id = _id FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Anunțul nu a fost găsit.' USING ERRCODE = 'P0002'; END IF;
  IF p.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Anunțul este deja șters.'; END IF;
  PERFORM set_config('habitoo.property_soft_delete', 'on', true);
  UPDATE public.properties SET deleted_at = now(), deleted_by = _actor, pre_delete_status = p.status WHERE id = _id;
  PERFORM set_config('habitoo.property_soft_delete', 'off', true);
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values)
  VALUES (p.organization_id, _actor, 'property.deleted', 'property', _id,
          jsonb_build_object('status', p.status, 'reference', p.reference),
          jsonb_build_object('deleted', true) || coalesce(_sync, '{}'::jsonb));
  RETURN p.organization_id;
END $function$;

CREATE OR REPLACE FUNCTION public.property_restore_apply(_id uuid, _actor uuid, _sync jsonb DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE p record;
BEGIN
  SELECT id, organization_id, deleted_at, pre_delete_status, status, reference INTO p
    FROM public.properties WHERE id = _id FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Anunțul nu a fost găsit.' USING ERRCODE = 'P0002'; END IF;
  IF p.deleted_at IS NULL THEN RAISE EXCEPTION 'Anunțul nu este șters.'; END IF;
  PERFORM set_config('habitoo.property_soft_delete', 'on', true);
  UPDATE public.properties
     SET deleted_at = NULL, deleted_by = NULL,
         status = coalesce(p.pre_delete_status, p.status), pre_delete_status = NULL
   WHERE id = _id;
  PERFORM set_config('habitoo.property_soft_delete', 'off', true);
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values)
  VALUES (p.organization_id, _actor, 'property.restored', 'property', _id,
          jsonb_build_object('deleted', true, 'reference', p.reference),
          jsonb_build_object('status', coalesce(p.pre_delete_status, p.status)) || coalesce(_sync, '{}'::jsonb));
  RETURN p.organization_id;
END $function$;

CREATE OR REPLACE FUNCTION public.delete_property(_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE p record; uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Neautentificat.' USING ERRCODE = '42501'; END IF;
  SELECT id, organization_id, assigned_to, status, deleted_at, reference INTO p
    FROM public.properties WHERE id = _id FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Anunțul nu a fost găsit.' USING ERRCODE = 'P0002'; END IF;
  IF p.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Anunțul este deja șters.'; END IF;
  IF NOT (
    public.is_superadmin()
    OR (p.organization_id = public.current_org() AND (
          EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = uid AND r.role = 'agency_admin' AND r.organization_id = p.organization_id)
          OR p.assigned_to = uid))
  ) THEN
    RAISE EXCEPTION 'Nu ai dreptul să ștergi acest anunț.' USING ERRCODE = '42501';
  END IF;
  RETURN public.property_soft_delete_apply(_id, uid, NULL);
END $function$;

CREATE OR REPLACE FUNCTION public.restore_property(_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Doar administratorul platformei poate restabili anunțuri.' USING ERRCODE = '42501';
  END IF;
  RETURN public.property_restore_apply(_id, uid, NULL);
END $function$;

-- ── Sincronizarea conținutului (SY1): aceeași logică, restrânsă la rândurile de conținut din coadă.
CREATE OR REPLACE FUNCTION public.property_copy_sync_apply(_copy_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q public.property_copy_sync_queue; c public.properties; o public.properties;
  ex text[] := public.property_copy_sync_excluded(); sets text; before jsonb; after jsonb; old_diff jsonb; new_diff jsonb;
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
      INSERT INTO public.property_copy_sync_queue (copy_id, kind, original_id, organization_id, requested_by)
      VALUES (c.id, 'content', NEW.id, NEW.organization_id, actor)
      ON CONFLICT (copy_id, kind) DO UPDATE SET original_id = EXCLUDED.original_id, requested_by = EXCLUDED.requested_by,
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

-- ── Sincronizarea stării (SY2)

-- Cere retragerea copiei de pe portalurile ei, pe coada existentă de retrageri.
-- Elementul cu portalul '__all__' este desfăcut de lucrătorul de retrageri în câte o retragere
-- pentru fiecare portal bifat, cu exact planul folosit la schimbarea manuală de status.
CREATE OR REPLACE FUNCTION public.property_copy_state_withdraw(_org uuid, _copy uuid, _reason text, _actor uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.portal_publications pp
                  WHERE pp.organization_id = _org AND pp.property_id = _copy AND pp.enabled = true) THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.portal_status_withdraw_items i
              WHERE i.property_id = _copy AND i.portal_key = '__all__' AND i.reason = _reason
                AND i.status IN ('queued','running')) THEN RETURN; END IF;
  INSERT INTO public.portal_status_withdraw_items (organization_id, property_id, portal_key, reason, status, requested_by)
  VALUES (_org, _copy, '__all__', _reason, 'queued', _actor);
  PERFORM public.portal_status_withdraw_arm();
END $$;

-- Aduce o copie la starea cerută de ultima schimbare a originalului. Nu așteaptă după rânduri blocate
-- și nu aruncă erori: eșecul rămâne în coadă, cu mesajul lui, pentru reîncercare.
CREATE OR REPLACE FUNCTION public.property_copy_state_apply(_copy_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q public.property_copy_sync_queue; c public.properties; n public.properties; o public.properties;
  m public.property_copy_sync_deletions; st jsonb; patch jsonb := '{}'::jsonb; info jsonb; reason text;
  old_diff jsonb; new_diff jsonb;
BEGIN
  SELECT * INTO q FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'state' FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  BEGIN
    SELECT * INTO c FROM public.properties WHERE id = _copy_id FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN
      IF EXISTS (SELECT 1 FROM public.properties WHERE id = _copy_id) THEN
        UPDATE public.property_copy_sync_queue SET next_attempt_at = now() WHERE copy_id = _copy_id AND kind = 'state';
        RETURN 'locked';
      END IF;
      DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'state';
      RETURN 'skipped';
    END IF;
    SELECT * INTO o FROM public.properties WHERE id = q.original_id;
    IF NOT FOUND OR c.development_id IS NULL OR c.cloned_from_property_id IS DISTINCT FROM q.original_id THEN
      DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'state';
      RETURN 'skipped';
    END IF;
    st := coalesce(q.state, '{}'::jsonb);
    info := jsonb_build_object('source', 'original_sync', 'original_id', o.id, 'original_reference', o.reference,
                               'copy_reference', c.reference);

    IF st ? 'delete' THEN
      IF (st ->> 'delete')::boolean THEN
        -- Ștergerea originalului șterge copia, cu retragerile obișnuite.
        IF c.deleted_at IS NULL THEN
          PERFORM public.property_soft_delete_apply(c.id, q.requested_by, info);
          INSERT INTO public.property_copy_sync_deletions (copy_id, original_id, deleted_at)
          SELECT p.id, o.id, p.deleted_at FROM public.properties p WHERE p.id = c.id
          ON CONFLICT (copy_id) DO UPDATE SET original_id = EXCLUDED.original_id, deleted_at = EXCLUDED.deleted_at, created_at = now();
          PERFORM public.property_copy_state_withdraw(c.organization_id, c.id, 'deleted', q.requested_by);
        END IF;
      ELSE
        -- Restaurarea originalului restaurează doar copia ștearsă de sincronizare, fără republicare.
        SELECT * INTO m FROM public.property_copy_sync_deletions WHERE copy_id = c.id AND original_id = o.id;
        IF FOUND THEN
          IF c.deleted_at IS NOT NULL AND c.deleted_at = m.deleted_at THEN
            PERFORM public.property_restore_apply(c.id, q.requested_by, info);
          END IF;
          DELETE FROM public.property_copy_sync_deletions WHERE copy_id = c.id;
        END IF;
      END IF;
    ELSIF c.deleted_at IS NULL THEN
      IF st ? 'status' AND (st ->> 'status') IS DISTINCT FROM c.status::text THEN
        patch := patch || jsonb_build_object('status', st -> 'status');
      END IF;
      IF st ? 'archived' THEN
        IF (st ->> 'archived')::boolean AND c.archived_at IS NULL THEN
          patch := patch || jsonb_build_object('archived_at', now(), 'archived_by', q.requested_by,
                                               'pre_archive_status', CASE WHEN c.status::text = 'archived' THEN to_jsonb(c.pre_archive_status) ELSE to_jsonb(c.status) END);
        ELSIF NOT (st ->> 'archived')::boolean AND (c.archived_at IS NOT NULL OR c.pre_archive_status IS NOT NULL) THEN
          patch := patch || jsonb_build_object('archived_at', NULL, 'archived_by', NULL, 'pre_archive_status', NULL);
          IF NOT (st ? 'status') AND c.status::text = 'archived' THEN
            patch := patch || jsonb_build_object('status', coalesce(to_jsonb(c.pre_archive_status), to_jsonb('draft'::text)));
          END IF;
        END IF;
      END IF;
      IF st ? 'publish_status' AND (st ->> 'publish_status') IS DISTINCT FROM c.publish_status THEN
        patch := patch || jsonb_build_object('publish_status', st -> 'publish_status');
      END IF;
      IF patch <> '{}'::jsonb THEN
        -- Tipurile coloanelor vin din rândul copiei, deci aceeași scriere ca o schimbare manuală.
        n := jsonb_populate_record(c, patch);
        UPDATE public.properties
           SET status = n.status, publish_status = n.publish_status, archived_at = n.archived_at,
               archived_by = n.archived_by, pre_archive_status = n.pre_archive_status,
               updated_by = coalesce(q.requested_by, updated_by)
         WHERE id = c.id;
        SELECT coalesce(jsonb_object_agg(k, to_jsonb(c) -> k), '{}'::jsonb), coalesce(jsonb_object_agg(k, to_jsonb(n) -> k), '{}'::jsonb)
          INTO old_diff, new_diff FROM jsonb_object_keys(patch) k;
        INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
        VALUES (c.organization_id, q.requested_by, 'property.state_synced_from_original', 'property', c.id, old_diff,
                info || jsonb_build_object('fields', new_diff), q.requested_by);
        -- Aceleași retrageri ca la schimbarea manuală: vândut, închiriat sau arhivat.
        IF patch ? 'status' THEN
          reason := CASE n.status::text WHEN 'sold' THEN 'status_sold' WHEN 'rented' THEN 'status_rented' WHEN 'archived' THEN 'archived' END;
          IF reason IS NOT NULL THEN
            PERFORM public.property_copy_state_withdraw(c.organization_id, c.id, reason, q.requested_by);
          END IF;
        END IF;
      END IF;
    END IF;
    DELETE FROM public.property_copy_sync_queue WHERE copy_id = _copy_id AND kind = 'state';
    RETURN 'synced';
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.property_copy_sync_queue
       SET attempts = attempts + 1, last_error = left(SQLERRM, 500), last_attempt_at = now(),
           next_attempt_at = now() + least(interval '1 minute' * power(2, attempts), interval '1 hour')
     WHERE copy_id = _copy_id AND kind = 'state';
    RETURN 'failed';
  END;
END $$;

-- Reîncercarea comună: conținut și stare, în ordinea cererilor.
CREATE OR REPLACE FUNCTION public.property_copy_sync_tick() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, cron AS $$
DECLARE r record; n integer := 0; res text;
BEGIN
  FOR r IN SELECT copy_id, kind FROM public.property_copy_sync_queue
            WHERE next_attempt_at <= now() AND attempts < 8 ORDER BY requested_at, kind LIMIT 200 LOOP
    IF r.kind = 'state' THEN res := public.property_copy_state_apply(r.copy_id);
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

-- La schimbarea stării unui original, copiile lui primesc schimbarea pe loc.
-- Nimic de aici nu poate opri salvarea originalului.
CREATE OR REPLACE FUNCTION public.property_copy_state_enqueue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE st jsonb := '{}'::jsonb; actor uuid; c record; restoring boolean;
BEGIN
  IF pg_trigger_depth() > 8 THEN RETURN NULL; END IF;
  restoring := OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL;
  IF restoring THEN
    IF NOT EXISTS (SELECT 1 FROM public.property_copy_sync_deletions d WHERE d.original_id = NEW.id) THEN RETURN NULL; END IF;
    st := jsonb_build_object('delete', false);
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.properties p WHERE p.cloned_from_property_id = NEW.id
                     AND p.development_id IS NOT NULL AND p.deleted_at IS NULL) THEN RETURN NULL; END IF;
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
      st := jsonb_build_object('delete', true);
    ELSIF NEW.deleted_at IS NULL THEN
      IF NEW.status IS DISTINCT FROM OLD.status THEN st := st || jsonb_build_object('status', NEW.status); END IF;
      IF (NEW.archived_at IS NULL) IS DISTINCT FROM (OLD.archived_at IS NULL) THEN
        st := st || jsonb_build_object('archived', NEW.archived_at IS NOT NULL);
      END IF;
      IF NEW.publish_status IS DISTINCT FROM OLD.publish_status THEN
        -- Nepublicarea se preia; publicarea din nou a originalului nu republică nimic.
        st := st || jsonb_build_object('publish_status', CASE WHEN NEW.publish_status = 'published' THEN NULL ELSE NEW.publish_status END);
      END IF;
    END IF;
  END IF;
  IF st = '{}'::jsonb THEN RETURN NULL; END IF;
  BEGIN
    actor := coalesce(auth.uid(), CASE WHEN st ? 'delete' THEN NEW.deleted_by END, NEW.archived_by, NEW.updated_by);
    FOR c IN
      SELECT p.id FROM public.properties p
       WHERE NOT restoring AND p.cloned_from_property_id = NEW.id AND p.development_id IS NOT NULL AND p.deleted_at IS NULL
      UNION
      SELECT d.copy_id FROM public.property_copy_sync_deletions d WHERE restoring AND d.original_id = NEW.id
      ORDER BY 1 LOOP
      -- O cerere rămasă în coadă se completează cu schimbarea nouă; cheile nule se scot.
      INSERT INTO public.property_copy_sync_queue (copy_id, kind, original_id, organization_id, requested_by, state)
      VALUES (c.id, 'state', NEW.id, NEW.organization_id, actor, jsonb_strip_nulls(st))
      ON CONFLICT (copy_id, kind) DO UPDATE SET original_id = EXCLUDED.original_id, requested_by = EXCLUDED.requested_by,
        state = jsonb_strip_nulls(CASE WHEN st ? 'delete' THEN st
                                       ELSE (coalesce(public.property_copy_sync_queue.state, '{}'::jsonb) - 'delete') || st END),
        requested_at = now(), attempts = 0, last_error = NULL, next_attempt_at = now();
      PERFORM public.property_copy_state_apply(c.id);
    END LOOP;
    IF EXISTS (SELECT 1 FROM public.property_copy_sync_queue WHERE attempts < 8) THEN
      PERFORM public.property_copy_sync_arm();
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'property_copy_state_sync: % (original %)', SQLERRM, NEW.id;
  END;
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION public.property_soft_delete_apply(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_restore_apply(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_state_withdraw(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_state_apply(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.property_copy_state_enqueue() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS properties_z_copy_state_sync ON public.properties;
CREATE TRIGGER properties_z_copy_state_sync AFTER UPDATE ON public.properties
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.publish_status IS DISTINCT FROM NEW.publish_status
        OR OLD.archived_at IS DISTINCT FROM NEW.archived_at OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
  EXECUTE FUNCTION public.property_copy_state_enqueue();