ALTER TABLE public.lead_ai_insights ADD COLUMN IF NOT EXISTS draft_meta jsonb;

CREATE OR REPLACE FUNCTION public.lead_ai_claim(_limit integer DEFAULT 10)
 RETURNS SETOF lead_ai_insights
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- O încercare plus cel mult trei reluări; după aceea rândul rămâne eșuat, cu motiv.
  UPDATE public.lead_ai_insights
     SET status = 'failed', updated_at = now(), locked_until = NULL,
         skip_reason = CASE WHEN skip_reason IS NULL OR skip_reason = 'provider_retry' THEN 'provider_unavailable' ELSE skip_reason END
   WHERE status IN ('pending','processing') AND (attempts >= 4 OR created_at <= now() - interval '2 days')
     AND (locked_until IS NULL OR locked_until < now());
  RETURN QUERY
  UPDATE public.lead_ai_insights i SET status = 'processing', attempts = i.attempts + 1,
         locked_until = now() + interval '5 minutes', updated_at = now()
   WHERE i.id IN (
     SELECT id FROM public.lead_ai_insights
      -- Un rând amânat (pending cu locked_until în viitor) așteaptă până la termenul lui.
      WHERE ((status = 'pending' AND (locked_until IS NULL OR locked_until < now()))
             OR (status = 'processing' AND locked_until < now()))
        AND attempts < 4 AND created_at > now() - interval '2 days'
      ORDER BY created_at LIMIT greatest(1, least(_limit, 20))
      FOR UPDATE SKIP LOCKED)
  RETURNING i.*;
END $function$;