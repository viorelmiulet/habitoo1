-- CL1: lotul de alocare în ansamblu nu se mai închide la prima eroare. O eroare lasă lotul deschis și îl reia de la
-- proprietatea în curs; se închide doar după mai multe încercări la rând fără progres, cu proprietatea și motivul.
-- Două loturi de alocare ale aceluiași ansamblu rulează pe rând. Fără coloane noi: loturile în lucru și aplicația
-- publicată (care apelează development_clone_job_finish cu eroarea) rămân compatibile.

CREATE OR REPLACE FUNCTION public.development_clone_max_attempts()
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT 5 $$;

-- Motivul afișat utilizatorului pentru erorile obișnuite ale bazei de date; restul rămân neschimbate.
CREATE OR REPLACE FUNCTION public.development_clone_error_text(_error text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN _error ILIKE '%statement timeout%' THEN 'baza de date nu a răspuns la timp'
    WHEN _error ILIKE '%lock timeout%' OR _error ILIKE '%deadlock%' OR _error ILIKE '%could not obtain lock%' THEN 'anunțul era blocat de altă operație'
    WHEN _error ILIKE '%connection%' OR _error ILIKE '%fetch failed%' OR _error ILIKE '%network%' OR _error ILIKE '%socket%' THEN 'conexiunea cu baza de date s-a întrerupt'
    ELSE _error END
$$;

-- Un lot de alocare așteaptă cât timp un lot de alocare mai vechi al aceluiași ansamblu este încă deschis.
CREATE OR REPLACE FUNCTION public.claim_development_clone_job(_lease_seconds integer DEFAULT 120)
RETURNS SETOF public.development_clone_jobs LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.development_clone_jobs j
     SET status='running', started_at=coalesce(j.started_at, now()), attempts=j.attempts+1,
         locked_until=now()+make_interval(secs => greatest(_lease_seconds,1))
   WHERE j.id = (SELECT c.id FROM public.development_clone_jobs c
                  WHERE c.status IN ('queued','running') AND (c.locked_until IS NULL OR c.locked_until < now())
                    AND NOT (c.operation = 'clone' AND EXISTS (
                      SELECT 1 FROM public.development_clone_jobs o
                       WHERE o.development_id = c.development_id AND o.operation = 'clone'
                         AND o.status IN ('queued','running') AND o.id <> c.id
                         AND (o.created_at, o.id) < (c.created_at, c.id)))
                  ORDER BY c.created_at, c.id LIMIT 1 FOR UPDATE OF c SKIP LOCKED)
  RETURNING j.*;
$$;

-- Închiderea propriu-zisă (fosta development_clone_job_finish): stare finală și notificare.
CREATE OR REPLACE FUNCTION public.development_clone_job_close(_job_id uuid, _error text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE j record; dname text; n int; m int; k int; p int; body text;
BEGIN
  UPDATE public.development_clone_jobs SET status = CASE WHEN _error IS NULL THEN 'done' ELSE 'error' END,
    last_error=_error, finished_at=now(), locked_until=NULL
   WHERE id=_job_id AND status IN ('queued','running') RETURNING * INTO j;
  IF j.id IS NULL THEN RETURN; END IF;
  SELECT name INTO dname FROM public.developments WHERE id=j.development_id;
  n := jsonb_array_length(coalesce(j.result->'copies','[]'::jsonb));
  m := jsonb_array_length(coalesce(j.result->'skipped','[]'::jsonb));
  k := jsonb_array_length(coalesce(j.result->'portalSkipped','[]'::jsonb));
  p := coalesce((j.result->>'photoErrors')::int, 0);
  IF _error IS NULL THEN
    body := format('Alocarea la ansamblul %s s-a terminat: %s copii create, %s sărite.', coalesce(dname,''), n, m);
    IF k > 0 THEN body := body || format(' %s portaluri nebifate.', k); END IF;
    IF p > 0 THEN body := body || format(' Erori la %s poze.', p); END IF;
  ELSE
    body := format('Alocarea la ansamblul %s a eșuat: %s. Până la oprire: %s copii create, %s sărite.', coalesce(dname,''), _error, n, m);
  END IF;
  INSERT INTO public.notifications(organization_id, user_id, type, title, body, link)
    VALUES (j.organization_id, j.requested_by, 'development_clone',
      CASE WHEN _error IS NULL THEN 'Alocare la ansamblu finalizată' ELSE 'Alocare la ansamblu eșuată' END,
      body, '/app/developments/' || j.development_id || '?tab=units');
END $$;

-- O încercare eșuată: lotul rămâne deschis și se reia după o pauză care crește; după
-- development_clone_max_attempts() încercări la rând fără progres se închide cu proprietatea și motivul.
-- _error NULL = lucrătorul s-a oprit fără să raporteze (se folosește ultimul motiv înregistrat).
CREATE OR REPLACE FUNCTION public.development_clone_job_fail(_job_id uuid, _error text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE j record; pid uuid; ref text; reason text;
BEGIN
  SELECT * INTO j FROM public.development_clone_jobs WHERE id=_job_id FOR UPDATE;
  IF j.id IS NULL OR j.status NOT IN ('queued','running') THEN RETURN 'closed'; END IF;
  reason := coalesce(nullif(btrim(_error),''), j.last_error, 'procesarea s-a oprit înainte să termine');
  IF j.attempts < public.development_clone_max_attempts() THEN
    UPDATE public.development_clone_jobs SET last_error = reason,
      locked_until = now() + make_interval(secs => least(30 * power(2, greatest(j.attempts,1) - 1), 300)::int)
     WHERE id=_job_id;
    RETURN 'retry';
  END IF;
  pid := j.property_ids[least(j.processed + 1, j.total)];
  SELECT reference INTO ref FROM public.properties WHERE id=pid;
  PERFORM public.development_clone_job_close(_job_id, format(
    's-a oprit la proprietatea %s (poziția %s din %s), după %s încercări la rând fără progres: %s',
    coalesce(ref, pid::text, 'necunoscută'), least(j.processed + 1, j.total), j.total, j.attempts,
    public.development_clone_error_text(reason)));
  RETURN 'error';
END $$;

-- Compatibil cu aplicația publicată: aceeași semnătură; o eroare trece prin regula de reluare.
CREATE OR REPLACE FUNCTION public.development_clone_job_finish(_job_id uuid, _error text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _error IS NULL THEN
    PERFORM public.development_clone_job_close(_job_id, NULL);
  ELSE
    -- Textul vechi al lucrătorului pentru „oprit fără progres" nu este un motiv; se păstrează cel înregistrat.
    PERFORM public.development_clone_job_fail(_job_id,
      CASE WHEN _error = 'procesarea s-a oprit de mai multe ori fără progres' THEN NULL ELSE _error END);
  END IF;
END $$;

-- Pasul: neschimbat ca rezultat; prelungește rezervarea cât lucrează și închide lotul reluat de prea multe ori.
CREATE OR REPLACE FUNCTION public.development_clone_job_step(_job_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE j record; pid uuid; ref text; r jsonb;
BEGIN
  SELECT * INTO j FROM public.development_clone_jobs WHERE id=_job_id FOR UPDATE;
  IF j.id IS NULL OR j.status <> 'running' THEN RETURN NULL; END IF;
  IF j.attempts > public.development_clone_max_attempts() THEN
    PERFORM public.development_clone_job_fail(_job_id, NULL);
    RETURN NULL;
  END IF;
  UPDATE public.development_clone_jobs SET locked_until = greatest(coalesce(locked_until, now()), now() + interval '120 seconds') WHERE id=_job_id;
  IF j.current_item IS NOT NULL THEN RETURN j.current_item; END IF;
  IF j.processed >= j.total THEN RETURN NULL; END IF;
  pid := j.property_ids[j.processed + 1];
  PERFORM set_config('request.jwt.claims', json_build_object('sub', j.requested_by, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', j.requested_by::text, true);
  SELECT reference INTO ref FROM public.properties WHERE id=pid;
  IF NOT EXISTS (SELECT 1 FROM public.properties p WHERE p.id=pid AND p.organization_id=j.organization_id AND p.deleted_at IS NULL
      AND (public.is_superadmin() OR (p.organization_id=public.current_org() AND (public.is_org_admin() OR p.assigned_to=auth.uid()))
           OR (p.organization_id=public.current_org() AND EXISTS (SELECT 1 FROM public.private_listing_imports i WHERE i.property_id=p.id AND i.imported_by=auth.uid())))) THEN
    r := jsonb_build_object('copies','[]'::jsonb,'files','[]'::jsonb,'skipped',jsonb_build_array(jsonb_build_object('original_id',pid,'original_reference',ref,'reason','anunț inaccesibil')));
  ELSE
    r := public.clone_properties_to_development(j.development_id, ARRAY[pid]);
  END IF;
  r := r || jsonb_build_object('index', j.processed);
  UPDATE public.development_clone_jobs SET current_item=r WHERE id=_job_id;
  RETURN r;
END $$;

-- Progresul șterge motivul unei încercări eșuate anterioare.
CREATE OR REPLACE FUNCTION public.development_clone_job_advance(_job_id uuid, _index integer, _portal_skipped jsonb, _photo_errors integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c jsonb;
BEGIN
  SELECT current_item INTO c FROM public.development_clone_jobs WHERE id=_job_id FOR UPDATE;
  IF c IS NULL OR (c->>'index')::int <> _index THEN RETURN; END IF;
  UPDATE public.development_clone_jobs SET
    result = jsonb_build_object(
      'copies', coalesce(result->'copies','[]'::jsonb) || coalesce(c->'copies','[]'::jsonb),
      'skipped', coalesce(result->'skipped','[]'::jsonb) || coalesce(c->'skipped','[]'::jsonb),
      'portalSkipped', coalesce(result->'portalSkipped','[]'::jsonb) || coalesce(_portal_skipped,'[]'::jsonb),
      'photoErrors', coalesce((result->>'photoErrors')::int,0) + coalesce(_photo_errors,0)),
    processed = _index + 1, current_item = NULL, attempts = 0, last_error = NULL
  WHERE id=_job_id;
END $$;

REVOKE ALL ON FUNCTION public.development_clone_max_attempts(), public.development_clone_error_text(text),
  public.development_clone_job_close(uuid, text), public.development_clone_job_fail(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.development_clone_max_attempts(), public.development_clone_error_text(text),
  public.development_clone_job_close(uuid, text), public.development_clone_job_fail(uuid, text) TO service_role;