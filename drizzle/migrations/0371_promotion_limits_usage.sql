-- Limite de promovări pe portal: contorul „folosite” pe aceeași alocare (0068).
-- `amount` NULL = nelimitat în limita agenției; `used` crește doar la succes confirmat de portal.
ALTER TABLE public.promotion_allocations
  ADD COLUMN used integer NOT NULL DEFAULT 0;

ALTER TABLE public.promotion_allocations
  ADD CONSTRAINT promotion_allocations_used_nonneg CHECK (used >= 0);

COMMENT ON COLUMN public.promotion_allocations.used IS
  'Promovări folosite de agent pe portal/tip; modificat doar de promotion_usage_add după confirmarea portalului.';

-- Contorul nu se scrie din aplicație: doar serverul, prin funcția de mai jos.
CREATE OR REPLACE FUNCTION public.promotion_allocations_guard_used()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.promotion_usage', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.used := 0;
  ELSE
    NEW.used := OLD.used;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER promotion_allocations_guard_used
  BEFORE INSERT OR UPDATE ON public.promotion_allocations
  FOR EACH ROW EXECUTE FUNCTION public.promotion_allocations_guard_used();

-- Adaugă (sau scade, la oprire) atomic promovările folosite; nu coboară sub zero.
CREATE OR REPLACE FUNCTION public.promotion_usage_add(
  _organization_id uuid,
  _portal_key text,
  _service_key text,
  _user_id uuid,
  _delta integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result integer;
BEGIN
  PERFORM set_config('app.promotion_usage', 'on', true);
  INSERT INTO public.promotion_allocations (organization_id, portal_key, service_key, user_id, amount, used)
  VALUES (_organization_id, _portal_key, _service_key, _user_id, NULL, GREATEST(_delta, 0))
  ON CONFLICT (organization_id, portal_key, service_key, user_id)
  DO UPDATE SET used = GREATEST(public.promotion_allocations.used + _delta, 0)
  RETURNING used INTO result;
  PERFORM set_config('app.promotion_usage', 'off', true);
  RETURN result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.promotion_usage_add(uuid, text, text, uuid, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.promotion_usage_add(uuid, text, text, uuid, integer) TO service_role;