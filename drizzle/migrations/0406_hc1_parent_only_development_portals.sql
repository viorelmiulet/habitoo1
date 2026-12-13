CREATE OR REPLACE FUNCTION public.development_parent_only_portals()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT ARRAY['housera']::text[] $function$;
REVOKE ALL ON FUNCTION public.development_parent_only_portals() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.development_parent_only_portals() TO service_role;
COMMENT ON FUNCTION public.development_parent_only_portals() IS 'Portals where the development box publishes only the development itself; mirrors DEVELOPMENT_PARENT_ONLY_PORTAL_IDS in src/lib/developments/clone.ts.';

CREATE OR REPLACE FUNCTION public.development_portal_job_step(_job_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE j record;p record;r jsonb;cs jsonb;BEGIN
 SELECT * INTO j FROM public.development_portal_jobs WHERE id=_job_id FOR UPDATE;
 IF j.id IS NULL OR j.status<>'running' OR j.processed>=j.total THEN RETURN NULL;END IF;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',j.requested_by,'role','authenticated')::text,true);PERFORM set_config('request.jwt.claim.sub',j.requested_by::text,true);
 IF NOT public.can_access_development(j.development_id,true) THEN RAISE EXCEPTION 'Nu mai ai drepturi să editezi acest ansamblu.' USING ERRCODE='42501';END IF;
 SELECT * INTO p FROM public.properties WHERE id=j.property_ids[j.processed+1];
 -- HC1: a parent-only portal (Housera) publishes just the development; it is never applied to a unit.
 SELECT coalesce(jsonb_agg(v ORDER BY ord),'[]'::jsonb) INTO cs FROM jsonb_array_elements(coalesce(j.changes,jsonb_build_array(jsonb_build_object('portal_key',j.portal_key,'enabled',j.enabled)))) WITH ORDINALITY x(v,ord) WHERE (NOT (v->>'enabled')::boolean OR p.development_withdrawn_at IS NULL) AND NOT ((v->>'portal_key')=ANY(public.development_parent_only_portals()));
 r:=jsonb_build_object('index',j.processed,'propertyId',j.property_ids[j.processed+1],'reference',p.reference,'portals',coalesce((SELECT jsonb_agg(v->>'portal_key') FROM jsonb_array_elements(cs) v),'[]'::jsonb),'changes',cs,'skip',p.id IS NULL OR p.deleted_at IS NOT NULL OR p.organization_id<>j.organization_id OR p.development_id IS DISTINCT FROM j.development_id OR jsonb_array_length(cs)=0);
 UPDATE public.development_portal_jobs SET current_item=r WHERE id=j.id;RETURN r;END $function$;