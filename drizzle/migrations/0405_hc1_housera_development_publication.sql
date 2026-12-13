ALTER TABLE public.development_portal_publications
  ADD COLUMN IF NOT EXISTS public_url text,
  ADD COLUMN IF NOT EXISTS portal_env text,
  ADD COLUMN IF NOT EXISTS etag text,
  ADD COLUMN IF NOT EXISTS photos_hash text;
COMMENT ON COLUMN public.development_portal_publications.public_url IS 'Public URL returned by the portal for the development (never constructed).';
COMMENT ON COLUMN public.development_portal_publications.portal_env IS 'Portal environment the publication belongs to (Housera: staging/production).';
COMMENT ON COLUMN public.development_portal_publications.etag IS 'Portal version of the development listing (Housera If-Match).';
COMMENT ON COLUMN public.development_portal_publications.photos_hash IS 'Hash of the last photo list sent to the portal.';