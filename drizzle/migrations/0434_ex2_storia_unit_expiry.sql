-- EX2: unitățile de ansamblu expirate pe Storia (cont de dezvoltator) se debifează automat.
-- Numai funcții noi, chemate de prelucrarea notificărilor Storia. Nimic nu se trimite la Storia și
-- nicio unitate existentă nu este modificată de această migrare.

-- Debifează Storia pe unitatea `p_unit`, socotită expirată, numai dacă și celelalte tranzacții curente ale
-- aceleiași proprietăți sunt expirate. Același motiv și jurnal ca la EX1; cel mult o notificare pe ansamblu și zi.
CREATE OR REPLACE FUNCTION public.storia_unit_expired_deselect(p_unit uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u public.storia_development_units; p public.properties; d public.developments; changed integer; recipient uuid;
 reason text:='Expirat pe Storia'; day_start timestamptz; n integer; note_link text; note_title text; note_id uuid;
BEGIN
 SELECT * INTO u FROM public.storia_development_units WHERE id=p_unit;
 IF NOT FOUND THEN RETURN false; END IF;
 -- Un singur apel pe ansamblu la un moment dat: numărul din notificare rămâne corect la expirări simultane.
 PERFORM pg_advisory_xact_lock(hashtextextended('storia_unit_expired:'||u.development_id::text,0));
 SELECT * INTO p FROM public.properties WHERE id=u.property_id AND organization_id=u.organization_id FOR UPDATE;
 IF NOT FOUND OR p.deleted_at IS NOT NULL OR p.development_id IS DISTINCT FROM u.development_id THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM public.storia_development_units o WHERE o.property_id=u.property_id AND o.id<>u.id AND o.status NOT IN ('expired','withdrawn')) THEN RETURN false; END IF;
 UPDATE public.portal_publications SET enabled=false,status='disabled',withdrawn_at=now(),withdraw_reason=reason,last_error=NULL,last_synced_at=now(),updated_at=now()
  WHERE organization_id=u.organization_id AND property_id=u.property_id AND portal_key='storia' AND enabled=true;
 GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed=0 THEN RETURN false; END IF;
 INSERT INTO public.portal_operation_logs(organization_id,portal,property_id,operation,success,external_id,portal_response)
 VALUES(u.organization_id,'storia',u.property_id,'expire',true,u.external_uuid,jsonb_build_object('reason',reason,'development_id',u.development_id,
  'units',(SELECT jsonb_agg(jsonb_build_object('transaction',o.transaction_kind,'uuid',o.external_uuid,'status',CASE WHEN o.id=u.id THEN 'expired' ELSE o.status END) ORDER BY o.transaction_kind) FROM public.storia_development_units o WHERE o.property_id=u.property_id)));
 INSERT INTO public.audit_logs(organization_id,action,entity,entity_id,old_values,new_values)
 VALUES(u.organization_id,'storia.expired_deselected','properties',u.property_id,jsonb_build_object('enabled',true),jsonb_build_object('portal','storia','enabled',false,'withdraw_reason',reason,'development_id',u.development_id));
 SELECT * INTO d FROM public.developments WHERE id=u.development_id AND organization_id=u.organization_id;
 IF NOT FOUND THEN RETURN true; END IF;
 recipient:=coalesce(d.assigned_to,d.created_by);
 IF recipient IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=recipient AND organization_id=u.organization_id) THEN RETURN true; END IF;
 day_start:=date_trunc('day',now() AT TIME ZONE 'Europe/Bucharest') AT TIME ZONE 'Europe/Bucharest';
 SELECT count(*)::integer INTO n FROM public.portal_publications pp JOIN public.properties x ON x.id=pp.property_id
  WHERE x.development_id=u.development_id AND pp.organization_id=u.organization_id AND pp.portal_key='storia' AND NOT pp.enabled AND pp.withdraw_reason=reason AND pp.withdrawn_at>=day_start;
 note_link:='/app/developments/'||u.development_id||'?tab=publishing';
 note_title:=CASE WHEN n<=1 THEN 'O unitate din ansamblul '||coalesce(d.name,'')||' a expirat pe Storia și a fost debifată.'
  ELSE n||CASE WHEN n%100=0 OR n%100>=20 THEN ' de' ELSE '' END||' unități din ansamblul '||coalesce(d.name,'')||' au expirat pe Storia și au fost debifate.' END;
 SELECT id INTO note_id FROM public.notifications WHERE organization_id=u.organization_id AND user_id=recipient AND type='portal_info' AND link=note_link AND body=reason AND created_at>=day_start ORDER BY created_at LIMIT 1;
 IF note_id IS NULL THEN
  INSERT INTO public.notifications(organization_id,user_id,type,title,body,link) VALUES(u.organization_id,recipient,'portal_info',note_title,reason,note_link);
 ELSE
  UPDATE public.notifications SET title=note_title,read_at=NULL WHERE id=note_id;
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.storia_unit_expired_deselect(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storia_unit_expired_deselect(uuid) TO service_role;

-- Ansamblul (investiția) a expirat: doar anunță agentul, cel mult o dată pe zi. Bifa ansamblului și unitățile nu se ating.
CREATE OR REPLACE FUNCTION public.storia_investment_expired_notify(p_development uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.developments; recipient uuid; day_start timestamptz; note_link text; note_body text:='Ansamblul a expirat pe Storia. Bifa lui și unitățile au rămas neschimbate.';
BEGIN
 SELECT * INTO d FROM public.developments WHERE id=p_development;
 IF NOT FOUND OR d.deleted_at IS NOT NULL THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('storia_unit_expired:'||d.id::text,0));
 recipient:=coalesce(d.assigned_to,d.created_by);
 IF recipient IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=recipient AND organization_id=d.organization_id) THEN RETURN false; END IF;
 day_start:=date_trunc('day',now() AT TIME ZONE 'Europe/Bucharest') AT TIME ZONE 'Europe/Bucharest';
 note_link:='/app/developments/'||d.id||'?tab=publishing';
 IF EXISTS(SELECT 1 FROM public.notifications WHERE organization_id=d.organization_id AND user_id=recipient AND type='portal_info' AND link=note_link AND body=note_body AND created_at>=day_start) THEN RETURN false; END IF;
 INSERT INTO public.notifications(organization_id,user_id,type,title,body,link) VALUES(d.organization_id,recipient,'portal_info','Ansamblul '||coalesce(d.name,'')||' a expirat pe Storia.',note_body,note_link);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.storia_investment_expired_notify(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storia_investment_expired_notify(uuid) TO service_role;