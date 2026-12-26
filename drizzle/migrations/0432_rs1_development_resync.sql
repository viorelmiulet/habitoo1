-- lovable-cron-fallback-reviewed: no new schedule; arms the existing bounded crons `property-copy-sync` and `portal-publish-worker` (each unschedules itself once its queue is drained) and kicks the development worker once
-- RS1 — resincronizarea tuturor ansamblurilor, la cererea utilizatorului.
-- O singură funcție nouă, apelată doar de server. Nimic nu este pornit de această migrare.
--   _start = false: doar numără; nu scrie nimic.
--   _start = true : face aceleași lucruri pe care le-a numărat „verifică”.
-- Pe fiecare ansamblu neșters al agenției pe care actorul îl poate edita:
--   a. copiile diferite de original (conținut, texte per portal, poze) intră în cozile existente (SY1, SY3, SY4);
--   b. copiile cu originalul șters se șterg reversibil, cu retragere prin coada obișnuită (calea SY2/SY6);
--   c. pe fiecare portal bifat la ansamblu și liber, unitățile rămase nebifate pornesc ca operație obișnuită
--      din `development_portal_jobs`, cu lista din `development_portal_remaining_units` (PP3);
--   d. unitățile cu eroare pe Storia, bifate și active, primesc o singură cerere nouă în coada Storia.
-- Unitățile retrase manual nu sunt atinse. Bifele ansamblurilor, eligibilitatea și permisiunile nu se schimbă.
-- Portalurile ocupate (PP1) și ansamblurile cu o operație pe unități în curs sunt sărite și raportate.
-- Cererile deja aflate în cozi nu se numără și nu se dublează; workerul este pornit o singură dată, la final.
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
      INSERT INTO public.property_copy_sync_queue (copy_id, kind, original_id, organization_id, requested_by, next_attempt_at)
      SELECT x.copy_id, x.kind, c.cloned_from_property_id, c.organization_id, _actor_id,
             now() + interval '1 minute' * ((queued + row_number() OVER (ORDER BY x.copy_id, x.kind) - 1) / 25)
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
      'remove', cardinality(orphan_ids), 'publish', publish, 'storiaRetried', retried, 'skipped', skipped);
  END LOOP;

  -- Pornirile se grupează: fiecare coadă este trezită o singură dată, la final.
  IF need_sync THEN PERFORM public.property_copy_sync_arm(); END IF;
  IF need_storia THEN PERFORM public.portal_publish_arm(); END IF;
  IF need_kick THEN PERFORM public.development_clone_kick(); END IF;
  RETURN jsonb_build_object('started', _start, 'developments', result);
END $function$;
REVOKE ALL ON FUNCTION public.development_resync(uuid, uuid, text[], text[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.development_resync(uuid, uuid, text[], text[], boolean) TO service_role;