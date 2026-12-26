-- lovable-cron-fallback-reviewed: programare existentă pe minut, păstrată la cererea utilizatorului ca plasă de siguranță; pornirile obișnuite se fac la punerea în coadă, la eliberare și la închidere
-- AL3 — workerul alocărilor este pornit mereu cu așteptare lungă (development_clone_kick, 150 s).
-- Programarea pe minut nu mai apelează ruta direct (pg_net închidea conexiunea după 5 s), ci pornește
-- rularea prin development_clone_kick(), numai când există de lucru. Ruta și workerul rămân neschimbate.

-- Comenzi de ansamblu care pot fi preluate: în coadă sau în lucru, fără blocare activă.
CREATE OR REPLACE FUNCTION public.development_worker_pending()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.development_clone_jobs
                  WHERE status IN ('queued','running') AND (locked_until IS NULL OR locked_until < now()))
      OR EXISTS (SELECT 1 FROM public.development_portal_jobs
                  WHERE status IN ('queued','running') AND (locked_until IS NULL OR locked_until < now()));
END $$;

-- Celelalte lucrări făcute de aceeași rută, cu aceleași condiții ca în codul lor de preluare:
-- exporturi CSV, importuri IMMOFLUX, pozele copiilor din ansambluri, pozele importurilor din Colaborare
-- și verificarea ansamblurilor bifate pe Housera. O lucrare nouă pe rută își adaugă aici condiția.
CREATE OR REPLACE FUNCTION public.development_route_other_pending()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.property_export_jobs WHERE status = 'queued')
      OR EXISTS (SELECT 1 FROM public.immoflux_import_jobs
                  WHERE status IN ('queued','running') AND (locked_until IS NULL OR locked_until < now()))
      OR EXISTS (SELECT 1 FROM public.property_copy_image_sync_queue
                  WHERE next_attempt_at <= now() AND attempts < 8 AND (locked_until IS NULL OR locked_until < now()))
      OR EXISTS (SELECT 1 FROM public.collaboration_import_images c
                   JOIN public.properties p ON p.id = c.property_id AND p.deleted_at IS NULL
                  WHERE c.status = 'pending' AND c.next_attempt_at <= now() AND (c.locked_until IS NULL OR c.locked_until < now()))
      OR EXISTS (SELECT 1 FROM public.development_portal_publications
                  WHERE portal = 'housera' AND status <> 'withdrawn' AND updated_at < now() - interval '10 minutes')
      OR EXISTS (SELECT 1 FROM public.development_portal_selections s
                  WHERE s.portal_key = 'housera' AND s.enabled
                    AND NOT EXISTS (SELECT 1 FROM public.development_portal_publications d
                                     WHERE d.development_id = s.development_id AND d.portal = 'housera'));
END $$;

-- Rulată de programarea pe minut: pornește ruta doar când are ce face.
CREATE OR REPLACE FUNCTION public.development_clone_tick()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public.development_worker_pending() OR public.development_route_other_pending() THEN
    PERFORM public.development_clone_kick();
  END IF;
END $$;

-- Eliberarea pornește imediat rularea următoare, doar dacă a eliberat într-adevăr o alocare cu anunțuri rămase.
-- Operațiile pe unități sunt pornite deja de worker după eliberare, iar o operație de portaluri deschisă
-- pornește ea rularea următoare la eliberarea ei: în aceste cazuri nu se pornește a doua rulare în paralel.
-- O eroare la pornire nu anulează eliberarea.
CREATE OR REPLACE FUNCTION public.development_clone_job_release(_job_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record;
BEGIN
  WITH prev AS (
    SELECT id, locked_until FROM public.development_clone_jobs WHERE id = _job_id AND status = 'running' FOR UPDATE
  )
  UPDATE public.development_clone_jobs j SET locked_until = NULL FROM prev WHERE j.id = prev.id
  RETURNING prev.locked_until IS NOT NULL AS was_locked, j.operation, (j.processed < j.total OR j.current_item IS NOT NULL) AS remaining INTO r;
  IF NOT FOUND OR NOT r.was_locked OR NOT r.remaining OR r.operation <> 'clone' THEN RETURN; END IF;
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.development_portal_jobs WHERE status IN ('queued','running')) THEN
      PERFORM public.development_clone_kick();
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'development_clone_job_release: %', SQLERRM;
  END;
END $$;

-- La închiderea unei comenzi (terminată sau cu eroare), dacă alta poate începe, rularea următoare pornește imediat.
-- O eroare la pornire nu anulează închiderea.
CREATE OR REPLACE FUNCTION public.development_job_closed_kick()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  BEGIN
    IF public.development_worker_pending() THEN PERFORM public.development_clone_kick(); END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'development_job_closed_kick: %', SQLERRM;
  END;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS development_clone_jobs_closed_kick ON public.development_clone_jobs;
CREATE TRIGGER development_clone_jobs_closed_kick AFTER UPDATE OF status ON public.development_clone_jobs
  FOR EACH ROW WHEN (OLD.status IN ('queued','running') AND NEW.status NOT IN ('queued','running'))
  EXECUTE FUNCTION public.development_job_closed_kick();
DROP TRIGGER IF EXISTS development_portal_jobs_closed_kick ON public.development_portal_jobs;
CREATE TRIGGER development_portal_jobs_closed_kick AFTER UPDATE OF status ON public.development_portal_jobs
  FOR EACH ROW WHEN (OLD.status IN ('queued','running') AND NEW.status NOT IN ('queued','running'))
  EXECUTE FUNCTION public.development_job_closed_kick();

REVOKE ALL ON FUNCTION public.development_worker_pending() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.development_route_other_pending() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.development_clone_tick() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.development_job_closed_kick() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.development_clone_job_release(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.development_worker_pending() TO service_role;
GRANT EXECUTE ON FUNCTION public.development_route_other_pending() TO service_role;
GRANT EXECUTE ON FUNCTION public.development_clone_tick() TO service_role;
GRANT EXECUTE ON FUNCTION public.development_clone_job_release(uuid) TO service_role;

-- Programarea rămâne la un minut, cu același nume: pg_cron înlocuiește comanda programării cu acest nume
-- (apelul direct al rutei), fără ca vechea comandă să fie citită sau scrisă undeva.
SELECT cron.schedule('development-clone-worker', '* * * * *', 'SELECT public.development_clone_tick()');

SELECT public.development_clone_kick();
