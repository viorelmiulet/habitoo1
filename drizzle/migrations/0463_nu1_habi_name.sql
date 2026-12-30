ALTER TABLE public.user_habi_looks
  ADD COLUMN name text
  CONSTRAINT user_habi_looks_name_check CHECK (
    name IS NULL
    OR (
      char_length(name) BETWEEN 2 AND 16
      AND name = btrim(name)
      AND name ~ '^[[:alpha:]][[:alpha:] -]*$'
    )
  );

COMMENT ON COLUMN public.user_habi_looks.name IS 'NU1: numele ales de utilizator pentru asistent. NULL = Habi. 2-16 caractere, doar litere, spatiu sau cratima, prima fiind litera.';