-- SD1: o operație Storia de ansamblu repusă în coadă nu mai blochează restul cozii.
ALTER TABLE public.storia_development_jobs
  ADD COLUMN IF NOT EXISTS not_before timestamptz,
  ADD COLUMN IF NOT EXISTS requeued_at timestamptz;
COMMENT ON COLUMN public.storia_development_jobs.not_before IS 'Operația repusă în coadă nu este preluată înainte de acest moment.';
COMMENT ON COLUMN public.storia_development_jobs.requeued_at IS 'Prima repunere în coadă de la ultima schimbare de stare a unității sau a ansamblului; după 48 de ore operația se încheie cu eroare.';
CREATE INDEX IF NOT EXISTS storia_development_jobs_queued_idx ON public.storia_development_jobs (created_at) WHERE status = 'queued';

CREATE OR REPLACE FUNCTION public.claim_storia_development_job() RETURNS SETOF public.storia_development_jobs LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 UPDATE public.storia_development_jobs SET status='error',last_error='Operațiune întreruptă; verifică notificarea Storia înainte de retrimitere.',updated_at=now() WHERE status='running' AND updated_at<now()-interval '5 minutes';
 RETURN QUERY UPDATE public.storia_development_jobs SET status='running',updated_at=now() WHERE id=(SELECT j.id FROM public.storia_development_jobs j WHERE j.status='queued' AND j.operation<>'old_withdraw' AND (j.not_before IS NULL OR j.not_before<=now()) AND NOT EXISTS(SELECT 1 FROM public.storia_development_jobs r WHERE r.development_id=j.development_id AND r.status='running') ORDER BY j.created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *;END $$;