-- WhatsApp Business: conexiune per agent, mesaje primite/ecouri/stări și inbox durabil de webhook.

CREATE TABLE public.whatsapp_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  waba_id text,
  phone_number_id text,
  display_phone_number text,
  display_name text,
  business_token_enc text,
  status text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'disconnected', 'error')),
  connected_at timestamptz,
  disconnected_at timestamptz,
  last_error text,
  last_error_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_connections_org_idx ON public.whatsapp_connections (organization_id);
-- Un număr poate fi conectat activ de un singur agent.
CREATE UNIQUE INDEX whatsapp_connections_phone_active_uidx
  ON public.whatsapp_connections (phone_number_id)
  WHERE phone_number_id IS NOT NULL AND status <> 'disconnected';

-- Tokenul nu este citibil din browser: drept de citire doar pe coloanele fără token.
GRANT SELECT (id, user_id, organization_id, waba_id, phone_number_id, display_phone_number, display_name,
              status, connected_at, disconnected_at, last_error, last_error_at, created_at, updated_at)
  ON public.whatsapp_connections TO authenticated;
GRANT ALL ON public.whatsapp_connections TO service_role;
ALTER TABLE public.whatsapp_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_connections_select ON public.whatsapp_connections
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT public.is_superadmin())
    OR (organization_id = (SELECT public.current_org()) AND (SELECT public.is_org_admin()))
  );

CREATE TABLE public.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL REFERENCES public.whatsapp_connections(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  wa_message_id text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  -- customer = primit de la client; phone_app = trimis din aplicația de pe telefon;
  -- pending = doar starea a sosit, conținutul încă nu.
  origin text NOT NULL CHECK (origin IN ('customer', 'phone_app', 'pending')),
  customer_phone text,
  customer_name text,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  message_type text,
  body text,
  payload jsonb,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'unknown', 'sent', 'delivered', 'read', 'failed')),
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  failed_at timestamptz,
  status_errors jsonb,
  wa_timestamp timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (connection_id, wa_message_id)
);
CREATE INDEX whatsapp_messages_user_time_idx ON public.whatsapp_messages (user_id, wa_timestamp DESC);
CREATE INDEX whatsapp_messages_contact_idx ON public.whatsapp_messages (contact_id);
CREATE INDEX whatsapp_messages_org_phone_idx ON public.whatsapp_messages (organization_id, customer_phone);

GRANT SELECT ON public.whatsapp_messages TO authenticated;
GRANT ALL ON public.whatsapp_messages TO service_role;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_messages_select ON public.whatsapp_messages
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_superadmin()));

-- Inbox durabil: fiecare notificare verificată se salvează înainte de procesare. Doar server.
CREATE TABLE public.whatsapp_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  body_sha256 text NOT NULL UNIQUE,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  last_attempt_at timestamptz,
  processing_error text
);
CREATE INDEX whatsapp_webhook_events_pending_idx
  ON public.whatsapp_webhook_events (attempts, received_at) WHERE processed_at IS NULL;
GRANT ALL ON public.whatsapp_webhook_events TO service_role;
ALTER TABLE public.whatsapp_webhook_events ENABLE ROW LEVEL SECURITY;

-- Contactul agenției cu același număr; preferă contactul agentului. Fără potrivire => NULL (neasociat).
CREATE FUNCTION public.whatsapp_match_contact(_org uuid, _user uuid, _phone text)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH p AS (
    SELECT public.ro_phone_key(_phone) AS k,
           nullif(regexp_replace(coalesce(_phone, ''), '[^0-9]', '', 'g'), '') AS d
  )
  SELECT c.id
  FROM public.contacts c, p
  WHERE c.organization_id = _org
    AND (
      (p.k IS NOT NULL AND (public.ro_phone_key(c.phone) = p.k OR public.ro_phone_key(c.whatsapp) = p.k))
      OR (p.d IS NOT NULL AND length(p.d) >= 8 AND (
        regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') = p.d
        OR regexp_replace(coalesce(c.whatsapp, ''), '[^0-9]', '', 'g') = p.d))
    )
  ORDER BY (c.assigned_to = _user) DESC NULLS LAST, c.created_at
  LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_match_contact(uuid, uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_match_contact(uuid, uuid, text) TO service_role;

-- Salvează un mesaj primit sau un ecou din aplicația de pe telefon. Idempotent pe (conexiune, id mesaj).
CREATE FUNCTION public.whatsapp_store_message(
  _phone_number_id text, _wa_message_id text, _direction text, _customer_phone text, _customer_name text,
  _message_type text, _body text, _payload jsonb, _wa_timestamp timestamptz
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE c public.whatsapp_connections; v_contact uuid; v_origin text; n integer;
BEGIN
  IF _direction NOT IN ('inbound', 'outbound') THEN RAISE EXCEPTION 'invalid_direction'; END IF;
  SELECT * INTO c FROM public.whatsapp_connections
   WHERE phone_number_id = _phone_number_id AND status <> 'disconnected' LIMIT 1;
  IF NOT FOUND THEN RETURN 'no_connection'; END IF;
  v_contact := public.whatsapp_match_contact(c.organization_id, c.user_id, _customer_phone);
  v_origin := CASE WHEN _direction = 'inbound' THEN 'customer' ELSE 'phone_app' END;

  INSERT INTO public.whatsapp_messages AS m
    (connection_id, organization_id, user_id, wa_message_id, direction, origin, customer_phone, customer_name,
     contact_id, message_type, body, payload, status, sent_at, wa_timestamp)
  VALUES
    (c.id, c.organization_id, c.user_id, _wa_message_id, _direction, v_origin, _customer_phone, _customer_name,
     v_contact, _message_type, _body, _payload,
     CASE WHEN _direction = 'inbound' THEN 'received' ELSE 'sent' END,
     CASE WHEN _direction = 'outbound' THEN _wa_timestamp END, _wa_timestamp)
  ON CONFLICT (connection_id, wa_message_id) DO UPDATE SET
    origin = EXCLUDED.origin,
    customer_phone = coalesce(EXCLUDED.customer_phone, m.customer_phone),
    customer_name = coalesce(EXCLUDED.customer_name, m.customer_name),
    contact_id = coalesce(EXCLUDED.contact_id, m.contact_id),
    message_type = EXCLUDED.message_type,
    body = EXCLUDED.body,
    payload = EXCLUDED.payload,
    wa_timestamp = EXCLUDED.wa_timestamp,
    sent_at = coalesce(m.sent_at, EXCLUDED.sent_at),
    status = CASE WHEN m.status = 'unknown' THEN 'sent' ELSE m.status END,
    updated_at = now()
  WHERE m.origin = 'pending' AND EXCLUDED.direction = 'outbound';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN CASE WHEN n = 0 THEN 'duplicate' ELSE 'stored' END;
END $$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_store_message(text, text, text, text, text, text, text, jsonb, timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_store_message(text, text, text, text, text, text, text, jsonb, timestamptz) TO service_role;

-- Aplică o stare (sent/delivered/read/failed) pe un mesaj trimis. Starea nu merge niciodată înapoi,
-- iar momentul fiecărei stări, odată stabilit, nu se rescrie. Dacă mesajul nu a sosit încă, se păstrează
-- un rând „pending” pe care ecoul îl completează ulterior.
CREATE FUNCTION public.whatsapp_apply_status(
  _phone_number_id text, _wa_message_id text, _status text, _at timestamptz, _recipient_phone text, _errors jsonb
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE c public.whatsapp_connections; n integer;
BEGIN
  IF _status NOT IN ('sent', 'delivered', 'read', 'failed') THEN RETURN 'ignored'; END IF;
  SELECT * INTO c FROM public.whatsapp_connections
   WHERE phone_number_id = _phone_number_id AND status <> 'disconnected' LIMIT 1;
  IF NOT FOUND THEN RETURN 'no_connection'; END IF;

  INSERT INTO public.whatsapp_messages
    (connection_id, organization_id, user_id, wa_message_id, direction, origin, customer_phone, contact_id, status)
  VALUES
    (c.id, c.organization_id, c.user_id, _wa_message_id, 'outbound', 'pending', _recipient_phone,
     public.whatsapp_match_contact(c.organization_id, c.user_id, _recipient_phone), 'unknown')
  ON CONFLICT (connection_id, wa_message_id) DO NOTHING;

  UPDATE public.whatsapp_messages m SET
    sent_at = CASE WHEN _status = 'sent' THEN coalesce(m.sent_at, _at) ELSE m.sent_at END,
    delivered_at = CASE WHEN _status = 'delivered' THEN coalesce(m.delivered_at, _at) ELSE m.delivered_at END,
    read_at = CASE WHEN _status = 'read' THEN coalesce(m.read_at, _at) ELSE m.read_at END,
    failed_at = CASE WHEN _status = 'failed' THEN coalesce(m.failed_at, _at) ELSE m.failed_at END,
    status_errors = CASE WHEN _status = 'failed' AND _errors IS NOT NULL THEN _errors ELSE m.status_errors END,
    status = CASE
      WHEN _status = 'failed' THEN CASE WHEN m.status IN ('delivered', 'read') THEN m.status ELSE 'failed' END
      WHEN m.status = 'read' THEN 'read'
      WHEN _status = 'read' THEN 'read'
      WHEN m.status = 'delivered' THEN 'delivered'
      WHEN _status = 'delivered' THEN 'delivered'
      WHEN m.status = 'failed' THEN 'failed'
      ELSE 'sent'
    END,
    updated_at = now()
  WHERE m.connection_id = c.id AND m.wa_message_id = _wa_message_id AND m.direction = 'outbound';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN CASE WHEN n = 0 THEN 'ignored' ELSE 'applied' END;
END $$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_apply_status(text, text, text, timestamptz, text, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_apply_status(text, text, text, timestamptz, text, jsonb) TO service_role;