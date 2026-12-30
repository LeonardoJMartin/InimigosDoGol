-- Antes da 0003 a única divulgação era também a mais recente.
UPDATE matches SET last_published = published
WHERE last_published IS NULL AND published IS NOT NULL;
