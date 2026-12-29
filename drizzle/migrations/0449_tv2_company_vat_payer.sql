-- TV2: starea de plătitor de TVA a agenției, luată numai de la ANAF.
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS company_vat_payer boolean;
COMMENT ON COLUMN public.organizations.company_vat_payer IS 'TV2: firma este plătitoare de TVA conform ANAF (true/false); null = necunoscut. Scrisă numai de server, la fiecare răspuns ANAF.';

CREATE OR REPLACE FUNCTION public.guard_org_vat_payer()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $fn$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.company_vat_payer := NULL;
    ELSIF NEW.company_vat_payer IS DISTINCT FROM OLD.company_vat_payer THEN
      RAISE EXCEPTION 'Starea de plătitor de TVA vine de la ANAF și nu poate fi modificată.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS t_org_vat_payer ON public.organizations;
CREATE TRIGGER t_org_vat_payer BEFORE INSERT OR UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.guard_org_vat_payer();

-- Completarea pentru agențiile existente, din ultimul răspuns ANAF păstrat; fără anunțuri și fără a atinge updated_at.
DO $do$
DECLARE
  _touch boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.organizations'::regclass AND tgname = 't_org' AND NOT tgisinternal
  ) INTO _touch;
  IF _touch THEN ALTER TABLE public.organizations DISABLE TRIGGER t_org; END IF;

  UPDATE public.organizations o
     SET company_vat_payer = (c.result->>'vatPayer')::boolean
    FROM public.company_lookup_cache c
   WHERE c.found
     AND jsonb_typeof(c.result->'vatPayer') = 'boolean'
     AND c.cui = regexp_replace(regexp_replace(upper(coalesce(o.cui, '')), '[\s.\-]', '', 'g'), '^RO', '')
     AND o.company_vat_payer IS NULL;

  IF _touch THEN ALTER TABLE public.organizations ENABLE TRIGGER t_org; END IF;
END;
$do$;