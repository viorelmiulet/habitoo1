CREATE OR REPLACE FUNCTION public.agency_announcement_audience(_audience text, _org_ids uuid[], _category text)
RETURNS TABLE(user_id uuid, organization_id uuid, email text, unsubscribed boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT DISTINCT ON (lower(btrim(p.email)))
         p.id, o.id, lower(btrim(p.email)),
         (_category IN ('features','portals') AND s.news_unsubscribed_at IS NOT NULL)
    FROM public.organizations o
    JOIN public.profiles p ON p.organization_id = o.id
    LEFT JOIN public.agency_announcement_subscriptions s ON s.user_id = p.id
   WHERE o.is_demo IS NOT TRUE
     AND o.status <> 'cancelled'
     -- Suspendarea manuală (de superadmin) exclude agenția; suspendarea automată la expirare nu.
     AND (o.status <> 'suspended' OR o.suspended_reason IN ('trial_expired','subscription_expired'))
     AND o.archived_at IS NULL
     AND p.is_active
     AND btrim(p.email) ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     AND (_org_ids IS NULL OR o.id = ANY(_org_ids))
     AND (_audience = 'all_users' OR EXISTS (
           SELECT 1 FROM public.user_roles r
            WHERE r.user_id = p.id AND r.role = 'agency_admin' AND r.organization_id = o.id))
   ORDER BY lower(btrim(p.email)), p.created_at, p.id
$$;