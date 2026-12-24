-- NM1: numele aplicației din Google Play devine „Habitoo CRM imobiliar AI”, doar în acest articol.
UPDATE public.blog_posts
SET content = replace(content, '„Habitoo: CRM imobiliar”', '„Habitoo CRM imobiliar AI”'),
    faq = replace(faq::text, '„Habitoo: CRM imobiliar”', '„Habitoo CRM imobiliar AI”')::jsonb
WHERE slug = 'crm-imobiliar-pe-telefon-aplicatia-habitoo-android'
  AND (content LIKE '%„Habitoo: CRM imobiliar”%' OR faq::text LIKE '%„Habitoo: CRM imobiliar”%');