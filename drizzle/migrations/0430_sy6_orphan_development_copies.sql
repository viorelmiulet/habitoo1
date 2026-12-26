-- SY6: corecție unică pentru 10 copii din ansambluri rămase fără original activ.
-- Regula „original șters = copie ștearsă” (SY2) funcționează din 11 dec 2026; originalele șterse înainte au lăsat copii active.
-- Limitată la referințele de mai jos, în agenția și ansamblul lor. Fiecare copie este verificată din nou înainte de ștergere;
-- dacă o condiție nu se potrivește, copia este sărită. Ștergerea folosește calea sincronizării (ștergere reversibilă,
-- jurnal, retragere prin coada obișnuită). A doua rulare nu găsește nimic de făcut. Nu schimbă nicio funcție.
DO $sy6$
DECLARE
  t record; c record; o record; info jsonb; actor uuid;
  org CONSTANT uuid := 'f255a149-456c-48bc-a6d7-6219741cfe0d';
  mrm_imobiliare CONSTANT uuid := '7e06fedd-2df6-4ab2-adca-7bc170790ed6';
  mrm CONSTANT uuid := '8ae5bcfa-7599-4842-a916-b63b0c6fc440';
BEGIN
  FOR t IN
    SELECT * FROM (VALUES
      ('HB-1552', mrm_imobiliare, NULL::text), ('HB-1618', mrm_imobiliare, NULL), ('HB-1935', mrm_imobiliare, NULL),
      ('HB-1938', mrm_imobiliare, NULL), ('HB-1940', mrm_imobiliare, NULL), ('HB-1945', mrm_imobiliare, NULL),
      ('HB-1947', mrm_imobiliare, NULL), ('HB-1683', mrm, NULL), ('HB-1439', mrm, NULL),
      -- Dublură: copia copiei HB-1390 din același ansamblu. HB-1390 rămâne.
      ('HB-1454', mrm, 'HB-1390')
    ) v(reference, development_id, duplicate_of)
  LOOP
    SELECT p.id, p.organization_id, p.reference, p.development_id, p.cloned_from_property_id INTO c
      FROM public.properties p
     WHERE p.organization_id = org AND p.reference = t.reference AND p.development_id = t.development_id
       AND p.deleted_at IS NULL AND p.cloned_from_property_id IS NOT NULL
     ORDER BY p.id LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      RAISE NOTICE 'SY6: % sărită: nu este o copie neștearsă din ansamblul așteptat.', t.reference;
      CONTINUE;
    END IF;
    SELECT p.id, p.reference, p.deleted_at, p.deleted_by, p.development_id, p.cloned_from_property_id INTO o
      FROM public.properties p WHERE p.id = c.cloned_from_property_id AND p.organization_id = org;
    IF NOT FOUND THEN
      RAISE NOTICE 'SY6: % sărită: originalul nu a fost găsit.', t.reference;
      CONTINUE;
    END IF;
    IF t.duplicate_of IS NULL THEN
      IF o.deleted_at IS NULL THEN
        RAISE NOTICE 'SY6: % sărită: originalul % nu este șters.', t.reference, o.reference;
        CONTINUE;
      END IF;
      actor := o.deleted_by;
    ELSE
      IF o.reference IS DISTINCT FROM t.duplicate_of OR o.deleted_at IS NOT NULL
         OR o.development_id IS DISTINCT FROM c.development_id OR o.cloned_from_property_id IS NULL THEN
        RAISE NOTICE 'SY6: % sărită: originalul nu este copia % din același ansamblu.', t.reference, t.duplicate_of;
        CONTINUE;
      END IF;
      actor := NULL;
    END IF;
    info := jsonb_build_object('source', 'sy6_orphan_copy_correction',
                               'reason', CASE WHEN t.duplicate_of IS NULL THEN 'original_deleted' ELSE 'duplicate_copy' END,
                               'original_id', o.id, 'original_reference', o.reference, 'copy_reference', c.reference);
    PERFORM public.property_soft_delete_apply(c.id, actor, info);
    IF t.duplicate_of IS NULL THEN
      -- Ca la ștergerea prin sincronizare: restaurarea originalului restaurează și copia.
      INSERT INTO public.property_copy_sync_deletions (copy_id, original_id, deleted_at)
      SELECT p.id, o.id, p.deleted_at FROM public.properties p WHERE p.id = c.id
      ON CONFLICT (copy_id) DO UPDATE SET original_id = EXCLUDED.original_id, deleted_at = EXCLUDED.deleted_at, created_at = now();
    END IF;
    PERFORM public.property_copy_state_withdraw(c.organization_id, c.id, 'deleted', actor);
    RAISE NOTICE 'SY6: % ștearsă (original %).', c.reference, o.reference;
  END LOOP;
END $sy6$;