-- MU3 — starea furnizorului Muse când Meta refuză cheia sau se termină creditul (401, 402, 403).
-- Numai adăugiri. Nu ține chei, texte ale utilizatorilor sau date de client: doar numărătoarea, codul și momentele.
CREATE TABLE public.ai_provider_health (
  provider text PRIMARY KEY CHECK (provider IN ('muse')),
  refusals integer NOT NULL DEFAULT 0 CHECK (refusals >= 0),
  paused_until timestamptz,
  last_status integer CHECK (last_status IS NULL OR last_status IN (401, 402, 403)),
  last_refused_at timestamptz,
  last_notified_on date,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.ai_provider_health IS 'MU3 — refuzurile la rând ale furnizorului de text (cheie refuzată, credit terminat) și pauza de 15 minute; setarea salvată în ai_model_settings nu se schimbă de aici.';
GRANT SELECT ON public.ai_provider_health TO authenticated;
GRANT ALL ON public.ai_provider_health TO service_role;
ALTER TABLE public.ai_provider_health ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Superadmin reads AI provider health" ON public.ai_provider_health FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'superadmin'));

-- Un refuz: crește numărătoarea; de la al treilea la rând, cererile merg direct la Gemini 15 minute.
-- Superadminii primesc cel mult o notificare pe zi (ziua României).
CREATE FUNCTION public.ai_muse_refusal(_status integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  h public.ai_provider_health;
  _today date := (now() AT TIME ZONE 'Europe/Bucharest')::date;
  _notified boolean := false;
BEGIN
  IF _status IS NULL OR _status NOT IN (401, 402, 403) THEN
    RAISE EXCEPTION 'ai_muse_refusal: status neacceptat';
  END IF;
  INSERT INTO public.ai_provider_health AS t (provider, refusals, last_status, last_refused_at, updated_at)
  VALUES ('muse', 1, _status, now(), now())
  ON CONFLICT (provider) DO UPDATE
    SET refusals = t.refusals + 1, last_status = _status, last_refused_at = now(), updated_at = now()
  RETURNING * INTO h;
  IF h.refusals >= 3 THEN
    UPDATE public.ai_provider_health t
       SET paused_until = CASE WHEN t.paused_until > now() THEN t.paused_until ELSE now() + interval '15 minutes' END
     WHERE t.provider = 'muse'
    RETURNING * INTO h;
    IF h.last_notified_on IS DISTINCT FROM _today THEN
      UPDATE public.ai_provider_health t SET last_notified_on = _today WHERE t.provider = 'muse' RETURNING * INTO h;
      INSERT INTO public.notifications (organization_id, user_id, type, title, body, link)
      SELECT NULL, r.user_id, 'ai_provider',
             CASE WHEN _status = 402 THEN 'S-a terminat creditul la Meta' ELSE 'Meta a refuzat cheia' END,
             'Cererile AI de text merg acum la Gemini, deci agențiile nu rămân fără AI. Muse se încearcă din nou la fiecare 15 minute. Setarea salvată nu s-a schimbat.',
             '/superadmin/ai-features'
        FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'superadmin') r;
      _notified := true;
    END IF;
  END IF;
  RETURN jsonb_build_object('refusals', h.refusals, 'paused_until', h.paused_until, 'last_status', h.last_status,
                            'last_refused_at', h.last_refused_at, 'notified', _notified);
END $$;

-- Un răspuns reușit de la Muse (sau un test reușit din SuperAdmin) șterge numărătoarea și pauza.
CREATE FUNCTION public.ai_muse_success() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.ai_provider_health
     SET refusals = 0, paused_until = NULL, updated_at = now()
   WHERE provider = 'muse' AND (refusals > 0 OR paused_until IS NOT NULL);
$$;

REVOKE ALL ON FUNCTION public.ai_muse_refusal(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ai_muse_success() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_muse_refusal(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.ai_muse_success() TO service_role;
