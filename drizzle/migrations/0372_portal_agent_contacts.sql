CREATE TABLE public.portal_agent_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  portal text NOT NULL CHECK (char_length(portal) BETWEEN 1 AND 60),
  user_id uuid NOT NULL,
  email text CHECK (email IS NULL OR char_length(email) BETWEEN 3 AND 255),
  phone text CHECK (phone IS NULL OR char_length(phone) BETWEEN 3 AND 30),
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, portal, user_id)
);

CREATE INDEX portal_agent_contacts_portal_user_idx ON public.portal_agent_contacts (portal, user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.portal_agent_contacts TO authenticated;
GRANT ALL ON public.portal_agent_contacts TO service_role;

ALTER TABLE public.portal_agent_contacts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin agentie sau superadmin citeste contactele de portal"
  ON public.portal_agent_contacts FOR SELECT TO authenticated
  USING ((select public.is_superadmin()) OR ((select public.is_org_admin()) AND organization_id = (select public.current_org())));

CREATE POLICY "Admin agentie sau superadmin adauga contacte de portal"
  ON public.portal_agent_contacts FOR INSERT TO authenticated
  WITH CHECK ((select public.is_superadmin()) OR ((select public.is_org_admin()) AND organization_id = (select public.current_org())));

CREATE POLICY "Admin agentie sau superadmin modifica contactele de portal"
  ON public.portal_agent_contacts FOR UPDATE TO authenticated
  USING ((select public.is_superadmin()) OR ((select public.is_org_admin()) AND organization_id = (select public.current_org())))
  WITH CHECK ((select public.is_superadmin()) OR ((select public.is_org_admin()) AND organization_id = (select public.current_org())));

CREATE POLICY "Admin agentie sau superadmin sterge contactele de portal"
  ON public.portal_agent_contacts FOR DELETE TO authenticated
  USING ((select public.is_superadmin()) OR ((select public.is_org_admin()) AND organization_id = (select public.current_org())));

COMMENT ON TABLE public.portal_agent_contacts IS 'Email și telefon de contact per portal și agent; gol = valorile din profilul agentului.';