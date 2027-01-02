-- DU2: rolul `superadmin` pentru contul proprietarului platformei (cerere explicită, 2 ian 2027), pasul de după DU1.
-- Se oprește dacă nu există exact un cont potrivit; rulată din nou nu adaugă nimic. Nu atinge alt cont, politici sau funcții.
-- Retragere: DELETE FROM public.user_roles WHERE user_id = '1688bacd-98bd-4669-83a2-8511c7468eb2' AND role = 'superadmin' AND organization_id IS NULL;
DO $$
DECLARE
  n int;
  uid uuid;
  rid uuid;
BEGIN
  SELECT count(*), (array_agg(p.id))[1] INTO n, uid
    FROM public.profiles p
    JOIN public.organizations o ON o.id = p.organization_id AND o.name = 'MVA IMOBILIARE'
    JOIN public.user_roles r ON r.user_id = p.id AND r.role = 'agency_admin' AND r.organization_id = p.organization_id
   WHERE lower(p.email) = 'contact@mvaimobiliare.ro';
  IF n <> 1 THEN
    RAISE EXCEPTION 'DU2: s-au găsit % conturi potrivite, era nevoie de exact unul. Nimic nu a fost schimbat.', n;
  END IF;

  INSERT INTO public.user_roles (user_id, organization_id, role)
  VALUES (uid, NULL, 'superadmin')
  ON CONFLICT (user_id, role) DO NOTHING
  RETURNING id INTO rid;

  IF rid IS NOT NULL THEN
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values)
    VALUES (NULL, NULL, 'user.role_granted', 'user_roles', rid, NULL,
            jsonb_build_object('user_id', uid, 'role', 'superadmin', 'organization_id', NULL,
                               'source', 'DU2', 'requested_by', 'platform_owner'));
  END IF;
END $$;