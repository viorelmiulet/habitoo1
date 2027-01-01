CREATE TABLE public.google_business_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id uuid NOT NULL UNIQUE REFERENCES public.properties(id) ON DELETE CASCADE,
  account_id text NOT NULL,
  location_id text NOT NULL,
  google_post_name text,
  status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'processing', 'live', 'rejected')),
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 1500),
  cta text NOT NULL CHECK (cta IN ('learn_more', 'call')),
  image_id uuid,
  search_url text,
  posted_by uuid,
  published_at timestamptz,
  checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT google_business_posts_sent_has_name CHECK (status = 'sending' OR google_post_name IS NOT NULL)
);

CREATE INDEX google_business_posts_org_idx ON public.google_business_posts (organization_id);

COMMENT ON TABLE public.google_business_posts IS 'GB2: postarea Google Business a unei proprietăți (una pe proprietate). Citire pe agenție; scriere numai de pe server (service_role).';

REVOKE ALL ON public.google_business_posts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.google_business_posts TO authenticated;
GRANT ALL ON public.google_business_posts TO service_role;
ALTER TABLE public.google_business_posts ENABLE ROW LEVEL SECURITY;

CREATE POLICY google_business_posts_read ON public.google_business_posts
  FOR SELECT TO authenticated
  USING (organization_id = public.current_org());