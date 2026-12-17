-- LH1 — predarea unui lead către un coleg activ din aceeași agenție, fără a slăbi RLS.
-- Vizibilitatea apelantului este aceeași ca în `leads_sel` / `leads_upd`; schimbă-le împreună.
CREATE OR REPLACE FUNCTION public.handoff_lead(p_lead_id uuid, p_to_user uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org uuid := public.current_org();
  v_lead public.leads%ROWTYPE;
  v_to_name text;
  v_from_name text;
BEGIN
  IF v_uid IS NULL OR v_org IS NULL THEN
    RAISE EXCEPTION 'Trebuie să fii autentificat într-o agenție activă.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_lead
    FROM public.leads
   WHERE id = p_lead_id
     AND organization_id = v_org
     AND deleted_at IS NULL
     AND (public.is_org_admin() OR assigned_to = auth.uid() OR (assigned_to IS NULL AND created_by = auth.uid()))
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nu poți preda acest lead.' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(NULLIF(btrim(full_name), ''), 'un coleg') INTO v_to_name
    FROM public.profiles
   WHERE id = p_to_user
     AND organization_id = v_org
     AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Colegul ales nu este activ în agenție.' USING ERRCODE = '42501';
  END IF;

  IF v_lead.assigned_to IS NOT DISTINCT FROM p_to_user THEN
    RETURN p_to_user;
  END IF;

  SELECT COALESCE(NULLIF(btrim(full_name), ''), 'un coleg') INTO v_from_name
    FROM public.profiles
   WHERE id = v_uid;
  v_from_name := COALESCE(v_from_name, 'un coleg');

  UPDATE public.leads
     SET assigned_to = p_to_user,
         updated_by = v_uid
   WHERE id = v_lead.id;

  -- `to_stage` este obligatoriu: predarea nu schimbă etapa, deci etapa curentă apare în ambele.
  INSERT INTO public.lead_events (organization_id, lead_id, from_stage, to_stage, note, actor_id)
  VALUES (v_org, v_lead.id, v_lead.stage, v_lead.stage,
          'Predat de ' || v_from_name || ' către ' || v_to_name || '.', v_uid);

  IF p_to_user <> v_uid THEN
    INSERT INTO public.notifications (organization_id, user_id, type, title, body, link, created_by)
    VALUES (v_org, p_to_user, 'lead', 'Ți-a fost predat un lead',
            COALESCE(NULLIF(btrim(v_lead.name), ''), 'Lead fără nume') || ' — predat de ' || v_from_name || '.',
            '/app/leads?lead=' || v_lead.id::text, v_uid);
  END IF;

  RETURN p_to_user;
END;
$$;

REVOKE ALL ON FUNCTION public.handoff_lead(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.handoff_lead(uuid, uuid) TO authenticated;