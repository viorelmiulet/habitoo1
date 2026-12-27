-- EX1: anunțurile expirate pe Storia se debifează imediat, indiferent de prelungirea automată.
-- Regula de debifare este una singură (storia_expired_deselect), folosită de webhook/meta și de corecția unică de mai jos.
-- Nimic nu se trimite la Storia: se schimbă doar bifa, starea locală, jurnalul și notificarea.
CREATE OR REPLACE FUNCTION public.storia_expired_deselect(p_org uuid,p_property uuid,p_notify boolean DEFAULT true)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.properties; l public.portal_listings; refs text[]; ref text; states jsonb; changed integer; recipient uuid; reason text:='Expirat pe Storia';
BEGIN
 SELECT * INTO p FROM public.properties WHERE id=p_property AND organization_id=p_org FOR UPDATE;
 -- Unitățile din ansambluri au propriul flux Storia (cont de dezvoltator) și nu se debifează de aici.
 IF NOT FOUND OR p.deleted_at IS NOT NULL OR p.development_id IS NOT NULL THEN RETURN false; END IF;
 SELECT * INTO l FROM public.portal_listings WHERE property_id=p_property AND organization_id=p_org AND portal='storia' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT array_agg(lower(split_part(part,':',2))) INTO refs FROM unnest(string_to_array(coalesce(l.external_id,''),'|')) part WHERE split_part(part,':',1) IN ('SALE','RENT') AND split_part(part,':',2)<>'';
 IF coalesce(array_length(refs,1),0)=0 THEN RETURN false; END IF;
 states:=coalesce(l.storia_advert_states,'{}'::jsonb);
 FOREACH ref IN ARRAY refs LOOP
  IF states->ref->>'code' IS DISTINCT FROM 'outdated' THEN RETURN false; END IF;
 END LOOP;
 UPDATE public.portal_publications SET enabled=false,status='disabled',last_error=NULL,last_synced_at=now(),updated_at=now() WHERE organization_id=p_org AND property_id=p_property AND portal_key='storia' AND enabled=true;
 GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed=0 THEN RETURN false; END IF;
 UPDATE public.portal_listings SET status='withdrawn',withdraw_reason=reason,last_error=NULL,last_sync_at=now(),updated_at=now() WHERE id=l.id;
 INSERT INTO public.portal_operation_logs(organization_id,portal,property_id,operation,success,external_id,portal_response) VALUES(p_org,'storia',p_property,'expire',true,l.external_id,jsonb_build_object('reason',reason,'states',states));
 INSERT INTO public.audit_logs(organization_id,action,entity,entity_id,old_values,new_values) VALUES(p_org,'storia.expired_deselected','properties',p_property,jsonb_build_object('enabled',true),jsonb_build_object('portal','storia','enabled',false,'withdraw_reason',reason));
 recipient:=coalesce(p.assigned_to,p.created_by);
 IF p_notify AND recipient IS NOT NULL AND EXISTS(SELECT 1 FROM public.profiles WHERE id=recipient AND organization_id=p_org) THEN
 INSERT INTO public.notifications(organization_id,user_id,type,title,body,link) VALUES(p_org,recipient,'portal_info','Anunțul '||coalesce(p.title,'')||' a expirat pe Storia/OLX și a fost debifat.',reason,'/app/properties/'||p_property||'?tab=publishing');
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.storia_expired_deselect(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storia_expired_deselect(uuid,uuid,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.storia_record_expiry(p_org uuid,p_property uuid,p_uuid text DEFAULT NULL,p_code text DEFAULT NULL,p_valid_to timestamptz DEFAULT NULL,p_event_at timestamptz DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.properties; l public.portal_listings; refs text[]; states jsonb; a jsonb; was_outdated boolean;
BEGIN
 IF coalesce(auth.role(),'') <> 'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.properties WHERE id=p_property AND organization_id=p_org FOR UPDATE;
 IF NOT FOUND OR p.deleted_at IS NOT NULL THEN RETURN p_code='outdated'; END IF;
 SELECT * INTO l FROM public.portal_listings WHERE property_id=p_property AND organization_id=p_org AND portal='storia' FOR UPDATE;
 IF NOT FOUND THEN RETURN p_code='outdated'; END IF;
 SELECT array_agg(lower(split_part(part,':',2))) INTO refs FROM unnest(string_to_array(coalesce(l.external_id,''),'|')) part WHERE split_part(part,':',1) IN ('SALE','RENT') AND split_part(part,':',2)<>'';
 IF p_uuid IS NULL OR NOT (lower(p_uuid)=ANY(coalesce(refs,ARRAY[]::text[]))) THEN RETURN p_code='outdated'; END IF;
 p_uuid:=lower(p_uuid);
 states:=coalesce(l.storia_advert_states,'{}'::jsonb);
 a:=coalesce(states->p_uuid,'{}'::jsonb);
 IF p_event_at IS NOT NULL AND ((a->>'event_at' IS NOT NULL AND p_event_at<(a->>'event_at')::timestamptz) OR (l.published_at IS NOT NULL AND p_event_at<l.published_at)) THEN RETURN p_code='outdated'; END IF;
 was_outdated:=coalesce(a->>'code','')='outdated';
 IF p_code IS NOT NULL THEN a:=a||jsonb_build_object('code',p_code); END IF;
 IF p_valid_to IS NOT NULL THEN a:=a||jsonb_build_object('valid_to',p_valid_to); END IF;
 IF p_event_at IS NOT NULL THEN a:=a||jsonb_build_object('event_at',p_event_at); END IF;
 states:=jsonb_set(states,ARRAY[p_uuid],a,true);
 UPDATE public.portal_listings SET storia_advert_states=states,valid_to=coalesce((SELECT max((value->>'valid_to')::timestamptz) FROM jsonb_each(states) WHERE key=ANY(refs)),l.valid_to),updated_at=now() WHERE id=l.id;
 IF p_code IS DISTINCT FROM 'outdated' THEN RETURN false; END IF;
 -- Aceeași stare „outdated” recitită (meta) nu debifează din nou un anunț rebifat manual care își așteaptă republicarea.
 IF was_outdated THEN RETURN true; END IF;
 PERFORM public.storia_expired_deselect(p_org,p_property,true);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.storia_record_expiry(uuid,uuid,text,text,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storia_record_expiry(uuid,uuid,text,text,timestamptz,timestamptz) TO service_role;

-- Corecție unică: anunțurile încă bifate, cu toate anunțurile Storia „outdated”, trec prin aceeași regulă.
-- O singură notificare pe agent, cu numărul lor. A doua rulare nu mai găsește nimic bifat.
DO $ex1$
DECLARE r record; orgs uuid[]:=ARRAY[]::uuid[]; users uuid[]:=ARRAY[]::uuid[]; done integer:=0;
BEGIN
 FOR r IN
  SELECT l.organization_id,l.property_id,coalesce(p.assigned_to,p.created_by) AS recipient
  FROM public.portal_listings l
  JOIN public.properties p ON p.id=l.property_id AND p.organization_id=l.organization_id
  WHERE l.portal='storia' AND p.deleted_at IS NULL AND p.development_id IS NULL
   AND EXISTS(SELECT 1 FROM public.portal_publications pp WHERE pp.organization_id=l.organization_id AND pp.property_id=l.property_id AND pp.portal_key='storia' AND pp.enabled)
   AND EXISTS(SELECT 1 FROM unnest(string_to_array(coalesce(l.external_id,''),'|')) part WHERE split_part(part,':',1) IN ('SALE','RENT') AND split_part(part,':',2)<>'')
   AND NOT EXISTS(SELECT 1 FROM unnest(string_to_array(coalesce(l.external_id,''),'|')) part WHERE split_part(part,':',1) IN ('SALE','RENT') AND split_part(part,':',2)<>'' AND coalesce(l.storia_advert_states,'{}'::jsonb)->lower(split_part(part,':',2))->>'code' IS DISTINCT FROM 'outdated')
  ORDER BY l.organization_id,l.id
 LOOP
  IF public.storia_expired_deselect(r.organization_id,r.property_id,false) THEN
   done:=done+1;
   IF r.recipient IS NOT NULL THEN orgs:=orgs||r.organization_id; users:=users||r.recipient; END IF;
  END IF;
 END LOOP;
 INSERT INTO public.notifications(organization_id,user_id,type,title,body,link)
 SELECT t.o,t.u,'portal_info',
  CASE WHEN t.n=1 THEN 'Un anunț a expirat pe Storia/OLX și a fost debifat.'
       ELSE t.n||CASE WHEN t.n%100=0 OR t.n%100>=20 THEN ' de' ELSE '' END||' anunțuri au expirat pe Storia/OLX și au fost debifate.' END,
  'Expirat pe Storia','/app/properties'
 FROM (SELECT o,u,count(*)::int AS n FROM unnest(orgs,users) AS x(o,u) GROUP BY o,u) t
 WHERE EXISTS(SELECT 1 FROM public.profiles pr WHERE pr.id=t.u AND pr.organization_id=t.o);
 RAISE NOTICE 'EX1: % anunțuri debifate',done;
END $ex1$;
