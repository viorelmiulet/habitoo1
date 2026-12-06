-- WhatsApp prin gateway, pasul 3: mesaje trimise din Habitoo, în așteptarea confirmării, cu limitarea ritmului.

ALTER TABLE public.whatsapp_messages DROP CONSTRAINT whatsapp_messages_status_check;
ALTER TABLE public.whatsapp_messages ADD CONSTRAINT whatsapp_messages_status_check
  CHECK (status IN ('received', 'unknown', 'accepted', 'pending', 'sent', 'delivered', 'read', 'failed'));

-- Verifică ritmul și înscrie mesajul „în curs de trimitere”, sub blocarea conexiunii agentului,
-- ca două trimiteri simultane să nu treacă amândouă de limite. Limitele vin din aplicație.
CREATE FUNCTION public.whatsapp_gateway_queue_text(
  _user uuid, _client_message_id text, _customer_phone text, _body text,
  _min_interval_seconds integer, _max_per_hour integer, _max_new_per_day integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  c public.whatsapp_connections;
  v_now timestamptz := clock_timestamp();
  v_digits text := regexp_replace(coalesce(_customer_phone, ''), '[^0-9]', '', 'g');
  v_last timestamptz; v_oldest timestamptz; v_n integer; v_id uuid;
BEGIN
  SELECT * INTO c FROM public.whatsapp_connections
   WHERE user_id = _user AND provider = 'web_gateway' FOR UPDATE;
  IF NOT FOUND OR c.status <> 'connected' OR c.gateway_session_id IS NULL THEN
    RETURN jsonb_build_object('result', 'not_connected');
  END IF;

  SELECT max(created_at) INTO v_last FROM public.whatsapp_messages
   WHERE connection_id = c.id AND direction = 'outbound' AND origin = 'app';
  IF v_last IS NOT NULL AND v_last + make_interval(secs => _min_interval_seconds) > v_now THEN
    RETURN jsonb_build_object('result', 'rate', 'rule', 'interval',
      'wait_seconds', ceil(extract(epoch FROM v_last + make_interval(secs => _min_interval_seconds) - v_now))::integer);
  END IF;

  SELECT count(*), min(created_at) INTO v_n, v_oldest FROM public.whatsapp_messages
   WHERE connection_id = c.id AND direction = 'outbound' AND origin = 'app' AND created_at > v_now - interval '1 hour';
  IF v_n >= _max_per_hour THEN
    RETURN jsonb_build_object('result', 'rate', 'rule', 'hour',
      'wait_seconds', ceil(extract(epoch FROM v_oldest + interval '1 hour' - v_now))::integer);
  END IF;

  -- Conversație nouă: un număr cu care agentul nu a schimbat niciodată vreun mesaj.
  IF NOT EXISTS (SELECT 1 FROM public.whatsapp_messages m
                  WHERE m.user_id = c.user_id AND regexp_replace(coalesce(m.customer_phone, ''), '[^0-9]', '', 'g') = v_digits) THEN
    SELECT count(*), min(t.first_at) INTO v_n, v_oldest FROM (
      SELECT min(m.created_at) AS first_at FROM public.whatsapp_messages m
       WHERE m.user_id = c.user_id AND m.customer_phone IS NOT NULL
       GROUP BY regexp_replace(m.customer_phone, '[^0-9]', '', 'g')
      HAVING min(m.created_at) > v_now - interval '24 hours'
         AND min(m.created_at) = min(m.created_at) FILTER (WHERE m.direction = 'outbound' AND m.origin = 'app')
    ) t;
    IF v_n >= _max_new_per_day THEN
      RETURN jsonb_build_object('result', 'rate', 'rule', 'new_conversations',
        'wait_seconds', ceil(extract(epoch FROM v_oldest + interval '24 hours' - v_now))::integer);
    END IF;
  END IF;

  INSERT INTO public.whatsapp_messages
    (connection_id, organization_id, user_id, wa_message_id, client_message_id, direction, origin, customer_phone,
     contact_id, message_type, body, status, wa_timestamp, created_at)
  VALUES
    (c.id, c.organization_id, c.user_id, _client_message_id, _client_message_id, 'outbound', 'app', _customer_phone,
     public.whatsapp_match_contact(c.organization_id, c.user_id, _customer_phone),
     'text', _body, 'pending', v_now, v_now)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('result', 'queued', 'id', v_id, 'session_id', c.gateway_session_id);
END $$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_gateway_queue_text(uuid, text, text, text, integer, integer, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_gateway_queue_text(uuid, text, text, text, integer, integer, integer) TO service_role;