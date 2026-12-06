-- WhatsApp prin gateway propriu (WhatsApp Web, cod QR): a doua metodă de conectare, lângă Cloud API.

ALTER TABLE public.whatsapp_connections
  ADD COLUMN provider text NOT NULL DEFAULT 'cloud_api' CHECK (provider IN ('cloud_api', 'web_gateway')),
  ADD COLUMN gateway_session_id text UNIQUE;

-- `user_id` rămâne unic: un agent are o singură conexiune, indiferent de provider.
ALTER TABLE public.whatsapp_connections DROP CONSTRAINT whatsapp_connections_status_check;
ALTER TABLE public.whatsapp_connections ADD CONSTRAINT whatsapp_connections_status_check CHECK (
  (provider = 'cloud_api' AND status IN ('connected', 'disconnected', 'error'))
  OR (provider = 'web_gateway' AND status IN ('pending_qr', 'connected', 'reconnecting', 'disconnected', 'logged_out'))
);
ALTER TABLE public.whatsapp_connections ADD CONSTRAINT whatsapp_connections_gateway_shape_check CHECK (
  provider <> 'web_gateway' OR (waba_id IS NULL AND phone_number_id IS NULL AND business_token_enc IS NULL)
);
GRANT SELECT (provider) ON public.whatsapp_connections TO authenticated;

ALTER TABLE public.whatsapp_messages ADD COLUMN client_message_id text UNIQUE;

-- Mesaj văzut de gateway: primit de la client sau trimis de pe telefon. Idempotent pe (conexiune, id mesaj).
CREATE FUNCTION public.whatsapp_gateway_store_message(
  _session_id text, _wa_message_id text, _from_me boolean, _customer_phone text, _customer_name text,
  _message_type text, _body text, _payload jsonb, _wa_timestamp timestamptz
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE c public.whatsapp_connections; n integer; v_at timestamptz := coalesce(_wa_timestamp, now());
BEGIN
  SELECT * INTO c FROM public.whatsapp_connections
   WHERE gateway_session_id = _session_id AND provider = 'web_gateway';
  IF NOT FOUND THEN RETURN 'no_connection'; END IF;
  INSERT INTO public.whatsapp_messages
    (connection_id, organization_id, user_id, wa_message_id, direction, origin, customer_phone, customer_name,
     contact_id, message_type, body, payload, status, sent_at, wa_timestamp)
  VALUES
    (c.id, c.organization_id, c.user_id, _wa_message_id,
     CASE WHEN _from_me THEN 'outbound' ELSE 'inbound' END,
     CASE WHEN _from_me THEN 'phone_app' ELSE 'customer' END,
     _customer_phone, CASE WHEN _from_me THEN NULL ELSE _customer_name END,
     public.whatsapp_match_contact(c.organization_id, c.user_id, _customer_phone),
     _message_type, _body, _payload,
     CASE WHEN _from_me THEN 'sent' ELSE 'received' END,
     CASE WHEN _from_me THEN v_at END, v_at)
  ON CONFLICT (connection_id, wa_message_id) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN CASE WHEN n = 0 THEN 'duplicate' ELSE 'stored' END;
END $$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_gateway_store_message(text, text, boolean, text, text, text, text, jsonb, timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_gateway_store_message(text, text, boolean, text, text, text, text, jsonb, timestamptz) TO service_role;

-- Gateway-ul a trimis mesajul: id-ul provizoriu (client_message_id) e înlocuit cu cel real.
CREATE FUNCTION public.whatsapp_gateway_mark_sent(
  _session_id text, _client_message_id text, _wa_message_id text, _at timestamptz
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_conn uuid; n integer;
BEGIN
  SELECT id INTO v_conn FROM public.whatsapp_connections
   WHERE gateway_session_id = _session_id AND provider = 'web_gateway';
  IF NOT FOUND THEN RETURN 'no_connection'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.whatsapp_messages
                  WHERE connection_id = v_conn AND client_message_id = _client_message_id) THEN
    RETURN 'ignored';
  END IF;
  -- Dacă gateway-ul a raportat întâi același mesaj ca „trimis de pe telefon”, rămâne doar rândul din Habitoo.
  DELETE FROM public.whatsapp_messages
   WHERE connection_id = v_conn AND wa_message_id = _wa_message_id
     AND client_message_id IS DISTINCT FROM _client_message_id AND origin = 'phone_app';
  UPDATE public.whatsapp_messages m SET
    wa_message_id = _wa_message_id,
    status = CASE WHEN m.status IN ('delivered', 'read') THEN m.status ELSE 'sent' END,
    sent_at = coalesce(m.sent_at, _at),
    updated_at = now()
   WHERE m.connection_id = v_conn AND m.client_message_id = _client_message_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN CASE WHEN n = 0 THEN 'ignored' ELSE 'applied' END;
END $$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_gateway_mark_sent(text, text, text, timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_gateway_mark_sent(text, text, text, timestamptz) TO service_role;

CREATE FUNCTION public.whatsapp_gateway_mark_failed(
  _session_id text, _client_message_id text, _at timestamptz, _errors jsonb
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_conn uuid; n integer;
BEGIN
  SELECT id INTO v_conn FROM public.whatsapp_connections
   WHERE gateway_session_id = _session_id AND provider = 'web_gateway';
  IF NOT FOUND THEN RETURN 'no_connection'; END IF;
  UPDATE public.whatsapp_messages m SET
    status = CASE WHEN m.status IN ('delivered', 'read') THEN m.status ELSE 'failed' END,
    failed_at = coalesce(m.failed_at, _at),
    status_errors = _errors,
    updated_at = now()
   WHERE m.connection_id = v_conn AND m.client_message_id = _client_message_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN CASE WHEN n = 0 THEN 'ignored' ELSE 'applied' END;
END $$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_gateway_mark_failed(text, text, timestamptz, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_gateway_mark_failed(text, text, timestamptz, jsonb) TO service_role;

-- Stare de livrare pentru un mesaj trimis; nu merge niciodată înapoi.
CREATE FUNCTION public.whatsapp_gateway_apply_status(
  _session_id text, _wa_message_id text, _status text, _at timestamptz
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_conn uuid; n integer;
BEGIN
  IF _status NOT IN ('sent', 'delivered', 'read', 'failed') THEN RETURN 'ignored'; END IF;
  SELECT id INTO v_conn FROM public.whatsapp_connections
   WHERE gateway_session_id = _session_id AND provider = 'web_gateway';
  IF NOT FOUND THEN RETURN 'no_connection'; END IF;
  UPDATE public.whatsapp_messages m SET
    sent_at = CASE WHEN _status = 'sent' THEN coalesce(m.sent_at, _at) ELSE m.sent_at END,
    delivered_at = CASE WHEN _status = 'delivered' THEN coalesce(m.delivered_at, _at) ELSE m.delivered_at END,
    read_at = CASE WHEN _status = 'read' THEN coalesce(m.read_at, _at) ELSE m.read_at END,
    failed_at = CASE WHEN _status = 'failed' THEN coalesce(m.failed_at, _at) ELSE m.failed_at END,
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
   WHERE m.connection_id = v_conn AND m.wa_message_id = _wa_message_id AND m.direction = 'outbound';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN CASE WHEN n = 0 THEN 'ignored' ELSE 'applied' END;
END $$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_gateway_apply_status(text, text, text, timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_gateway_apply_status(text, text, text, timestamptz) TO service_role;