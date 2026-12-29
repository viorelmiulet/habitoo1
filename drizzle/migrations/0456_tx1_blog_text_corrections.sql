-- TX1: corecturi de text în articolele de blog publicate. published_at nu se atinge.
UPDATE public.blog_posts
SET content = replace(content, ' În activitatea de zi cu zi, rezultatele vin mai ales din consecvență: informații clare, pași urmăriți și conversații purtate la momentul potrivit. Ghidul de mai jos propune un mod de lucru practic, pe care îl poți adapta la dimensiunea și stilul agenției tale.', '')
WHERE content LIKE '% În activitatea de zi cu zi, rezultatele vin mai ales din consecvență:%';

UPDATE public.blog_posts
SET content = replace(content, 'Un singur loc de adevăr rezolvă aceste probleme.', 'O singură sursă corectă rezolvă aceste probleme.')
WHERE slug = 'publicare-anunt-pe-mai-multe-portaluri' AND content LIKE '%Un singur loc de adevăr rezolvă aceste probleme.%';

UPDATE public.blog_posts
SET content = replace(content, '## Fotografiile spun ordinea poveștii', '## Fotografiile spun povestea în ordine')
WHERE slug = 'de-ce-unele-proprietati-se-vand-in-zile-iar-altele-stau-luni' AND content LIKE '%## Fotografiile spun ordinea poveștii%';

UPDATE public.blog_posts
SET seo_description = replace(seo_description, 'portaluri alese per ansamblu', 'portaluri alese pentru fiecare ansamblu')
WHERE slug = 'cum-vinzi-unitatile-unui-ansamblu-rezidential' AND seo_description LIKE '%portaluri alese per ansamblu%';

UPDATE public.blog_posts
SET content = replace(content, 'Agenții, managerii și administratorii au nevoi diferite.', 'Agenții și administratorii au nevoi diferite.')
WHERE slug = 'gdpr-agentii-imobiliare-date-clienti-crm' AND content LIKE '%Agenții, managerii și administratorii au nevoi diferite.%';

UPDATE public.blog_posts
SET content = replace(content,
      'Pe site faci restul: setările agenției, echipa, activarea portalurilor, contractele și rapoartele. Site-ul funcționează și în browserul telefonului, fără instalare.',
      'Tot din aplicație pregătești și semnezi contracte și vezi rapoartele, comisioanele și obiectivele. Pe site rămân activarea și conectarea portalurilor, abonamentul, rolurile echipei, exporturile din rapoarte și editarea textului unui contract. Site-ul funcționează și în browserul telefonului, fără instalare.'),
    faq = replace(faq::text,
      'Setările agenției, echipa, activarea portalurilor, contractele și rapoartele se fac pe site, care funcționează și în browserul telefonului.',
      'Activarea și conectarea portalurilor, abonamentul, rolurile echipei, exporturile din rapoarte și editarea textului unui contract se fac pe site, care funcționează și în browserul telefonului.')::jsonb,
    summary_points = array_replace(summary_points,
      'Setările agenției, echipa, activarea portalurilor, contractele și rapoartele se fac pe site.',
      'Activarea și conectarea portalurilor, abonamentul, rolurile echipei, exporturile din rapoarte și editarea textului unui contract se fac pe site.')
WHERE slug = 'crm-imobiliar-pe-telefon-aplicatia-habitoo-android';