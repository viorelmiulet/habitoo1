-- PI2 — activare „cu confirmarea portalului” pentru portalurile adăugate din SuperAdmin.
ALTER TABLE public.dynamic_feed_portals
  ADD COLUMN IF NOT EXISTS activation_mode text NOT NULL DEFAULT 'approval',
  ADD COLUMN IF NOT EXISTS activation_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS agency_visible boolean NOT NULL DEFAULT true;
ALTER TABLE public.dynamic_feed_portals
  ADD CONSTRAINT dynamic_feed_portals_activation_mode_check CHECK (activation_mode IN ('approval', 'portal_confirmation'));
COMMENT ON COLUMN public.dynamic_feed_portals.agency_visible IS 'false = portal în probe: lipsește din lista agențiilor, de pe site, din aplicația de telefon și de la Habi; Partner API funcționează.';

UPDATE public.dynamic_feed_portals
   SET activation_mode = 'portal_confirmation',
       agency_visible = false,
       activation_config = jsonb_build_object(
         'account_url', 'https://imox.ro/autentificare?next=/cont/agentie&mesaj=agentie',
         'rule_cost', 'Publicarea este gratuită. Promovarea o plătești direct la imox.ro.',
         'rule_limit', '60 de anunțuri active, împreună cu agenții tăi.',
         'rule_photos', 'Fără telefoane, adrese de site sau siglele altora. Pot apărea și pe paginile imox.ro de Facebook și Instagram.',
         'rule_bucharest', 'Sectorul este obligatoriu la fiecare anunț.',
         'listing_limit', 60,
         'sector_required', true)
 WHERE slug = 'imox';

DROP POLICY IF EXISTS dynamic_feed_portals_public ON public.dynamic_feed_portals;
CREATE POLICY dynamic_feed_portals_public ON public.dynamic_feed_portals FOR SELECT TO anon
  USING (active AND show_public AND agency_visible);
DROP POLICY IF EXISTS dynamic_feed_portals_members ON public.dynamic_feed_portals;
CREATE POLICY dynamic_feed_portals_members ON public.dynamic_feed_portals FOR SELECT TO authenticated
  USING ((active AND agency_visible) OR public.is_superadmin());

ALTER TABLE public.portal_activation_requests
  ADD COLUMN IF NOT EXISTS consent_text text,
  ADD COLUMN IF NOT EXISTS consent_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS consent_accepted_by uuid;
ALTER TABLE public.portal_activation_requests DROP CONSTRAINT IF EXISTS portal_activation_requests_status_check;
ALTER TABLE public.portal_activation_requests
  ADD CONSTRAINT portal_activation_requests_status_check CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text]));

-- Cererea la un portal cu confirmare: numai în așteptare, la portal vizibil, cu acord și cu CUI; respingerea cere motiv.
CREATE OR REPLACE FUNCTION public.portal_confirmation_request_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dynamic_feed_portals p WHERE p.slug = NEW.portal AND p.activation_mode = 'portal_confirmation') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN RAISE EXCEPTION 'PORTAL_CONFIRMATION_PENDING_ONLY'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dynamic_feed_portals p WHERE p.slug = NEW.portal AND p.active AND p.agency_visible) THEN
      RAISE EXCEPTION 'PORTAL_CONFIRMATION_UNAVAILABLE';
    END IF;
    IF coalesce(btrim(NEW.consent_text), '') = '' OR NEW.consent_accepted_at IS NULL OR NEW.consent_accepted_by IS NULL THEN
      RAISE EXCEPTION 'PORTAL_CONFIRMATION_CONSENT_REQUIRED';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = NEW.organization_id AND coalesce(btrim(o.cui), '') <> '') THEN
      RAISE EXCEPTION 'PORTAL_CONFIRMATION_CUI_REQUIRED';
    END IF;
  ELSIF NEW.status = 'rejected' AND OLD.status IS DISTINCT FROM 'rejected' AND coalesce(btrim(NEW.rejection_reason), '') = '' THEN
    RAISE EXCEPTION 'PORTAL_CONFIRMATION_REASON_REQUIRED';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.portal_confirmation_request_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_confirmation_request_guard() TO service_role;
DROP TRIGGER IF EXISTS portal_confirmation_request_guard ON public.portal_activation_requests;
CREATE TRIGGER portal_confirmation_request_guard BEFORE INSERT OR UPDATE ON public.portal_activation_requests
  FOR EACH ROW EXECUTE FUNCTION public.portal_confirmation_request_guard();

-- Un portal cu confirmare se activează pentru o agenție numai cu o cerere aprobată (agenția de test a Partner API este exceptată).
CREATE OR REPLACE FUNCTION public.portal_confirmation_connection_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.activated IS TRUE
     AND (TG_OP = 'INSERT' OR OLD.activated IS DISTINCT FROM TRUE)
     AND EXISTS (SELECT 1 FROM public.dynamic_feed_portals p WHERE p.slug = NEW.portal AND p.activation_mode = 'portal_confirmation')
     AND NOT EXISTS (SELECT 1 FROM public.partner_api_test_agencies t WHERE t.organization_id = NEW.organization_id)
     AND NOT EXISTS (SELECT 1 FROM public.portal_activation_requests r
                      WHERE r.organization_id = NEW.organization_id AND r.portal = NEW.portal AND r.status = 'approved') THEN
    RAISE EXCEPTION 'PORTAL_CONFIRMATION_REQUIRED';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.portal_confirmation_connection_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_confirmation_connection_guard() TO service_role;
DROP TRIGGER IF EXISTS portal_confirmation_connection_guard ON public.portal_connections;
CREATE TRIGGER portal_confirmation_connection_guard BEFORE INSERT OR UPDATE ON public.portal_connections
  FOR EACH ROW EXECUTE FUNCTION public.portal_confirmation_connection_guard();