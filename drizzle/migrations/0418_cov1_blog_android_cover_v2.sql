-- COV1: coperta articolului de Android fără pictogramă de persoană, la o adresă nouă (ruta publică servește coperțile ca imutabile).
UPDATE public.blog_posts
SET cover_image_url = $hb$covers/crm-imobiliar-pe-telefon-aplicatia-habitoo-android-v2.webp$hb$
WHERE slug = $hb$crm-imobiliar-pe-telefon-aplicatia-habitoo-android$hb$
  AND cover_image_url = $hb$covers/crm-imobiliar-pe-telefon-aplicatia-habitoo-android.webp$hb$;
