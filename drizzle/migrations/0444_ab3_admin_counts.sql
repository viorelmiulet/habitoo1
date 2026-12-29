-- AB3 — Administratorul intră în numărul de conturi al planului. O singură regulă de numărare pentru toate planurile:
-- locurile folosite = conturile active ale agenției, cu orice rol (un agent invitat care nu a intrat încă are deja cont activ).
-- Solo 1, Basic 5, Pro 10, Unlimited fără limită. Nicio agenție nu este peste limită, deci nu se schimbă date.
-- Site-ul publicat (codul vechi) folosește aceeași bază: nicio semnătură de funcție și nicio cheie de răspuns nu se schimbă.

-- 1. Regula unică de numărare. `_plan` rămâne în semnătură pentru codul publicat, dar nu mai schimbă numărătoarea.
CREATE OR REPLACE FUNCTION public.plan_seats_used(_org uuid, _plan text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.org_active_accounts(_org);
$function$;

-- 2. Mesajele (aceleași texte ca în `src/lib/plans.ts`).
-- Limita, fără numărul de conturi folosite.
CREATE OR REPLACE FUNCTION public.plan_seat_limit_message(_plan text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE public.plan_label(_plan)
    WHEN 'Solo' THEN 'Planul Solo are un singur cont. Pentru mai mulți agenți, alege planul Basic.'
    WHEN 'Basic' THEN 'Planul Basic are 5 conturi, inclusiv administratorul. Pentru mai multe conturi, alege planul Pro.'
    WHEN 'Pro' THEN 'Planul Pro are 10 conturi, inclusiv administratorul. Pentru mai multe conturi, alege planul Unlimited.'
    ELSE 'Ai atins limita de conturi a planului.'
  END;
$function$;

-- Refuzul unui cont nou: planul, limita, câte conturi sunt folosite și planul următor.
CREATE FUNCTION public.plan_seat_refusal(_plan text, _used integer)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE public.plan_label(_plan)
    WHEN 'Solo' THEN 'Planul Solo are un singur cont. Pentru mai mulți agenți, alege planul Basic.'
    WHEN 'Basic' THEN 'Planul Basic are 5 conturi, inclusiv administratorul, iar agenția folosește deja ' || _used || '. Pentru mai multe conturi, alege planul Pro.'
    WHEN 'Pro' THEN 'Planul Pro are 10 conturi, inclusiv administratorul, iar agenția folosește deja ' || _used || '. Pentru mai multe conturi, alege planul Unlimited.'
    ELSE 'Ai atins limita de conturi a planului.'
  END;
$function$;

-- Refuzul trecerii pe un plan cu mai puține conturi decât are agenția.
CREATE FUNCTION public.plan_switch_refusal(_plan text, _accounts integer)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN public.plan_label(_plan) = 'Solo' THEN public.plan_solo_switch_refusal(_accounts)
    ELSE 'Planul ' || public.plan_label(_plan) || ' are ' || public.plan_agent_limit(_plan) || ' conturi, inclusiv administratorul, dar agenția are '
      || _accounts || ' conturi active, cu tot cu invitațiile în așteptare.' END;
$function$;

-- 3. Verificarea dinaintea unui cont nou (invitație, adăugare, activare), cu rândul agenției blocat.
CREATE OR REPLACE FUNCTION public.team_seat_guard(_org uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE _plan text; _limit integer; _used integer;
BEGIN
  SELECT plan INTO _plan FROM public.organizations WHERE id = _org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Agenția nu a fost găsită.' USING ERRCODE = 'no_data_found'; END IF;
  _limit := public.plan_agent_limit(_plan);
  IF _limit IS NULL THEN RETURN; END IF;
  _used := public.org_active_accounts(_org);
  IF _used >= _limit THEN
    RAISE EXCEPTION '%', public.plan_seat_refusal(_plan, _used) USING ERRCODE = 'check_violation', HINT = 'seat_limit';
  END IF;
END;
$function$;

-- Reactivarea oricărui cont ocupă un loc, indiferent de rol.
CREATE OR REPLACE FUNCTION public.team_activate_agent(_org uuid, _user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _active boolean;
BEGIN
  PERFORM 1 FROM public.organizations WHERE id = _org FOR UPDATE;
  SELECT is_active INTO _active FROM public.profiles WHERE id = _user AND organization_id = _org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Utilizatorul nu face parte din agenția ta.' USING ERRCODE = 'no_data_found'; END IF;
  IF _active THEN RETURN; END IF;
  PERFORM public.team_seat_guard(_org);
  UPDATE public.profiles SET is_active = true WHERE id = _user AND organization_id = _org;
END;
$function$;

-- 4. Regula comună pe tabel: un cont activ peste limita planului este refuzat oricum ar fi scris — invitație, activare,
--    adăugare sau mutare din altă agenție. Înlocuiește regula făcută la AB1b numai pentru Solo. Rândul agenției se
--    blochează, deci două scrieri pornite împreună nu trec amândouă. Conturile existente nu sunt atinse: se verifică
--    numai contul care devine activ în agenție. Rolul nu contează, deci schimbarea rolului nu ocolește limita.
CREATE FUNCTION public.profiles_plan_seat_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _plan text; _limit integer; _accounts integer;
BEGIN
  SELECT plan INTO _plan FROM public.organizations WHERE id = NEW.organization_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  _limit := public.plan_agent_limit(_plan);
  IF _limit IS NULL THEN RETURN NULL; END IF;
  SELECT count(*) INTO _accounts FROM public.profiles WHERE organization_id = NEW.organization_id AND is_active;
  IF _accounts > _limit THEN
    RAISE EXCEPTION '%', public.plan_seat_refusal(_plan, _accounts - 1) USING ERRCODE = 'check_violation', HINT = 'seat_limit';
  END IF;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.profiles_plan_seat_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER profiles_solo_single_account_insert ON public.profiles;
DROP TRIGGER profiles_solo_single_account_update ON public.profiles;
DROP FUNCTION public.profiles_solo_single_account();
CREATE TRIGGER profiles_plan_seat_limit_insert AFTER INSERT ON public.profiles
  FOR EACH ROW WHEN (NEW.is_active AND NEW.organization_id IS NOT NULL)
  EXECUTE FUNCTION public.profiles_plan_seat_limit();
CREATE TRIGGER profiles_plan_seat_limit_update AFTER UPDATE ON public.profiles
  FOR EACH ROW WHEN (NEW.is_active AND NEW.organization_id IS NOT NULL
    AND (OLD.is_active IS DISTINCT FROM NEW.is_active OR OLD.organization_id IS DISTINCT FROM NEW.organization_id))
  EXECUTE FUNCTION public.profiles_plan_seat_limit();

-- 5. Schimbarea planului, oricine ar face-o: numai pe un plan în care încap conturile active ale agenției.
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
    IF NEW.legacy_price_plan IS DISTINCT FROM OLD.legacy_price_plan THEN
      RAISE EXCEPTION 'Prețul păstrat al agenției poate fi schimbat doar de un superadmin.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  IF NEW.plan = 'solo' AND NEW.subscription_term = '30d' THEN
    RAISE EXCEPTION 'Planul Solo are numai plată anuală.' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.plan IS DISTINCT FROM NEW.plan
     AND public.org_active_accounts(NEW.id) > public.plan_agent_limit(NEW.plan) THEN
    RAISE EXCEPTION '%', public.plan_switch_refusal(NEW.plan, public.org_active_accounts(NEW.id))
      USING ERRCODE = 'check_violation', HINT = CASE WHEN NEW.plan = 'solo' THEN 'solo_accounts' ELSE 'plan_accounts' END;
  END IF;
  -- O agenție nouă pornește pe prețurile noi dacă nu o creează superadminul sau sistemul.
  IF TG_OP = 'INSERT' AND current_user IN ('authenticated','anon') AND NOT public.is_superadmin() THEN
    NEW.legacy_price_plan := NULL;
  END IF;
  -- Prețul vechi ține numai de planul de atunci: la alt plan se pierde definitiv, chiar dacă agenția revine.
  IF TG_OP = 'UPDATE' AND NEW.plan IS DISTINCT FROM OLD.plan THEN
    NEW.legacy_price_plan := NULL;
  END IF;
  IF NEW.legacy_price_plan IS DISTINCT FROM NEW.plan THEN
    NEW.legacy_price_plan := NULL;
  END IF;
  NEW.max_users := coalesce(public.plan_agent_limit(NEW.plan), 1000000);
  RETURN NEW;
END;
$function$;

-- 6. Cererea de abonament și activarea ei: un plan în care nu încap conturile agenției este refuzat. Reînnoirea
--    planului pe care agenția îl are deja trece mereu, ca o agenție peste limită să nu piardă nimic.
CREATE OR REPLACE FUNCTION public.subscription_request_before_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _used integer; _limit integer; _current text;
BEGIN
 IF auth.uid() IS NULL OR NEW.organization_id IS DISTINCT FROM public.subscription_request_org() OR NEW.requested_by IS DISTINCT FROM auth.uid() OR NEW.status<>'pending' OR NEW.resolved_at IS NOT NULL OR NEW.resolved_by IS NOT NULL OR NEW.rejection_reason IS NOT NULL THEN RAISE EXCEPTION 'Doar administratorul agenției poate trimite cererea.'; END IF;
 IF NEW.plan='solo' AND NEW.term<>'12m' THEN RAISE EXCEPTION 'Planul Solo are numai plată anuală.' USING ERRCODE='check_violation'; END IF;
 SELECT plan INTO _current FROM public.organizations WHERE id=NEW.organization_id FOR UPDATE;
 _used := public.org_active_accounts(NEW.organization_id);
 _limit := public.plan_agent_limit(NEW.plan);
 IF _limit IS NOT NULL AND _used>_limit AND NEW.plan IS DISTINCT FROM _current THEN
   RAISE EXCEPTION '%', public.plan_switch_refusal(NEW.plan, _used) USING ERRCODE='check_violation', HINT=CASE WHEN NEW.plan='solo' THEN 'solo_accounts' ELSE 'plan_accounts' END;
 END IF;
 NEW.requested_at:=now();
 RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.resolve_subscription_request(_request uuid, _status text, _starts timestamp with time zone DEFAULT NULL::timestamp with time zone, _expires timestamp with time zone DEFAULT NULL::timestamp with time zone, _reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _r public.subscription_requests%ROWTYPE; _org uuid; _used integer; _limit integer; _label text; _body text; _current text;
BEGIN
 IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Doar superadminul poate rezolva cererea.'; END IF;
 IF _status NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'Status invalid.'; END IF;
 SELECT organization_id INTO _org FROM public.subscription_requests WHERE id=_request;
 IF _org IS NULL THEN RAISE EXCEPTION 'Cererea nu există.'; END IF;
 SELECT plan INTO _current FROM public.organizations WHERE id=_org FOR UPDATE;
 SELECT * INTO _r FROM public.subscription_requests WHERE id=_request FOR UPDATE;
 IF _r.status<>'pending' THEN RAISE EXCEPTION 'Cererea a fost deja rezolvată.'; END IF;
 _label:=public.plan_label(_r.plan);
 IF _status='approved' THEN
 IF _starts IS NULL OR _expires IS NULL OR _expires<=_starts THEN RAISE EXCEPTION 'Data expirării trebuie să fie după data de început.'; END IF;
 IF _r.plan='solo' AND _r.term<>'12m' THEN RAISE EXCEPTION 'Planul Solo are numai plată anuală.' USING ERRCODE='check_violation'; END IF;
 _used := public.org_active_accounts(_org);
 _limit:=public.plan_agent_limit(_r.plan);
 IF _limit IS NOT NULL AND _used>_limit AND _r.plan IS DISTINCT FROM _current THEN
   RAISE EXCEPTION '%', public.plan_switch_refusal(_r.plan, _used) USING ERRCODE='check_violation', HINT=CASE WHEN _r.plan='solo' THEN 'solo_accounts' ELSE 'plan_accounts' END;
 END IF;
 IF _r.plan<>'solo' THEN UPDATE public.organizations SET plan=_r.plan WHERE id=_org; END IF;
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
END; $function$;

-- Rezumatul paginii „Abonament”: ambele chei spun conturile active, cu administratorul (codul publicat citește `activeAgents`).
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
 SELECT jsonb_build_object('organizationId',o.id,'organizationName',o.name,'plan',o.plan,'activeAgents',public.org_active_accounts(o.id),'activeAccounts',public.org_active_accounts(o.id),'status',o.status,'legacyPricePlan',o.legacy_price_plan) INTO _result FROM public.organizations o WHERE id=_org;
 RETURN _result;
END; $function$;
