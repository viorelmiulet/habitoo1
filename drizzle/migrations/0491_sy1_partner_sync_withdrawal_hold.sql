-- SY1 — a mass withdrawal (at least half of an agency's visible listings on a portal) is applied only when the same
-- result is computed again over at least ten minutes. Counts only; no listing data.
CREATE TABLE public.partner_api_sync_withdrawal_holds (
  organization_id uuid NOT NULL,
  portal text NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz NOT NULL DEFAULT now(),
  withdrawals integer NOT NULL DEFAULT 0 CHECK (withdrawals >= 0),
  PRIMARY KEY (organization_id, portal)
);
COMMENT ON TABLE public.partner_api_sync_withdrawal_holds IS 'SY1 — mass withdrawals computed by the Partner API sync and not applied yet: they wait for the same result over ten minutes.';
REVOKE ALL ON public.partner_api_sync_withdrawal_holds FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.partner_api_sync_withdrawal_holds TO service_role;
ALTER TABLE public.partner_api_sync_withdrawal_holds ENABLE ROW LEVEL SECURITY;

-- true = the mass withdrawal was seen continuously for _minutes and may be applied now (the hold is removed);
-- false = it waits. A gap longer than _gap_minutes between two sightings starts the wait again.
CREATE FUNCTION public.partner_api_sync_withdrawal_hold(_org uuid, _portal text, _withdrawals integer, _minutes integer DEFAULT 10, _gap_minutes integer DEFAULT 7)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE h public.partner_api_sync_withdrawal_holds;
BEGIN
  SELECT * INTO h FROM public.partner_api_sync_withdrawal_holds WHERE organization_id = _org AND portal = _portal FOR UPDATE;
  IF NOT FOUND OR h.seen_at < now() - make_interval(mins => GREATEST(_gap_minutes, 1)) THEN
    INSERT INTO public.partner_api_sync_withdrawal_holds (organization_id, portal, withdrawals) VALUES (_org, _portal, GREATEST(_withdrawals, 0))
    ON CONFLICT (organization_id, portal) DO UPDATE SET first_seen_at = now(), seen_at = now(), withdrawals = EXCLUDED.withdrawals;
    RETURN false;
  END IF;
  IF h.first_seen_at <= now() - make_interval(mins => GREATEST(_minutes, 1)) THEN
    DELETE FROM public.partner_api_sync_withdrawal_holds WHERE organization_id = _org AND portal = _portal;
    RETURN true;
  END IF;
  UPDATE public.partner_api_sync_withdrawal_holds SET seen_at = now(), withdrawals = GREATEST(_withdrawals, 0) WHERE organization_id = _org AND portal = _portal;
  RETURN false;
END $function$;
REVOKE ALL ON FUNCTION public.partner_api_sync_withdrawal_hold(uuid, text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_api_sync_withdrawal_hold(uuid, text, integer, integer, integer) TO service_role;