CREATE TABLE public.google_business_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'connected', 'disconnected', 'expired')),
  refresh_token_enc text,
  connected_by uuid,
  connected_at timestamptz,
  account_id text,
  location_id text,
  location_name text,
  location_address text,
  location_phone text,
  disconnected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT google_business_connections_connected_has_profile CHECK (
    status <> 'connected' OR (refresh_token_enc IS NOT NULL AND account_id IS NOT NULL AND location_id IS NOT NULL)
  )
);

COMMENT ON TABLE public.google_business_connections IS 'GB1: conexiunea Google Business Profile a agenției. Numai serverul (service_role); tokenul de reînnoire este criptat.';

REVOKE ALL ON public.google_business_connections FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.google_business_connections TO service_role;
ALTER TABLE public.google_business_connections ENABLE ROW LEVEL SECURITY;