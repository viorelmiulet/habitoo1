-- TX1: descrierea de căutare trebuie să rămână sub 160 de caractere.
UPDATE public.blog_posts
SET seo_description = replace(seo_description,
  'fișa proiectului, unități cu anunț propriu, portaluri alese pentru fiecare ansamblu și stări la zi.',
  'fișa proiectului, unități cu anunț propriu și portaluri alese pentru fiecare ansamblu.')
WHERE slug = 'cum-vinzi-unitatile-unui-ansamblu-rezidential'
  AND seo_description LIKE '%portaluri alese pentru fiecare ansamblu și stări la zi.';