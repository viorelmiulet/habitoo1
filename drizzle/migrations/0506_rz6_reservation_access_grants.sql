-- RZ6: drepturile tabelelor RZ5, ca la organization_bank_accounts. Scrierea trece numai prin reservation_access_set (SECURITY DEFINER).
REVOKE ALL ON TABLE public.reservation_access_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.reservation_access_agents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.reservation_access_settings TO authenticated;
GRANT SELECT ON TABLE public.reservation_access_agents TO authenticated;