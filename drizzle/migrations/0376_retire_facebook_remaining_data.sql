-- Curățenie după 0375: sursa Facebook nu mai este acceptată.
DO $$
DECLARE listings_deleted integer; image_jobs_deleted integer; comments_deleted integer; imports_unlinked integer; requests_deleted integer;
BEGIN
  SELECT count(*) INTO image_jobs_deleted FROM public.listing_image_jobs j JOIN public.listings l ON l.id=j.listing_id WHERE l.source='facebook';
  SELECT count(*) INTO comments_deleted FROM public.listing_comments c JOIN public.listings l ON l.id=c.listing_id WHERE l.source='facebook';
  SELECT count(*) INTO imports_unlinked FROM public.private_listing_imports i JOIN public.listings l ON l.id=i.listing_id WHERE l.source='facebook';
  DELETE FROM public.listings WHERE source='facebook';
  GET DIAGNOSTICS listings_deleted = ROW_COUNT;
  DELETE FROM public.social_requests;
  GET DIAGNOSTICS requests_deleted = ROW_COUNT;
  RAISE NOTICE 'Șterse: listings=%, listing_image_jobs=%, listing_comments=%, social_requests=%; legături private_listing_imports eliminate=%', listings_deleted, image_jobs_deleted, comments_deleted, requests_deleted, imports_unlinked;
END $$;
ALTER TABLE public.listings VALIDATE CONSTRAINT listings_source_check;
DROP TRIGGER IF EXISTS social_requests_normalize ON public.social_requests;
DROP FUNCTION IF EXISTS public.search_social_requests_places(jsonb);
DROP FUNCTION IF EXISTS public.purge_old_social_requests();
DROP FUNCTION IF EXISTS public.social_requests_normalize();
ALTER TABLE public.social_requests ADD CONSTRAINT social_requests_retired CHECK (false);
COMMENT ON TABLE public.social_requests IS 'DEPRECATED: Facebook requests retired, all rows deleted and writes blocked. Empty compatibility table retained for the currently deployed ACP reader; remove after publication and permission for incompatible migrations.';