-- LS1 — un utilizator poate modifica doar lead-urile pe care are dreptul să le vadă.
-- Partea de vizibilitate este aceeași ca în leads_sel; WITH CHECK păstrează regula de azi pentru rândul nou.
DROP POLICY IF EXISTS leads_upd ON public.leads;
CREATE POLICY leads_upd ON public.leads FOR UPDATE TO authenticated
USING (
  organization_id = public.current_org() AND deleted_at IS NULL
  AND (public.is_org_admin() OR assigned_to = auth.uid() OR (assigned_to IS NULL AND created_by = auth.uid()))
)
WITH CHECK (organization_id = public.current_org() AND deleted_at IS NULL);