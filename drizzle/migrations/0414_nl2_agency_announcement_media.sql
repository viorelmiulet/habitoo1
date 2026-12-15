ALTER TABLE public.agency_announcements
  ADD COLUMN cover_path text,
  ADD COLUMN cover_alt text,
  ADD COLUMN materials jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.agency_announcements
  ADD CONSTRAINT agency_announcements_cover_alt CHECK (cover_path IS NULL OR btrim(coalesce(cover_alt, '')) <> ''),
  ADD CONSTRAINT agency_announcements_cover_own CHECK (cover_path IS NULL OR cover_path LIKE id::text || '/%'),
  ADD CONSTRAINT agency_announcements_materials_max CHECK (
    CASE WHEN jsonb_typeof(materials) = 'array' THEN jsonb_array_length(materials) <= 5 ELSE false END);
COMMENT ON COLUMN public.agency_announcements.materials IS 'Materiale de descărcat (maximum 5): [{path,name,mime,size}], fișiere din bucketul announcement-media';

-- Fișierele unei comunicări se pot adăuga sau șterge doar de superadmin și doar cât timp e ciornă.
CREATE FUNCTION public.agency_announcement_file_editable(_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.is_superadmin() AND EXISTS (
    SELECT 1 FROM public.agency_announcements a
     WHERE a.id::text = split_part(_name, '/', 1) AND a.status = 'draft');
$$;
REVOKE EXECUTE ON FUNCTION public.agency_announcement_file_editable(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_announcement_file_editable(text) TO authenticated, service_role;

CREATE POLICY agency_announcement_media_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'announcement-media' AND (select public.is_superadmin()));
CREATE POLICY agency_announcement_media_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'announcement-media' AND public.agency_announcement_file_editable(name));
CREATE POLICY agency_announcement_media_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'announcement-media' AND public.agency_announcement_file_editable(name));

CREATE OR REPLACE FUNCTION public.agency_announcement_for_me(_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('category', a.category, 'subject', a.subject, 'body', a.body,
                            'button_label', a.button_label, 'button_url', a.button_url, 'sent_at', a.started_at,
                            'cover_path', a.cover_path, 'cover_alt', a.cover_alt, 'materials', a.materials)
    FROM public.agency_announcements a
   WHERE a.id = _id AND a.status IN ('sending','sent')
     AND (public.is_superadmin() OR (a.in_app AND EXISTS (
           SELECT 1 FROM public.agency_announcement_recipients r
            WHERE r.announcement_id = a.id AND r.user_id = auth.uid())));
$$;