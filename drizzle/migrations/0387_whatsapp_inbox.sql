-- WA6: inbox WhatsApp per agent — citit/necitit și lista conversațiilor.
ALTER TABLE public.whatsapp_messages ADD COLUMN read_by_agent_at timestamptz;
CREATE INDEX whatsapp_messages_unread_idx ON public.whatsapp_messages (user_id, customer_phone)
  WHERE direction = 'inbound' AND read_by_agent_at IS NULL;

-- Cheie de comparat numere: forma românească unificată sau, pentru numere străine, doar cifrele.
CREATE FUNCTION public.whatsapp_phone_key(_raw text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$
  SELECT coalesce(public.ro_phone_key(_raw),
                  CASE WHEN length(regexp_replace(coalesce(_raw, ''), '[^0-9]', '', 'g')) >= 8
                       THEN regexp_replace(_raw, '[^0-9]', '', 'g') END)
$$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_phone_key(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_phone_key(text) TO authenticated, service_role;

-- Conversațiile utilizatorului curent, grupate pe numărul clientului. Filtrul pe auth.uid() este explicit:
-- nici administratorul agenției, nici SuperAdmin nu văd aici conversațiile altui agent.
-- Numele din CRM se citesc cu drepturile apelantului (RLS pe contacte și lead-uri).
CREATE FUNCTION public.whatsapp_inbox()
RETURNS TABLE (
  phone text, last_at timestamptz, unread integer, wa_name text,
  contact_id uuid, contact_name text, lead_id uuid, lead_name text,
  last_direction text, last_body text, last_type text, last_status text, last_template text
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  WITH mine AS (
    SELECT m.*, coalesce(m.wa_timestamp, m.sent_at, m.created_at) AS at
    FROM public.whatsapp_messages m
    WHERE m.user_id = (SELECT auth.uid()) AND m.origin <> 'pending' AND m.customer_phone IS NOT NULL
  ), conv AS (
    SELECT m.customer_phone,
           max(m.at) AS last_at,
           (count(*) FILTER (WHERE m.direction = 'inbound' AND m.read_by_agent_at IS NULL))::integer AS unread,
           (array_agg(m.customer_name ORDER BY m.at DESC) FILTER (WHERE m.direction = 'inbound' AND nullif(btrim(m.customer_name), '') IS NOT NULL))[1] AS wa_name,
           (array_agg(m.contact_id ORDER BY m.at DESC) FILTER (WHERE m.contact_id IS NOT NULL))[1] AS contact_id,
           (array_agg(m.organization_id ORDER BY m.at DESC))[1] AS organization_id,
           public.whatsapp_phone_key(m.customer_phone) AS pkey
    FROM mine m GROUP BY m.customer_phone
    ORDER BY max(m.at) DESC LIMIT 300
  ), last AS (
    SELECT DISTINCT ON (m.customer_phone) m.customer_phone, m.direction, m.body, m.message_type, m.status, m.template_name
    FROM mine m ORDER BY m.customer_phone, m.at DESC, m.created_at DESC
  ), lead_keys AS MATERIALIZED (
    SELECT l.id, l.name, l.contact_id, l.organization_id, l.created_at, public.whatsapp_phone_key(l.phone) AS pkey
    FROM public.leads l
    WHERE l.deleted_at IS NULL AND l.organization_id IN (SELECT DISTINCT c.organization_id FROM conv c)
  )
  SELECT c.customer_phone, c.last_at, c.unread, c.wa_name,
         ct.id, nullif(btrim(coalesce(ct.first_name, '') || ' ' || coalesce(ct.last_name, '')), ''),
         ld.id, nullif(btrim(ld.name), ''),
         l.direction, l.body, l.message_type, l.status, l.template_name
  FROM conv c
  JOIN last l ON l.customer_phone = c.customer_phone
  LEFT JOIN public.contacts ct ON ct.id = c.contact_id
  LEFT JOIN LATERAL (
    SELECT k.id, k.name FROM lead_keys k
    WHERE k.organization_id = c.organization_id
      AND ((ct.id IS NOT NULL AND k.contact_id = ct.id) OR (c.pkey IS NOT NULL AND k.pkey = c.pkey))
    ORDER BY k.created_at DESC LIMIT 1
  ) ld ON true
  ORDER BY c.last_at DESC
$$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_inbox() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_inbox() TO authenticated, service_role;

-- Insigna din meniu: câte conversații ale utilizatorului curent au mesaje primite necitite.
CREATE FUNCTION public.whatsapp_unread_conversations() RETURNS integer
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT count(DISTINCT m.customer_phone)::integer
  FROM public.whatsapp_messages m
  WHERE m.user_id = (SELECT auth.uid()) AND m.direction = 'inbound' AND m.read_by_agent_at IS NULL
    AND m.origin <> 'pending' AND m.customer_phone IS NOT NULL
$$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_unread_conversations() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_unread_conversations() TO authenticated, service_role;

-- Marchează citite mesajele primite dintr-o conversație. Doar mesajele utilizatorului curent.
CREATE FUNCTION public.whatsapp_mark_read(_phones text[], _contact uuid DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE n integer; v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  UPDATE public.whatsapp_messages m SET read_by_agent_at = now()
   WHERE m.user_id = v_user AND m.direction = 'inbound' AND m.read_by_agent_at IS NULL
     AND (m.customer_phone = ANY (coalesce(_phones, '{}'::text[])) OR (_contact IS NOT NULL AND m.contact_id = _contact));
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_mark_read(text[], uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_mark_read(text[], uuid) TO authenticated, service_role;