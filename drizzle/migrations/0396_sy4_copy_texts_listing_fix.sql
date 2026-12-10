-- SY4: perechile copie–portal deja publicate se citesc din coloanele reale ale portal_listings (portal, status published/updated).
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
      -- Actualizare doar pe portalurile unde copia e deja publicată (anunț de portal „published” sau „updated”),
      -- aici restrânsă la portalurile al căror text s-a schimbat. Nu se creează selecții și nu se publică nimic nou.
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

REVOKE ALL ON FUNCTION public.property_copy_texts_apply(uuid) FROM PUBLIC, anon, authenticated;