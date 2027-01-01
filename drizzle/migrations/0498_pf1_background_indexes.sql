-- PF1: sarcinile din fundal nu mai citesc tot istoricul `portal_publish_jobs` la fiecare apel.

-- 1. `claim_portal_publish_jobs` (și `portal_publish_tick`) caută lucrările încheiate care mai au o actualizare de contact
--    de trimis. Aproape niciodată nu există una: indexul rămâne gol, iar căutarea nu mai trece prin tot tabelul.
CREATE INDEX IF NOT EXISTS portal_publish_jobs_contact_update_pending
  ON public.portal_publish_jobs (id)
  WHERE contact_update_requested_by IS NOT NULL;

-- 2. Reluarea La Cheie pornește de la puținele lucrări eșuate, nu de la tot istoricul portalului.
CREATE INDEX IF NOT EXISTS portal_publish_jobs_lacheie_image_limit
  ON public.portal_publish_jobs (organization_id, property_id)
  WHERE portal_key = 'lacheie' AND status = 'error' AND enabled AND cancelled_at IS NULL;

-- Aceleași reguli ca în 0324: se reia numai ULTIMA lucrare La Cheie a anunțului, dacă este o eroare de limită de poze.
-- Diferă doar felul în care este găsită: întâi lucrările eșuate (indexul de mai sus), apoi verificarea că nu există
-- una mai nouă pentru același anunț (aceeași ordine: created_at, apoi id), în loc de sortarea întregului istoric.
CREATE OR REPLACE FUNCTION public.requeue_lacheie_image_limit_jobs(_defer boolean DEFAULT false)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer := 0; released integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('lacheie_image_limit_recovery'));
  IF NOT _defer THEN
    UPDATE public.portal_publish_jobs SET next_attempt_at = now()
      WHERE portal_key = 'lacheie' AND status = 'queued' AND cancelled_at IS NULL
        AND lacheie_image_limit_retry_of IS NOT NULL AND next_attempt_at = 'infinity'::timestamptz;
    GET DIAGNOSTICS released = ROW_COUNT;
  END IF;
  WITH latest AS (
    SELECT c.* FROM public.portal_publish_jobs c
      WHERE c.portal_key = 'lacheie' AND c.status = 'error' AND c.enabled AND c.cancelled_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.portal_publish_jobs newer
          WHERE newer.portal_key = 'lacheie' AND newer.organization_id = c.organization_id
            AND newer.property_id = c.property_id
            AND (newer.created_at, newer.id) > (c.created_at, c.id))
  ), inserted AS (
    INSERT INTO public.portal_publish_jobs(organization_id, property_id, portal_key, enabled, promoted,
      sync_existing, requested_by, superadmin, operation, next_attempt_at, lacheie_image_limit_retry_of)
    SELECT j.organization_id, j.property_id, 'lacheie', true, j.promoted, true,
      j.requested_by, j.superadmin, 'apply', CASE WHEN _defer THEN 'infinity'::timestamptz ELSE now() END, j.id
      FROM latest j JOIN public.properties p ON p.id = j.property_id AND p.organization_id = j.organization_id
      WHERE j.status = 'error' AND j.enabled AND j.cancelled_at IS NULL
        AND j.result_message LIKE '%acceptă maximum 30%'
        AND p.status = 'active' AND p.publish_status = 'published' AND p.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM public.portal_operation_logs l WHERE l.organization_id = j.organization_id
          AND l.property_id = j.property_id AND l.portal = 'lacheie' AND NOT l.success
          AND l.error_code = 'VALIDATION_ERROR' AND l.error_message LIKE '%acceptă maximum 30%')
        AND NOT EXISTS (SELECT 1 FROM public.portal_publish_jobs busy WHERE busy.organization_id = j.organization_id
          AND busy.property_id = j.property_id AND busy.portal_key = 'lacheie' AND busy.status IN ('queued','running'))
        AND NOT EXISTS (SELECT 1 FROM public.portal_publications pp WHERE pp.organization_id = j.organization_id
          AND pp.property_id = j.property_id AND pp.portal_key = 'lacheie' AND NOT pp.enabled)
    ON CONFLICT DO NOTHING RETURNING id
  ) SELECT count(*)::integer INTO n FROM inserted;
  IF NOT _defer AND n + released > 0 THEN PERFORM public.portal_publish_arm(); END IF;
  RETURN n + released;
END; $$;
REVOKE ALL ON FUNCTION public.requeue_lacheie_image_limit_jobs(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.requeue_lacheie_image_limit_jobs(boolean) TO service_role;

-- 3. Lucrătorul de publicare cheamă reluarea La Cheie cel mult o dată la 5 minute: funcția de mai jos spune dacă a venit
--    rândul și își notează ora. Când nu a venit rândul nu scrie nimic.
CREATE OR REPLACE FUNCTION public.lacheie_image_limit_recovery_due(_every_seconds integer DEFAULT 300)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE claimed boolean := false;
BEGIN
  INSERT INTO public.platform_settings(key, value, updated_at)
    VALUES ('lacheie_image_limit_recovery', '{}'::jsonb, now())
  ON CONFLICT (key) DO UPDATE SET updated_at = now()
    WHERE public.platform_settings.updated_at <= now() - make_interval(secs => greatest(_every_seconds, 1))
  RETURNING true INTO claimed;
  RETURN coalesce(claimed, false);
END; $$;
REVOKE ALL ON FUNCTION public.lacheie_image_limit_recovery_due(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lacheie_image_limit_recovery_due(integer) TO service_role;