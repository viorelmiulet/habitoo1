-- RZ1: contul bancar al agenției (IBAN și bancă), separat de `organizations`, ca nicio citire
-- a agenției (pagini publice, feeduri, Partner API, portaluri, AI) să nu îl poată include.

CREATE FUNCTION public.iban_ro_valid(_iban text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE s text; c text; r integer := 0; i integer;
BEGIN
  IF _iban IS NULL OR _iban !~ '^RO[0-9]{2}[A-Z]{4}[A-Z0-9]{16}$' THEN RETURN false; END IF;
  s := substr(_iban, 5) || substr(_iban, 1, 4);
  FOR i IN 1..length(s) LOOP
    c := substr(s, i, 1);
    IF c ~ '^[0-9]$' THEN r := (r * 10 + c::integer) % 97;
    ELSE r := (r * 100 + ascii(c) - 55) % 97;
    END IF;
  END LOOP;
  RETURN r = 1;
END $$;
REVOKE ALL ON FUNCTION public.iban_ro_valid(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.iban_ro_valid(text) TO authenticated, service_role;

CREATE TABLE public.organization_bank_accounts (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  iban text CONSTRAINT organization_bank_accounts_iban_valid CHECK (iban IS NULL OR public.iban_ro_valid(iban)),
  bank_name text CONSTRAINT organization_bank_accounts_bank_name_length CHECK (bank_name IS NULL OR char_length(bank_name) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
COMMENT ON TABLE public.organization_bank_accounts IS 'RZ1: IBAN-ul și banca agenției pentru contractul de rezervare. Citit doar de utilizatorii agenției; scris doar prin set_organization_bank_account.';
ALTER TABLE public.organization_bank_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.organization_bank_accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.organization_bank_accounts TO authenticated;
GRANT ALL ON TABLE public.organization_bank_accounts TO service_role;
CREATE POLICY organization_bank_accounts_read ON public.organization_bank_accounts
  FOR SELECT TO authenticated USING (organization_id = public.current_org());

CREATE FUNCTION public.set_organization_bank_account(_iban text, _bank_name text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _org uuid := public.current_org();
  _uid uuid := auth.uid();
  _new text;
  _bank text;
  _old text;
  _action text;
BEGIN
  IF _uid IS NULL OR _org IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles ur
     WHERE ur.user_id = _uid AND ur.role = 'agency_admin'::public.app_role AND ur.organization_id = _org
  ) THEN
    RAISE EXCEPTION 'Doar administratorul agenției poate modifica contul bancar.' USING ERRCODE = '42501';
  END IF;

  _new := nullif(upper(regexp_replace(coalesce(_iban, ''), '[[:space:]]', '', 'g')), '');
  IF _new IS NOT NULL AND NOT public.iban_ro_valid(_new) THEN
    RAISE EXCEPTION 'IBAN-ul nu este valid. Verifică cifrele.' USING ERRCODE = '22023';
  END IF;
  _bank := nullif(btrim(regexp_replace(coalesce(_bank_name, ''), '[[:space:]]+', ' ', 'g')), '');
  IF char_length(_bank) > 120 THEN
    RAISE EXCEPTION 'Numele băncii poate avea cel mult 120 de caractere.' USING ERRCODE = '22023';
  END IF;

  SELECT b.iban INTO _old FROM public.organization_bank_accounts b WHERE b.organization_id = _org FOR UPDATE;

  INSERT INTO public.organization_bank_accounts AS b (organization_id, iban, bank_name, updated_by)
  VALUES (_org, _new, _bank, _uid)
  ON CONFLICT (organization_id) DO UPDATE
    SET iban = EXCLUDED.iban, bank_name = EXCLUDED.bank_name, updated_at = now(), updated_by = _uid;

  IF _new IS DISTINCT FROM _old THEN
    _action := CASE WHEN _new IS NULL THEN 'organization.bank_iban_removed'
                    WHEN _old IS NULL THEN 'organization.bank_iban_added'
                    ELSE 'organization.bank_iban_changed' END;
    -- Jurnalul păstrează doar acțiunea și ultimele 4 caractere, niciodată IBAN-ul întreg.
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
    VALUES (_org, _uid, _action, 'organization', _org,
            CASE WHEN _new IS NULL THEN NULL ELSE jsonb_build_object('iban_last4', right(_new, 4)) END);
  END IF;

  RETURN jsonb_build_object('iban', _new, 'bank_name', _bank);
END $$;
REVOKE ALL ON FUNCTION public.set_organization_bank_account(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_organization_bank_account(text, text) TO authenticated, service_role;