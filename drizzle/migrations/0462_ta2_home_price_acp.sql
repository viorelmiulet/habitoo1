-- TA2: comparabilele ACP ale mai multor anunțuri într-o singură cerere (numai citire, cu drepturile celui care întreabă).
CREATE OR REPLACE FUNCTION public.home_price_acp(_org uuid, _ids uuid[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH latest AS (
    SELECT DISTINCT ON (a.property_id) a.property_id, a.id
    FROM public.acp_analyses a
    WHERE a.organization_id = _org AND a.status = 'completed' AND a.property_id = ANY(_ids)
    ORDER BY a.property_id, a.created_at DESC, a.id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_array(l.property_id, c.id, c.source_property_id, c.source_name, c.source_type, c.snapshot) ORDER BY l.property_id, c.id), '[]'::jsonb)
  FROM latest l
  JOIN public.acp_comparables c ON c.analysis_id = l.id AND c.is_selected = true AND c.is_outlier = false;
$$;
REVOKE ALL ON FUNCTION public.home_price_acp(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.home_price_acp(uuid, uuid[]) TO authenticated, service_role;