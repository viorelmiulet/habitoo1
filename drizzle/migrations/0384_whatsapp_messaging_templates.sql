-- WhatsApp pasul 2: mesaje trimise din Habitoo, legarea automată de contact, șabloane și semnal live.

ALTER TABLE public.whatsapp_messages DROP CONSTRAINT whatsapp_messages_origin_check;
ALTER TABLE public.whatsapp_messages ADD CONSTRAINT whatsapp_messages_origin_check
  CHECK (origin IN ('customer', 'phone_app', 'pending', 'app'));
ALTER TABLE public.whatsapp_messages DROP CONSTRAINT whatsapp_messages_status_check;
ALTER TABLE public.whatsapp_messages ADD CONSTRAINT whatsapp_messages_status_check
  CHECK (status IN ('received', 'unknown', 'accepted', 'sent', 'delivered', 'read', 'failed'));
ALTER TABLE public.whatsapp_messages ADD COLUMN template_name text;
CREATE INDEX whatsapp_messages_conn_phone_time_idx
  ON public.whatsapp_messages (connection_id, customer_phone, wa_timestamp DESC);

-- Mesaj trimis din Habitoo și acceptat de Meta. Dacă starea a sosit înaintea salvării, completează rândul „pending”.
CREATE FUNCTION public.whatsapp_record_outbound(
  _user uuid, _wa_message_id text, _customer_phone text, _message_type text, _body text, _template_name text, _payload jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE c public.whatsapp_connections; v_id uuid;
BEGIN
  SELECT * INTO c FROM public.whatsapp_connections WHERE user_id = _user AND status = 'connected';
  IF NOT FOUND THEN RAISE EXCEPTION 'no_connection'; END IF;
  INSERT INTO public.whatsapp_messages AS m
    (connection_id, organization_id, user_id, wa_message_id, direction, origin, customer_phone, contact_id,
     message_type, body, template_name, payload, status, wa_timestamp)
  VALUES
    (c.id, c.organization_id, c.user_id, _wa_message_id, 'outbound', 'app', _customer_phone,
     public.whatsapp_match_contact(c.organization_id, c.user_id, _customer_phone),
     _message_type, _body, _template_name, _payload, 'accepted', now())
  ON CONFLICT (connection_id, wa_message_id) DO UPDATE SET
    origin = 'app',
    customer_phone = coalesce(m.customer_phone, EXCLUDED.customer_phone),
    contact_id = coalesce(m.contact_id, EXCLUDED.contact_id),
    message_type = EXCLUDED.message_type,
    body = EXCLUDED.body,
    template_name = EXCLUDED.template_name,
    payload = EXCLUDED.payload,
    wa_timestamp = coalesce(m.wa_timestamp, EXCLUDED.wa_timestamp),
    status = CASE WHEN m.status = 'unknown' THEN 'accepted' ELSE m.status END,
    updated_at = now()
  WHERE m.origin = 'pending';
  SELECT id INTO v_id FROM public.whatsapp_messages WHERE connection_id = c.id AND wa_message_id = _wa_message_id;
  RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_record_outbound(uuid, text, text, text, text, text, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_record_outbound(uuid, text, text, text, text, text, jsonb) TO service_role;

-- Mesajele „neasociate” se leagă de contact când acesta primește (sau își schimbă) numărul.
CREATE FUNCTION public.whatsapp_link_contact_messages() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE k1 text := public.ro_phone_key(NEW.phone); k2 text := public.ro_phone_key(NEW.whatsapp);
        d1 text := nullif(regexp_replace(coalesce(NEW.phone, ''), '[^0-9]', '', 'g'), '');
        d2 text := nullif(regexp_replace(coalesce(NEW.whatsapp, ''), '[^0-9]', '', 'g'), '');
BEGIN
  IF k1 IS NULL AND k2 IS NULL AND d1 IS NULL AND d2 IS NULL THEN RETURN NEW; END IF;
  UPDATE public.whatsapp_messages m SET contact_id = NEW.id, updated_at = now()
   WHERE m.organization_id = NEW.organization_id AND m.contact_id IS NULL AND m.customer_phone IS NOT NULL
     AND (
       public.ro_phone_key(m.customer_phone) IN (k1, k2)
       OR (length(d1) >= 8 AND regexp_replace(m.customer_phone, '[^0-9]', '', 'g') = d1)
       OR (length(d2) >= 8 AND regexp_replace(m.customer_phone, '[^0-9]', '', 'g') = d2)
     );
  RETURN NEW;
END $$;
CREATE TRIGGER contacts_whatsapp_link
  AFTER INSERT OR UPDATE OF phone, whatsapp ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.whatsapp_link_contact_messages();

-- O singură dată, pentru mesajele deja primite.
UPDATE public.whatsapp_messages m
   SET contact_id = public.whatsapp_match_contact(m.organization_id, m.user_id, m.customer_phone)
 WHERE m.contact_id IS NULL AND m.customer_phone IS NOT NULL
   AND public.whatsapp_match_contact(m.organization_id, m.user_id, m.customer_phone) IS NOT NULL;

-- Șabloanele de mesaje ale WABA-ului agentului (copie locală a stării de la Meta).
CREATE TABLE public.whatsapp_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL REFERENCES public.whatsapp_connections(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  waba_id text NOT NULL,
  meta_template_id text,
  name text NOT NULL,
  language text NOT NULL DEFAULT 'ro',
  category text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  rejected_reason text,
  body_text text,
  footer_text text,
  variable_count integer NOT NULL DEFAULT 0,
  components jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (connection_id, name, language)
);
CREATE INDEX whatsapp_templates_user_idx ON public.whatsapp_templates (user_id);
CREATE INDEX whatsapp_templates_waba_idx ON public.whatsapp_templates (waba_id);

GRANT SELECT ON public.whatsapp_templates TO authenticated;
GRANT ALL ON public.whatsapp_templates TO service_role;
ALTER TABLE public.whatsapp_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_templates_select ON public.whatsapp_templates
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_superadmin()));

-- Starea unui șablon din notificarea `message_template_status_update`.
CREATE FUNCTION public.whatsapp_apply_template_status(
  _waba_id text, _template_id text, _name text, _language text, _event text, _reason text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE n integer; v_status text := lower(coalesce(_event, ''));
BEGIN
  IF v_status = '' THEN RETURN 0; END IF;
  IF v_status = 'pending_deletion' OR v_status = 'deleted' THEN
    DELETE FROM public.whatsapp_templates t
     WHERE t.waba_id = _waba_id
       AND ((_template_id IS NOT NULL AND t.meta_template_id = _template_id)
         OR (t.meta_template_id IS NULL AND t.name = _name AND (_language IS NULL OR t.language = _language)));
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
  END IF;
  UPDATE public.whatsapp_templates t SET
    status = v_status,
    rejected_reason = CASE WHEN v_status = 'rejected' THEN nullif(nullif(_reason, ''), 'NONE') ELSE NULL END,
    meta_template_id = coalesce(t.meta_template_id, _template_id),
    updated_at = now()
   WHERE t.waba_id = _waba_id
     AND ((_template_id IS NOT NULL AND t.meta_template_id = _template_id)
       OR (t.meta_template_id IS NULL AND t.name = _name AND (_language IS NULL OR t.language = _language)));
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_apply_template_status(text, text, text, text, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_apply_template_status(text, text, text, text, text, text) TO service_role;

-- Semnal live, fără date: un eveniment pe subiectul privat al agentului la fiecare scriere.
CREATE FUNCTION public.whatsapp_ring() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE u uuid;
BEGIN
  FOR u IN SELECT DISTINCT r.user_id FROM changed_rows r LOOP
    BEGIN
      PERFORM realtime.send('{}'::jsonb, 'changed', 'whatsapp:' || u::text, true);
    EXCEPTION WHEN OTHERS THEN NULL; -- semnalul nu blochează niciodată scrierea
    END;
  END LOOP;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_ring() FROM public, anon, authenticated;

CREATE TRIGGER whatsapp_messages_ring_ins AFTER INSERT ON public.whatsapp_messages
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.whatsapp_ring();
CREATE TRIGGER whatsapp_messages_ring_upd AFTER UPDATE ON public.whatsapp_messages
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.whatsapp_ring();
CREATE TRIGGER whatsapp_templates_ring_ins AFTER INSERT ON public.whatsapp_templates
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.whatsapp_ring();
CREATE TRIGGER whatsapp_templates_ring_upd AFTER UPDATE ON public.whatsapp_templates
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.whatsapp_ring();
CREATE TRIGGER whatsapp_templates_ring_del AFTER DELETE ON public.whatsapp_templates
  REFERENCING OLD TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.whatsapp_ring();

CREATE POLICY whatsapp_doorbell_read ON realtime.messages
  FOR SELECT TO authenticated
  USING (realtime.topic() = 'whatsapp:' || (SELECT auth.uid())::text);
