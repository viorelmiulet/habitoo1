-- AB1 (teste): definițiile funcțiilor din baza de date dinaintea migrării AB1, copiate neschimbate. Folosit doar de teste.

CREATE OR REPLACE FUNCTION public.plan_agent_limit(_plan text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE lower(coalesce(_plan, 'basic'))
    WHEN 'pro' THEN 10
    WHEN 'unlimited' THEN NULL
    WHEN 'business' THEN NULL
    WHEN 'enterprise' THEN NULL
    ELSE 3
  END::integer;
$function$
;;

CREATE OR REPLACE FUNCTION public.subscription_request_org()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT p.organization_id FROM public.profiles p WHERE p.id=auth.uid() AND EXISTS (
 SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.organization_id=p.organization_id AND r.role='agency_admin')
 AND NOT public.is_superadmin();
$function$
;;

CREATE OR REPLACE FUNCTION public.org_seat_usage(_org uuid)
 RETURNS TABLE(plan text, seat_limit integer, used integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    o.plan::text,
    public.plan_agent_limit(o.plan::text) AS seat_limit,
    (
      SELECT count(*)::integer
      FROM public.user_roles r
      JOIN public.profiles p ON p.id = r.user_id
      WHERE r.organization_id = _org
        AND r.role = 'agent'
        AND p.is_active
    ) AS used
  FROM public.organizations o
  WHERE o.id = _org;
$function$
;;

CREATE OR REPLACE FUNCTION public.guard_org_plan()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND current_user IN ('authenticated','anon') AND NOT public.is_superadmin() THEN
    IF NEW.plan IS DISTINCT FROM OLD.plan THEN
      RAISE EXCEPTION 'Planul agenției poate fi schimbat doar de un superadmin.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.subscription_term IS DISTINCT FROM OLD.subscription_term
       OR NEW.subscription_expires_at IS DISTINCT FROM OLD.subscription_expires_at
       OR NEW.subscription_started_at IS DISTINCT FROM OLD.subscription_started_at
       OR NEW.is_trial IS DISTINCT FROM OLD.is_trial THEN
      RAISE EXCEPTION 'Abonamentul agenției poate fi schimbat doar de un superadmin.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  NEW.max_users := coalesce(public.plan_agent_limit(NEW.plan), 1000000);
  RETURN NEW;
END;
$function$
;;

CREATE OR REPLACE FUNCTION public.set_organization_subscription(_org uuid, _term text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _old_term text;
  _old_expires timestamptz;
  _old_status org_status;
  _was_trial boolean;
  _new_expires timestamptz;
  _is_trial boolean;
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Doar un superadmin poate stabili termenul abonamentului.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _term IS NOT NULL AND _term NOT IN ('trial_14d','trial_30d','trial_90d','30d','12m') THEN
    RAISE EXCEPTION 'Termen invalid: %', _term;
  END IF;

  SELECT subscription_term, subscription_expires_at, status, is_trial
    INTO _old_term, _old_expires, _old_status, _was_trial
  FROM public.organizations WHERE id = _org FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agenția nu a fost găsită.';
  END IF;

  _new_expires := CASE
    WHEN _term = 'trial_14d' THEN now() + interval '14 days'
    WHEN _term = 'trial_30d' THEN now() + interval '30 days'
    WHEN _term = 'trial_90d' THEN now() + interval '90 days'
    WHEN _term = '30d' THEN now() + interval '30 days'
    WHEN _term = '12m' THEN now() + interval '1 year'
    ELSE NULL
  END;
  _is_trial := _term IN ('trial_14d','trial_30d','trial_90d');

  UPDATE public.organizations SET
    subscription_term = _term,
    subscription_started_at = CASE WHEN _term IS NULL THEN NULL ELSE now() END,
    subscription_expires_at = _new_expires,
    subscription_grace_notified_at = NULL,
    is_trial = coalesce(_is_trial, false),
    status = CASE
      WHEN status = 'suspended' AND suspended_reason IN ('subscription_expired','trial_expired') THEN 'active'::org_status
      ELSE status
    END,
    suspended_reason = CASE
      WHEN suspended_reason IN ('subscription_expired','trial_expired') THEN NULL
      ELSE suspended_reason
    END,
    updated_at = now(),
    updated_by = auth.uid()
  WHERE id = _org;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
  VALUES (
    _org,
    auth.uid(),
    CASE WHEN _old_term IS NOT NULL AND _term IS NOT NULL THEN 'organization.subscription_renewed'
         ELSE 'organization.subscription_set' END,
    'organizations',
    _org,
    jsonb_build_object('subscription_term', _old_term, 'subscription_expires_at', _old_expires, 'status', _old_status, 'is_trial', _was_trial),
    jsonb_build_object('subscription_term', _term, 'subscription_expires_at', _new_expires, 'is_trial', coalesce(_is_trial, false)),
    auth.uid()
  );

  RETURN _new_expires;
END;
$function$
;;

CREATE OR REPLACE FUNCTION public.ai_credit_limit(p_org uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT coalesce((SELECT p.monthly_credits FROM public.ai_credit_plans p WHERE p.plan = coalesce(o.plan,'basic')), 0) + o.ai_bonus_credits
 FROM public.organizations o WHERE o.id = p_org
$function$
;;

CREATE OR REPLACE FUNCTION public.subscription_request_before_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _used integer; _limit integer;
BEGIN
 IF auth.uid() IS NULL OR NEW.organization_id IS DISTINCT FROM public.subscription_request_org() OR NEW.requested_by IS DISTINCT FROM auth.uid() OR NEW.status<>'pending' OR NEW.resolved_at IS NOT NULL OR NEW.resolved_by IS NOT NULL OR NEW.rejection_reason IS NOT NULL THEN RAISE EXCEPTION 'Doar administratorul agenției poate trimite cererea.'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=NEW.organization_id FOR UPDATE;
 SELECT used INTO _used FROM public.org_seat_usage(NEW.organization_id);
 _limit := public.plan_agent_limit(NEW.plan);
 IF _limit IS NOT NULL AND _used>_limit THEN RAISE EXCEPTION 'Planul permite % agenți, dar agenția are % agenți activi.', _limit, _used; END IF;
 NEW.requested_at:=now();
 RETURN NEW;
END; $function$
;;

CREATE OR REPLACE FUNCTION public.subscription_request_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _agency text; _label text; _period text;
BEGIN
 SELECT name INTO _agency FROM public.organizations WHERE id=NEW.organization_id;
 _label:=CASE NEW.plan WHEN 'basic' THEN 'Basic' WHEN 'pro' THEN 'Pro' ELSE 'Unlimited' END;
 _period:=CASE NEW.term WHEN '12m' THEN 'anual' ELSE 'lunar' END;
 INSERT INTO public.notifications(organization_id,user_id,type,title,body,link,created_by)
 SELECT NULL,r.user_id,'subscription_request','Cerere abonament: '||_agency||' – '||_label||' '||_period,NEW.note,'/superadmin/cereri-abonament?request='||NEW.id::text,NEW.requested_by FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE role='superadmin') r;
 INSERT INTO public.audit_logs(organization_id,actor_id,action,entity,entity_id,new_values,created_by)
 VALUES(NEW.organization_id,auth.uid(),'subscription.requested','subscription_requests',NEW.id,jsonb_build_object('plan',NEW.plan,'term',NEW.term),auth.uid());
 RETURN NEW;
END; $function$
;;

CREATE OR REPLACE FUNCTION public.subscription_request_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _org uuid; _result jsonb;
BEGIN
 _org:=public.subscription_request_org();
 IF _org IS NULL THEN RAISE EXCEPTION 'Acces rezervat administratorului agenției.'; END IF;
 SELECT jsonb_build_object('organizationId',o.id,'organizationName',o.name,'plan',o.plan,'activeAgents',(SELECT used FROM public.org_seat_usage(o.id)),'status',o.status) INTO _result FROM public.organizations o WHERE id=_org;
 RETURN _result;
END; $function$
;;

CREATE OR REPLACE FUNCTION public.submit_subscription_request(_plan text, _term text, _note text DEFAULT NULL::text, _replace uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _org uuid; _id uuid;
BEGIN
 _org:=public.subscription_request_org();
 IF _org IS NULL THEN RAISE EXCEPTION 'Acces rezervat administratorului agenției.'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=_org FOR UPDATE;
 IF _replace IS NOT NULL THEN
 UPDATE public.subscription_requests SET status='cancelled',resolved_by=auth.uid(),resolved_at=now() WHERE id=_replace AND organization_id=_org AND status='pending';
 IF NOT FOUND THEN RAISE EXCEPTION 'Cererea nu mai este în așteptare. Reîncarcă pagina.'; END IF;
 END IF;
 INSERT INTO public.subscription_requests(organization_id,plan,term,note,requested_by) VALUES(_org,_plan,_term,nullif(trim(_note),''),auth.uid()) RETURNING id INTO _id;
 RETURN _id;
END; $function$
;;

CREATE OR REPLACE FUNCTION public.cancel_subscription_request(_request uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _org uuid;
BEGIN
 _org:=public.subscription_request_org();
 IF _org IS NULL THEN RAISE EXCEPTION 'Acces refuzat.'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=_org FOR UPDATE;
 UPDATE public.subscription_requests SET status='cancelled',resolved_by=auth.uid(),resolved_at=now() WHERE id=_request AND organization_id=_org AND status='pending';
 IF NOT FOUND THEN RAISE EXCEPTION 'Cererea nu mai este în așteptare.'; END IF;
 INSERT INTO public.audit_logs(organization_id,actor_id,action,entity,entity_id,created_by) VALUES(_org,auth.uid(),'subscription.cancelled','subscription_requests',_request,auth.uid());
END; $function$
;;

CREATE OR REPLACE FUNCTION public.resolve_subscription_request(_request uuid, _status text, _starts timestamp with time zone DEFAULT NULL::timestamp with time zone, _expires timestamp with time zone DEFAULT NULL::timestamp with time zone, _reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _r public.subscription_requests%ROWTYPE; _org uuid; _used integer; _limit integer; _label text; _body text;
BEGIN
 IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Doar superadminul poate rezolva cererea.'; END IF;
 IF _status NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'Status invalid.'; END IF;
 SELECT organization_id INTO _org FROM public.subscription_requests WHERE id=_request;
 IF _org IS NULL THEN RAISE EXCEPTION 'Cererea nu există.'; END IF;
 PERFORM 1 FROM public.organizations WHERE id=_org FOR UPDATE;
 SELECT * INTO _r FROM public.subscription_requests WHERE id=_request FOR UPDATE;
 IF _r.status<>'pending' THEN RAISE EXCEPTION 'Cererea a fost deja rezolvată.'; END IF;
 _label:=CASE _r.plan WHEN 'basic' THEN 'Basic' WHEN 'pro' THEN 'Pro' ELSE 'Unlimited' END;
 IF _status='approved' THEN
 IF _starts IS NULL OR _expires IS NULL OR _expires<=_starts THEN RAISE EXCEPTION 'Data expirării trebuie să fie după data de început.'; END IF;
 SELECT used INTO _used FROM public.org_seat_usage(_org);
 _limit:=public.plan_agent_limit(_r.plan);
 IF _limit IS NOT NULL AND _used>_limit THEN RAISE EXCEPTION 'Planul nu permite numărul actual de agenți activi.'; END IF;
 -- Reuse the existing authoritative activation/renewal logic and audit.
 PERFORM public.set_organization_subscription(_org,_r.term);
 UPDATE public.organizations SET plan=_r.plan,subscription_started_at=_starts,subscription_expires_at=_expires,status='active',suspended_reason=NULL,updated_by=auth.uid(),updated_at=now() WHERE id=_org;
 _body:='Abonamentul '||_label||' a fost activat până la '||to_char(_expires AT TIME ZONE 'Europe/Bucharest','DD.MM.YYYY');
 ELSE
 IF nullif(trim(_reason),'') IS NULL THEN RAISE EXCEPTION 'Completează motivul respingerii.'; END IF;
 _body:='Cererea de abonament '||_label||' a fost respinsă: '||trim(_reason);
 END IF;
 UPDATE public.subscription_requests SET status=_status,resolved_by=auth.uid(),resolved_at=now(),rejection_reason=CASE WHEN _status='rejected' THEN trim(_reason) ELSE NULL END WHERE id=_request;
 INSERT INTO public.notifications(organization_id,user_id,type,title,body,link,created_by)
 SELECT _org,r.user_id,'subscription_resolved',CASE WHEN _status='approved' THEN _body ELSE 'Cerere abonament respinsă' END,_body,'/abonament',auth.uid() FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE organization_id=_org AND role='agency_admin') r;
 INSERT INTO public.audit_logs(organization_id,actor_id,action,entity,entity_id,old_values,new_values,created_by)
 VALUES(_org,auth.uid(),'subscription.'||_status,'subscription_requests',_request,jsonb_build_object('status','pending'),jsonb_build_object('status',_status,'plan',_r.plan,'term',_r.term,'starts',_starts,'expires',_expires,'reason',_reason),auth.uid());
END; $function$
;;

CREATE OR REPLACE FUNCTION public.approve_registration_request(_request_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _actor uuid := auth.uid();
  _r public.agency_registration_requests;
  _org uuid;
  _slug text;
  _expires timestamptz;
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Doar un superadmin poate aproba o cerere de înscriere.' USING ERRCODE='insufficient_privilege';
  END IF;

  SELECT * INTO _r FROM public.agency_registration_requests WHERE id = _request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cererea nu există.' USING ERRCODE='no_data_found'; END IF;
  IF _r.status <> 'pending' THEN RAISE EXCEPTION 'Cererea a fost deja analizată.' USING ERRCODE='check_violation'; END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = _r.user_id AND organization_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Utilizatorul aparține deja unei agenții.' USING ERRCODE='check_violation';
  END IF;

  _slug := lower(regexp_replace(_r.agency_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(replace(_r.user_id::text,'-',''),1,6);
  _expires := now() + interval '90 days';

  INSERT INTO public.organizations (name, legal_name, cui, trade_registry_number, slug, status, collaboration_enabled, plan,
                                    subscription_term, subscription_started_at, subscription_expires_at, is_trial, created_by, updated_by,
                                    email, phone)
  VALUES (_r.agency_name, _r.legal_name, _r.cui, _r.trade_registry_number, _slug, 'active', true,
          coalesce(_r.requested_plan,'basic'), 'trial_90d', now(), _expires, true, _actor, _actor,
          nullif(btrim(coalesce(_r.email, (SELECT email FROM auth.users WHERE id = _r.user_id))),''),
          nullif(btrim(_r.phone),''))
  RETURNING id INTO _org;

  INSERT INTO public.profiles (id, organization_id, full_name, phone, email)
  VALUES (_r.user_id, _org, coalesce(nullif(_r.full_name,''),'Utilizator'), _r.phone,
          coalesce(_r.email, (SELECT email FROM auth.users WHERE id = _r.user_id)))
  ON CONFLICT (id) DO UPDATE SET organization_id = _org, full_name = EXCLUDED.full_name, phone = EXCLUDED.phone;

  INSERT INTO public.user_roles (user_id, organization_id, role)
  VALUES (_r.user_id, _org, 'agency_admin') ON CONFLICT (user_id, role) DO UPDATE SET organization_id = _org;

  UPDATE public.agency_registration_requests
     SET status = 'approved', reviewed_by = _actor, reviewed_at = now(), organization_id = _org, rejection_reason = NULL
   WHERE id = _request_id;

  INSERT INTO public.notifications (organization_id, user_id, type, title, body)
  VALUES (_org, _r.user_id, 'account', 'Agenția ta a fost aprobată',
          'Ai acum acces complet în Habitoo CRM, cu 90 de zile gratuite.');

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
  VALUES (_org, _actor, 'agency_registration.approved', 'agency_registration_requests', _request_id,
          jsonb_build_object('status','pending'),
          jsonb_build_object('status','approved','organization_id',_org,'user_id',_r.user_id,
                             'plan',coalesce(_r.requested_plan,'basic'),'subscription_term','trial_90d','requested_term',coalesce(_r.requested_term,'30d'),
                             'trial_days',90,'subscription_expires_at',_expires), _actor);

  RETURN _org;
END;
$function$
;;

CREATE OR REPLACE FUNCTION public.submit_agency_registration_request(_agency_name text, _legal_name text, _cui text, _trade_registry_number text, _full_name text, _phone text DEFAULT NULL::text, _requested_plan text DEFAULT 'basic'::text, _requested_term text DEFAULT '30d'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _id uuid;
  _existing_status text;
  _plan text := lower(coalesce(nullif(btrim(_requested_plan),''), 'basic'));
  _term text := lower(coalesce(nullif(btrim(_requested_term),''), '30d'));
  _chk record;
  _reg text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = _uid AND organization_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Contul aparține deja unei agenții.' USING ERRCODE = 'check_violation';
  END IF;

  IF coalesce(btrim(_agency_name),'') = '' THEN RAISE EXCEPTION 'Numele comercial este obligatoriu.' USING ERRCODE='check_violation'; END IF;
  IF coalesce(btrim(_cui),'') = '' THEN RAISE EXCEPTION 'CUI-ul este obligatoriu.' USING ERRCODE='check_violation'; END IF;
  IF coalesce(btrim(_full_name),'') = '' THEN RAISE EXCEPTION 'Numele complet este obligatoriu.' USING ERRCODE='check_violation'; END IF;
  IF coalesce(btrim(_phone),'') = '' THEN RAISE EXCEPTION 'Numărul de telefon este obligatoriu.' USING ERRCODE='check_violation'; END IF;
  IF _plan NOT IN ('basic','pro','unlimited') THEN RAISE EXCEPTION 'Plan invalid.' USING ERRCODE='check_violation'; END IF;
  IF _term NOT IN ('30d','12m') THEN RAISE EXCEPTION 'Termen de facturare invalid.' USING ERRCODE='check_violation'; END IF;

  SELECT status INTO _existing_status FROM public.agency_registration_requests WHERE user_id = _uid;

  IF _existing_status = 'pending' THEN
    RAISE EXCEPTION 'Ai deja o cerere în așteptare.' USING ERRCODE = 'check_violation';
  ELSIF _existing_status = 'approved' THEN
    RAISE EXCEPTION 'Cererea ta a fost deja aprobată.' USING ERRCODE = 'check_violation';
  END IF;

  -- Firma trebuie să fi fost găsită la ANAF; mesajul ajunge neschimbat la utilizator (P0001).
  SELECT * INTO _chk FROM public.registration_company_check(_cui, _uid);
  IF _chk.ok IS NOT TRUE THEN
    RAISE EXCEPTION '%', _chk.message;
  END IF;

  -- Numărul de la Registrul Comerțului vine din ANAF; cel tastat se folosește doar când ANAF nu îl are.
  _reg := coalesce(_chk.trade_registry_number, nullif(btrim(_trade_registry_number), ''));
  IF _reg IS NULL THEN RAISE EXCEPTION 'Numărul de înregistrare la Registrul Comerțului este obligatoriu.' USING ERRCODE='check_violation'; END IF;

  IF _existing_status IS NOT NULL THEN
    UPDATE public.agency_registration_requests
       SET agency_name = btrim(_agency_name),
           legal_name = _chk.legal_name,
           cui = btrim(_cui),
           trade_registry_number = _reg,
           full_name = btrim(_full_name),
           phone = nullif(btrim(_phone), ''),
           email = (SELECT email FROM auth.users WHERE id = _uid),
           requested_plan = _plan,
           requested_term = _term,
           anaf_status = _chk.company_status,
           anaf_inactive_since = _chk.inactive_since,
           anaf_verified_at = _chk.verified_at,
           status = 'pending',
           rejection_reason = NULL,
           reviewed_by = NULL,
           reviewed_at = NULL
     WHERE user_id = _uid
     RETURNING id INTO _id;
  ELSE
    INSERT INTO public.agency_registration_requests
      (user_id, agency_name, legal_name, cui, trade_registry_number, full_name, phone, email, status, requested_plan, requested_term,
       anaf_status, anaf_inactive_since, anaf_verified_at)
    VALUES (_uid, btrim(_agency_name), _chk.legal_name, btrim(_cui), _reg,
            btrim(_full_name), nullif(btrim(_phone), ''), (SELECT email FROM auth.users WHERE id = _uid), 'pending', _plan, _term,
            _chk.company_status, _chk.inactive_since, _chk.verified_at)
    RETURNING id INTO _id;
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values, created_by)
  VALUES (NULL, _uid, 'agency_registration.submitted', 'agency_registration_requests', _id,
          jsonb_build_object('agency_name', btrim(_agency_name), 'legal_name', _chk.legal_name,
                             'cui', btrim(_cui), 'trade_registry_number', _reg,
                             'requested_plan', _plan, 'requested_term', _term,
                             'anaf_status', _chk.company_status,
                             'anaf_inactive_since', _chk.inactive_since,
                             'anaf_verified_at', _chk.verified_at), _uid);

  RETURN _id;
END; $function$
;;

CREATE OR REPLACE FUNCTION public.superadmin_create_agency(_user_id uuid, _email text, _name text, _legal_name text, _cui text, _trade_registry_number text, _phone text, _city text, _full_name text, _plan text, _term text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _actor uuid := auth.uid();
  _org uuid;
  _slug text;
  _plan_v text := coalesce(nullif(btrim(_plan),''),'basic');
  _term_v text := coalesce(nullif(btrim(_term),''),'trial_90d');
  _expires timestamptz;
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Doar un superadmin poate crea o agenție.' USING ERRCODE='insufficient_privilege';
  END IF;
  IF nullif(btrim(_name),'') IS NULL THEN RAISE EXCEPTION 'Numele agenției este obligatoriu.'; END IF;
  IF _plan_v NOT IN ('basic','pro','unlimited') THEN RAISE EXCEPTION 'Plan invalid.'; END IF;
  IF _term_v NOT IN ('trial_14d','trial_30d','trial_90d','30d','12m') THEN RAISE EXCEPTION 'Termen invalid.'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id AND organization_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Utilizatorul aparține deja unei agenții.' USING ERRCODE='check_violation';
  END IF;

  _expires := now() + CASE _term_v WHEN 'trial_14d' THEN interval '14 days' WHEN 'trial_30d' THEN interval '30 days'
    WHEN 'trial_90d' THEN interval '90 days' WHEN '30d' THEN interval '30 days' ELSE interval '12 months' END;
  _slug := lower(regexp_replace(_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(replace(_user_id::text,'-',''),1,6);

  INSERT INTO public.organizations (name, legal_name, cui, trade_registry_number, slug, status, collaboration_enabled, plan,
    subscription_term, subscription_started_at, subscription_expires_at, is_trial, created_by, updated_by, email, phone, city,
    created_by_superadmin)
  VALUES (btrim(_name), nullif(btrim(_legal_name),''), nullif(btrim(_cui),''), nullif(btrim(_trade_registry_number),''), _slug,
    'active', true, _plan_v, _term_v, now(), _expires, _term_v LIKE 'trial%', _actor, _actor,
    nullif(btrim(_email),''), nullif(btrim(_phone),''), nullif(btrim(_city),''), true)
  RETURNING id INTO _org;

  INSERT INTO public.profiles (id, organization_id, full_name, phone, email)
  VALUES (_user_id, _org, coalesce(nullif(btrim(_full_name),''),'Administrator'), nullif(btrim(_phone),''), _email)
  ON CONFLICT (id) DO UPDATE SET organization_id = _org, full_name = EXCLUDED.full_name, phone = EXCLUDED.phone;

  INSERT INTO public.user_roles (user_id, organization_id, role)
  VALUES (_user_id, _org, 'agency_admin') ON CONFLICT (user_id, role) DO UPDATE SET organization_id = _org;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
  VALUES (_org, _actor, 'agency.created_by_superadmin', 'organizations', _org, NULL,
    jsonb_build_object('organization_id',_org,'user_id',_user_id,'plan',_plan_v,'subscription_term',_term_v,
      'subscription_expires_at',_expires), _actor);
  RETURN _org;
END;
$function$
;;

CREATE OR REPLACE FUNCTION public.team_invite_agent(_email text, _full_name text, _user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
_who uuid := auth.uid();
_org uuid;
_email_norm text := lower(btrim(_email));
_name_norm text := btrim(_full_name);
_plan text;
_seat_limit int;
_seats_used int;
_existing_id uuid;
_existing_org uuid;
_new_id uuid;
BEGIN
IF _who IS NULL THEN
  RAISE EXCEPTION 'Sesiune expirată. Intră din nou în cont.'
    USING ERRCODE = '28000';
END IF;
IF NOT public.is_org_admin() THEN
  RAISE EXCEPTION 'Acces refuzat: doar administratorul agenției poate gestiona agenții.'
    USING ERRCODE = 'insufficient_privilege';
END IF;
IF _name_norm IS NULL OR length(_name_norm) < 2 THEN
  RAISE EXCEPTION 'Numele agentului este obligatoriu.'
    USING ERRCODE = 'check_violation';
END IF;
IF _email_norm !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
  RAISE EXCEPTION 'Adresa de email nu este validă.'
    USING ERRCODE = 'check_violation';
END IF;

SELECT organization_id INTO _org FROM public.profiles WHERE id = _who;
IF _org IS NULL THEN
  RAISE EXCEPTION 'Agenția nu este configurată pentru acest cont.'
    USING ERRCODE = 'no_data_found';
END IF;

-- Limita planului, aceeași formulă ca în web: agenți cu rolul „agent” activi.
SELECT u.plan, u.seat_limit, u.used INTO _plan, _seat_limit, _seats_used
FROM public.org_seat_usage(_org) u;
IF _seat_limit IS NOT NULL AND _seats_used >= _seat_limit THEN
  RAISE EXCEPTION 'Ai atins limita planului de % agenți. Treci la un plan superior pentru mai mulți agenți.', _seat_limit
    USING ERRCODE = 'check_violation';
END IF;

-- Emailul nu trebuie să aparțină deja unui profil (în orice agenție).
SELECT id, organization_id INTO _existing_id, _existing_org
FROM public.profiles
WHERE lower(email) = _email_norm
LIMIT 1;
IF _existing_id IS NOT NULL THEN
  IF _existing_org = _org THEN
    RAISE EXCEPTION 'Această persoană face deja parte din agenția ta.'
      USING ERRCODE = 'unique_violation';
  ELSE
    RAISE EXCEPTION 'Această adresă de email este deja folosită de un cont din altă agenție.'
      USING ERRCODE = 'unique_violation';
  END IF;
END IF;

-- Identificatorul contului Auth: trimis de aplicație (cont creat chiar acum
-- prin signup) sau căutat după email pentru conturile orfane.
IF _user_id IS NOT NULL THEN
  _new_id := _user_id;
ELSE
  BEGIN
    SELECT u.id INTO _new_id
    FROM auth.users u
    WHERE lower(u.email) = _email_norm
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Contul agentului nu a putut fi asociat. Contactează suportul pentru ajutor.'
      USING ERRCODE = 'feature_not_supported';
  END;
END IF;
IF _new_id IS NULL THEN
  RAISE EXCEPTION 'Contul agentului nu a putut fi creat. Verifică adresa de email și încearcă din nou.'
    USING ERRCODE = 'no_data_found';
END IF;

INSERT INTO public.profiles (id, organization_id, full_name, email, is_active)
VALUES (_new_id, _org, _name_norm, _email_norm, true);

INSERT INTO public.user_roles (user_id, organization_id, role)
VALUES (_new_id, _org, 'agent')
ON CONFLICT (user_id, role) DO NOTHING;

INSERT INTO public.audit_logs
  (organization_id, actor_id, action, entity, entity_id, new_values, created_by)
VALUES
  (_org, _who, 'team.agent_invited', 'profiles', _new_id,
   jsonb_build_object('email', _email_norm, 'full_name', _name_norm,
                      'plan', _plan, 'seats_used', _seats_used + 1),
   _who);

RETURN jsonb_build_object('ok', true, 'user_id', _new_id, 'organization_id', _org);
END;
$function$
;;
