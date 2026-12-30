ALTER TABLE public.agency_announcements ADD COLUMN sections jsonb NOT NULL DEFAULT '[]'::jsonb;
COMMENT ON COLUMN public.agency_announcements.sections IS 'NW1 — secțiunile newsletterului, în ordine: titlu, text, imagine, lista, buton, fisiere; [] = comunicare fără secțiuni, redată din body';

-- Text opțional (_min = 0) sau obligatoriu, măsurat fără spațiile de la capete.
CREATE FUNCTION public.agency_announcement_text_ok(_v jsonb, _min integer, _max integer) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN _v IS NULL OR jsonb_typeof(_v) = 'null' THEN _min = 0
              WHEN jsonb_typeof(_v) <> 'string' THEN false
              ELSE char_length(btrim(_v #>> '{}', E' \t\n\r')) BETWEEN _min AND _max END;
$$;

-- Aceleași limite ca în src/lib/announcements/sections.ts (plasă de siguranță pentru orice cale de scriere).
CREATE FUNCTION public.agency_announcement_sections_ok(_s jsonb, _id uuid) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE
  e jsonb; r jsonb; t text; i integer := 0;
  path_re constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{32}-[A-Za-z0-9][A-Za-z0-9._-]{0,99}$';
  icons constant text[] := ARRAY['hom','usr','obi','con','por','cal','habi','tel','rap','lea','pro','meg','sca','nou','clip','stu','set','cli'];
BEGIN
  IF _s IS NULL OR jsonb_typeof(_s) <> 'array' OR jsonb_array_length(_s) > 12 THEN RETURN false; END IF;
  FOR e IN SELECT value FROM jsonb_array_elements(_s) LOOP
    i := i + 1;
    IF jsonb_typeof(e) <> 'object' THEN RETURN false; END IF;
    t := e->>'type';
    IF t = 'titlu' THEN
      IF NOT coalesce(i = 1 AND public.agency_announcement_text_ok(e->'title', 1, 80)
           AND public.agency_announcement_text_ok(e->'label', 0, 40)
           AND public.agency_announcement_text_ok(e->'subtitle', 0, 200)
           AND jsonb_typeof(coalesce(e->'habi', 'false'::jsonb)) = 'boolean', false) THEN RETURN false; END IF;
    ELSIF t = 'text' THEN
      IF NOT coalesce(public.agency_announcement_text_ok(e->'text', 1, 4000), false) THEN RETURN false; END IF;
    ELSIF t = 'imagine' THEN
      IF NOT coalesce(public.agency_announcement_text_ok(e->'alt', 1, 200) AND jsonb_typeof(e->'path') = 'string'
           AND (e->>'path') ~ path_re AND (e->>'path') LIKE _id::text || '/%'
           AND lower(e->>'path') ~ '\.(jpe?g|png)$', false) THEN RETURN false; END IF;
    ELSIF t = 'lista' THEN
      IF NOT coalesce(jsonb_typeof(e->'rows') = 'array' AND jsonb_array_length(e->'rows') BETWEEN 1 AND 8, false) THEN RETURN false; END IF;
      FOR r IN SELECT value FROM jsonb_array_elements(e->'rows') LOOP
        IF NOT coalesce(jsonb_typeof(r) = 'object' AND jsonb_typeof(r->'icon') = 'string' AND (r->>'icon') = ANY (icons)
             AND public.agency_announcement_text_ok(r->'title', 1, 80)
             AND public.agency_announcement_text_ok(r->'text', 0, 200), false) THEN RETURN false; END IF;
      END LOOP;
    ELSIF t = 'buton' THEN
      IF NOT coalesce(public.agency_announcement_text_ok(e->'label', 1, 60) AND jsonb_typeof(e->'url') = 'string'
           AND char_length(btrim(e->>'url')) <= 500 AND btrim(e->>'url') ~ '^https://[^[:space:]<>"'']+$', false) THEN RETURN false; END IF;
    ELSIF t = 'fisiere' THEN
      IF NOT coalesce(jsonb_typeof(e->'files') = 'array' AND jsonb_array_length(e->'files') BETWEEN 1 AND 5, false) THEN RETURN false; END IF;
      FOR r IN SELECT value FROM jsonb_array_elements(e->'files') LOOP
        IF NOT coalesce(jsonb_typeof(r) = 'object' AND jsonb_typeof(r->'path') = 'string'
             AND (r->>'path') ~ path_re AND (r->>'path') LIKE _id::text || '/%'
             AND public.agency_announcement_text_ok(r->'name', 1, 200) AND jsonb_typeof(r->'mime') = 'string'
             AND jsonb_typeof(r->'size') = 'number' AND (r->>'size')::numeric BETWEEN 1 AND 15728640, false) THEN RETURN false; END IF;
      END LOOP;
    ELSE
      RETURN false;
    END IF;
  END LOOP;
  RETURN true;
END;
$$;

ALTER TABLE public.agency_announcements
  ADD CONSTRAINT agency_announcements_sections_ok CHECK (public.agency_announcement_sections_ok(sections, id));

-- Mesajul citit de destinatar în CRM primește și secțiunile; restul câmpurilor rămân aceleași.
CREATE OR REPLACE FUNCTION public.agency_announcement_for_me(_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('category', a.category, 'subject', a.subject, 'body', a.body,
                            'button_label', a.button_label, 'button_url', a.button_url, 'sent_at', a.started_at,
                            'cover_path', a.cover_path, 'cover_alt', a.cover_alt, 'materials', a.materials,
                            'sections', a.sections)
    FROM public.agency_announcements a
   WHERE a.id = _id AND a.status IN ('sending','sent')
     AND (public.is_superadmin() OR (a.in_app AND EXISTS (
           SELECT 1 FROM public.agency_announcement_recipients r
            WHERE r.announcement_id = a.id AND r.user_id = auth.uid())));
$$;