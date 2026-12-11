-- HS2a: comisionul implicit al agenției, pe tranzacție. Text liber, ca properties.commission; gol = fără implicit.
-- Modificarea rămâne sub politica existentă org_update (doar administratorul agenției). Niciun anunț nu e atins.
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS default_commission_sale text,
  ADD COLUMN IF NOT EXISTS default_commission_rent text;

ALTER TABLE public.organizations
  ADD CONSTRAINT organizations_default_commission_sale_len CHECK (default_commission_sale IS NULL OR char_length(default_commission_sale) <= 120),
  ADD CONSTRAINT organizations_default_commission_rent_len CHECK (default_commission_rent IS NULL OR char_length(default_commission_rent) <= 120);

COMMENT ON COLUMN public.organizations.default_commission_sale IS 'Comision implicit la vânzare pentru anunțurile fără comision propriu (text liber, ca properties.commission).';
COMMENT ON COLUMN public.organizations.default_commission_rent IS 'Comision implicit la închiriere pentru anunțurile fără comision propriu (text liber, ca properties.commission).';