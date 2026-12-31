-- IP3: blocarea între agenții în Colaborare. Aditiv; propunerile și mesajele existente rămân neatinse.
CREATE TABLE public.collaboration_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  blocked_organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  proposal_id uuid REFERENCES public.collaboration_proposals(id) ON DELETE SET NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_by uuid,
  removed_at timestamptz,
  CONSTRAINT collaboration_blocks_distinct CHECK (blocker_organization_id <> blocked_organization_id)
);
CREATE UNIQUE INDEX collaboration_blocks_active_pair
  ON public.collaboration_blocks (blocker_organization_id, blocked_organization_id) WHERE removed_at IS NULL;
CREATE INDEX collaboration_blocks_blocked_idx
  ON public.collaboration_blocks (blocked_organization_id) WHERE removed_at IS NULL;
CREATE INDEX collaboration_blocks_proposal_idx ON public.collaboration_blocks (proposal_id);

GRANT SELECT ON public.collaboration_blocks TO authenticated;
GRANT ALL ON public.collaboration_blocks TO service_role;
ALTER TABLE public.collaboration_blocks ENABLE ROW LEVEL SECURITY;

-- Agenția își vede numai propriile blocări; scrierea trece numai prin collaboration_block_set.
CREATE POLICY collaboration_blocks_select_own ON public.collaboration_blocks FOR SELECT TO authenticated
  USING (public.is_superadmin() OR blocker_organization_id = public.current_org());

CREATE FUNCTION public.collaboration_blocked_between(_a uuid, _b uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.collaboration_blocks b
     WHERE b.removed_at IS NULL
       AND ((b.blocker_organization_id = _a AND b.blocked_organization_id = _b)
         OR (b.blocker_organization_id = _b AND b.blocked_organization_id = _a))
  );
$$;
REVOKE ALL ON FUNCTION public.collaboration_blocked_between(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.collaboration_blocked_between(uuid, uuid) TO service_role;

-- Blochează sau deblochează cealaltă agenție a unei propuneri. Numai administratorul agenției apelantului.
CREATE FUNCTION public.collaboration_block_set(_proposal_id uuid, _blocked boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid(); org uuid; other uuid; p record; changed integer := 0;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Neautentificat.' USING ERRCODE = '42501'; END IF;
  org := public.current_org();
  IF org IS NULL THEN RAISE EXCEPTION 'Nu ai acces la o agenție activă.' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = uid AND r.organization_id = org AND r.role = 'agency_admin') THEN
    RAISE EXCEPTION 'Doar administratorul agenției poate bloca sau debloca o agenție.' USING ERRCODE = '42501';
  END IF;
  SELECT owner_organization_id, requester_organization_id INTO p FROM public.collaboration_proposals WHERE id = _proposal_id;
  IF NOT FOUND OR (p.owner_organization_id <> org AND p.requester_organization_id <> org) THEN
    RAISE EXCEPTION 'Propunerea nu există sau nu îți este accesibilă.' USING ERRCODE = 'P0002';
  END IF;
  other := CASE WHEN p.owner_organization_id = org THEN p.requester_organization_id ELSE p.owner_organization_id END;
  IF other = org THEN
    RAISE EXCEPTION 'Propunerea nu există sau nu îți este accesibilă.' USING ERRCODE = 'P0002';
  END IF;

  IF _blocked THEN
    INSERT INTO public.collaboration_blocks (blocker_organization_id, blocked_organization_id, proposal_id, created_by)
    VALUES (org, other, _proposal_id, uid)
    ON CONFLICT (blocker_organization_id, blocked_organization_id) WHERE removed_at IS NULL DO NOTHING;
    GET DIAGNOSTICS changed = ROW_COUNT;
  ELSE
    UPDATE public.collaboration_blocks SET removed_at = now(), removed_by = uid
     WHERE blocker_organization_id = org AND blocked_organization_id = other AND removed_at IS NULL;
    GET DIAGNOSTICS changed = ROW_COUNT;
  END IF;

  IF changed > 0 THEN
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values, created_by)
    VALUES (org, uid, CASE WHEN _blocked THEN 'collaboration.agency_blocked' ELSE 'collaboration.agency_unblocked' END,
            'collaboration_proposal', _proposal_id, jsonb_build_object('organization_id', other), uid);
  END IF;

  RETURN jsonb_build_object(
    'changed', changed > 0,
    'blocked', public.collaboration_blocked_between(org, other),
    'blockedByMyAgency', EXISTS (SELECT 1 FROM public.collaboration_blocks b
       WHERE b.blocker_organization_id = org AND b.blocked_organization_id = other AND b.removed_at IS NULL)
  );
END $$;
REVOKE ALL ON FUNCTION public.collaboration_block_set(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.collaboration_block_set(uuid, boolean) TO authenticated, service_role;

-- Plasa de siguranță: nicio propunere, niciun mesaj și niciun import nou între două agenții cu o blocare activă.
CREATE FUNCTION public.collaboration_block_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a uuid; b uuid;
BEGIN
  IF TG_TABLE_NAME = 'collaboration_proposals' THEN
    a := NEW.owner_organization_id; b := NEW.requester_organization_id;
  ELSIF TG_TABLE_NAME = 'collaboration_messages' THEN
    SELECT owner_organization_id, requester_organization_id INTO a, b FROM public.collaboration_proposals WHERE id = NEW.proposal_id;
  ELSE
    a := NEW.organization_id; b := NEW.source_organization_id;
  END IF;
  IF a IS NOT NULL AND b IS NOT NULL AND public.collaboration_blocked_between(a, b) THEN
    IF TG_TABLE_NAME = 'collaboration_imports' THEN
      RAISE EXCEPTION 'Colaborarea cu această agenție este oprită. Oferta nu mai poate fi importată.' USING ERRCODE = '42501';
    END IF;
    RAISE EXCEPTION 'Colaborarea cu această agenție este oprită. Propunerile și mesajele noi nu mai pot fi trimise.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.collaboration_block_guard() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER collaboration_proposals_block_guard BEFORE INSERT ON public.collaboration_proposals
  FOR EACH ROW EXECUTE FUNCTION public.collaboration_block_guard();
CREATE TRIGGER collaboration_messages_block_guard BEFORE INSERT ON public.collaboration_messages
  FOR EACH ROW EXECUTE FUNCTION public.collaboration_block_guard();
CREATE TRIGGER collaboration_imports_block_guard BEFORE INSERT ON public.collaboration_imports
  FOR EACH ROW EXECUTE FUNCTION public.collaboration_block_guard();