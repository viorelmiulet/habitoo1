-- NW5 — pregătește ciorna primului newsletter, „Habitoo 2.0 este aici”. Nu trimite și nu programează nimic.
-- Rulează o singură dată: semnul din platform_settings oprește orice rulare ulterioară, deci nu dublează
-- și nu suprascrie ce a modificat superadminul. Completează ciorna goală existentă; dacă nu există una, creează o ciornă nouă.
DO $nw5$
DECLARE
  _id uuid;
  _subject constant text := 'Habitoo 2.0 este aici';
  _sections constant jsonb := $json$[
  {
    "type": "titlu",
    "label": "Funcții noi",
    "title": "Habitoo 2.0 este aici",
    "subtitle": "Am refăcut platforma, ca să ajungi mai repede la ce ai de făcut.",
    "habi": true
  },
  {
    "type": "text",
    "text": "### Bună, {prenume},\nIată ce găsești nou când intri azi în contul agenției tale:"
  },
  {
    "type": "lista",
    "rows": [
      {
        "icon": "hom",
        "title": "Design nou, mai clar",
        "text": "Iconițe colorate și ecrane mai simple, pe calculator și pe telefon."
      },
      {
        "icon": "usr",
        "title": "Habi, așa cum îl vrei tu",
        "text": "Îi alegi numele, modelul și culoarea. Fiecare agent are asistentul lui."
      },
      {
        "icon": "obi",
        "title": "Top acțiuni, mai repede",
        "text": "Lista cu ce contează azi apare acum în câteva secunde."
      },
      {
        "icon": "con",
        "title": "Contracte cu două persoane",
        "text": "Doi proprietari sau doi cumpărători, pe aceeași parte a contractului."
      }
    ]
  },
  {
    "type": "buton",
    "label": "Vezi ce e nou",
    "url": "https://crm.habitoo.ro"
  }
]$json$::jsonb;
  _body constant text := $txt$FUNCȚII NOI
Habitoo 2.0 este aici
Am refăcut platforma, ca să ajungi mai repede la ce ai de făcut.

Bună, {prenume},

Iată ce găsești nou când intri azi în contul agenției tale:

- Design nou, mai clar: Iconițe colorate și ecrane mai simple, pe calculator și pe telefon.
- Habi, așa cum îl vrei tu: Îi alegi numele, modelul și culoarea. Fiecare agent are asistentul lui.
- Top acțiuni, mai repede: Lista cu ce contează azi apare acum în câteva secunde.
- Contracte cu două persoane: Doi proprietari sau doi cumpărători, pe aceeași parte a contractului.

Vezi ce e nou: https://crm.habitoo.ro$txt$;
BEGIN
  IF EXISTS (SELECT 1 FROM public.platform_settings WHERE key = 'nw5_newsletter_draft') THEN RETURN; END IF;
  -- O ciornă goală: fără subiect, text, secțiuni, buton, copertă, materiale, programare sau destinatari.
  SELECT a.id INTO _id
    FROM public.agency_announcements a
   WHERE a.status = 'draft' AND btrim(a.subject) = '' AND btrim(a.body) = '' AND a.sections = '[]'::jsonb
     AND a.button_label IS NULL AND a.button_url IS NULL AND a.cover_path IS NULL AND a.materials = '[]'::jsonb
     AND a.scheduled_at IS NULL AND a.started_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.agency_announcement_recipients r WHERE r.announcement_id = a.id)
   ORDER BY a.created_at, a.id
   LIMIT 1
   FOR UPDATE;
  IF _id IS NULL THEN
    INSERT INTO public.agency_announcements (category, subject, body, sections, audience, organization_ids, in_app, status)
    VALUES ('features', _subject, _body, _sections, 'admins', NULL, true, 'draft')
    RETURNING id INTO _id;
  ELSE
    UPDATE public.agency_announcements
       SET category = 'features', subject = _subject, body = _body, sections = _sections,
           audience = 'admins', organization_ids = NULL, in_app = true, updated_at = now()
     WHERE id = _id AND status = 'draft';
  END IF;
  INSERT INTO public.platform_settings (key, value) VALUES ('nw5_newsletter_draft', jsonb_build_object('announcement_id', _id));
END
$nw5$;
