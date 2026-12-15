CREATE FUNCTION public.agency_announcement_list()
RETURNS TABLE(id uuid, category text, subject text, audience text, status text, in_app boolean, scheduled_at timestamptz,
              started_at timestamptz, finished_at timestamptz, created_at timestamptz,
              total integer, pending integer, sent integer, failed integer, skipped integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Acces permis exclusiv Superadminului.' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT a.id, a.category, a.subject, a.audience, a.status, a.in_app, a.scheduled_at, a.started_at, a.finished_at, a.created_at,
         count(r.id)::integer,
         (count(r.id) FILTER (WHERE r.status IN ('pending','sending')))::integer,
         (count(r.id) FILTER (WHERE r.status = 'sent'))::integer,
         (count(r.id) FILTER (WHERE r.status = 'failed'))::integer,
         (count(r.id) FILTER (WHERE r.status = 'skipped'))::integer
    FROM public.agency_announcements a
    LEFT JOIN public.agency_announcement_recipients r ON r.announcement_id = a.id
   GROUP BY a.id
   ORDER BY a.created_at DESC, a.id
   LIMIT 200;
END $$;
REVOKE EXECUTE ON FUNCTION public.agency_announcement_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agency_announcement_list() TO authenticated, service_role;