-- lovable-cron-fallback-reviewed: no new schedule; arms the existing bounded SY1 retry cron `property-copy-sync` (unscheduled by its own tick once the queue is drained or after 8 attempts)
-- SY7: alinierea unică a copiilor vechi din ansambluri cu originalele lor.
-- Sincronizarea (SY1–SY4) pornește doar la o modificare nouă a originalului; copiile făcute înainte au rămas diferite.
-- Migrarea doar notează cererile în cozile existente, pentru copiile neșterse cu original neșters care diferă de el:
--   • conținut (coloanele din afara `property_copy_sync_excluded()`) → `property_copy_sync_queue`, kind 'content';
--   • texte per portal (coloanele din afara `property_copy_texts_kept()`) → `property_copy_sync_queue`, kind 'texts';
--   • poze (fișier lipsă sau în plus, altă ordine, alte atribute) → `property_copy_image_sync_queue`, coada pozelor din SY3.
-- Nu actualizează niciun anunț și nu schimbă nicio funcție: prelucrarea, jurnalul și cererile către portaluri rămân ale
-- mecanismului existent. Conținutul și textele pleacă în loturi de 25 pe minut; pozele, în ritmul lucrătorului lor.
-- O cerere deja aflată în coadă nu este atinsă, iar fără diferențe o a doua rulare nu notează nimic.
DO $sy7$
DECLARE n_sync integer := 0; n_images integer := 0; n integer;
BEGIN
  WITH diff AS (
    SELECT c.id AS copy_id, 'content'::text AS kind, o.id AS original_id, c.organization_id, o.updated_by
      FROM public.properties c
      JOIN public.properties o ON o.id = c.cloned_from_property_id
     WHERE c.development_id IS NOT NULL AND c.deleted_at IS NULL AND o.deleted_at IS NULL
       AND (to_jsonb(c) - public.property_copy_sync_excluded()) IS DISTINCT FROM (to_jsonb(o) - public.property_copy_sync_excluded())
    UNION ALL
    SELECT c.id, 'texts', o.id, c.organization_id, o.updated_by
      FROM public.properties c
      JOIN public.properties o ON o.id = c.cloned_from_property_id
     WHERE c.development_id IS NOT NULL AND c.deleted_at IS NULL AND o.deleted_at IS NULL
       AND (SELECT coalesce(jsonb_object_agg(t.portal_key, to_jsonb(t) - public.property_copy_texts_kept()), '{}'::jsonb)
              FROM public.property_portal_texts t WHERE t.property_id = c.id)
           IS DISTINCT FROM
           (SELECT coalesce(jsonb_object_agg(t.portal_key, to_jsonb(t) - public.property_copy_texts_kept()), '{}'::jsonb)
              FROM public.property_portal_texts t WHERE t.property_id = o.id)
  )
  INSERT INTO public.property_copy_sync_queue (copy_id, kind, original_id, organization_id, requested_by, next_attempt_at)
  SELECT d.copy_id, d.kind, d.original_id, d.organization_id, d.updated_by,
         now() + interval '1 minute' * ((row_number() OVER (ORDER BY d.copy_id, d.kind) - 1) / 25)
    FROM diff d
  ON CONFLICT (copy_id, kind) DO NOTHING;
  GET DIAGNOSTICS n_sync = ROW_COUNT;

  INSERT INTO public.property_copy_image_sync_queue (copy_id, original_id, organization_id, requested_by)
  SELECT c.id, o.id, c.organization_id, o.updated_by
    FROM public.properties c
    JOIN public.properties o ON o.id = c.cloned_from_property_id
   WHERE c.development_id IS NOT NULL AND c.deleted_at IS NULL AND o.deleted_at IS NULL
     AND EXISTS (
       SELECT 1
         FROM (SELECT coalesce(d.target_path, 'url:' || d.target_url) AS k, d.pos, d.is_confidential, d.include_in_publish, d.alt,
                      (d.is_floor_plan AND d.pos > 0) AS floor
                 FROM public.property_copy_images_desired(c.id) d) want
         FULL JOIN (SELECT coalesce(i.storage_path, 'url:' || i.url) AS k, i.is_confidential, i.include_in_publish, i.alt, i.is_floor_plan,
                           (row_number() OVER (ORDER BY i.position ASC NULLS LAST, i.created_at ASC, i.id ASC) - 1)::integer AS ord
                      FROM public.property_images i WHERE i.property_id = c.id) have ON have.k = want.k
        WHERE want.k IS NULL OR have.k IS NULL OR have.ord <> want.pos
           OR (have.is_confidential, have.include_in_publish, have.alt, have.is_floor_plan)
              IS DISTINCT FROM (want.is_confidential, want.include_in_publish, want.alt, want.floor))
  ON CONFLICT (copy_id) DO NOTHING;
  GET DIAGNOSTICS n_images = ROW_COUNT;

  RAISE NOTICE 'SY7: % cereri de conținut/texte, % cereri de poze.', n_sync, n_images;
  IF n_sync > 0 THEN PERFORM public.property_copy_sync_arm(); END IF;
  IF n_images > 0 THEN PERFORM public.development_clone_kick(); END IF;
END $sy7$;