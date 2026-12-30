CREATE TABLE public.user_habi_looks (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  model text CHECK (model IS NULL OR model IN ('cls','cas','blc','rot','pis','ast')),
  color text CHECK (color IS NULL OR color IN ('aur','vio','alb','tur','ver','cor','roz','gri')),
  face text CHECK (face IS NULL OR face IN ('d','l')),
  chosen_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.user_habi_looks IS 'HB2: cum arata Habi pentru fiecare utilizator. Fara rand sau cu valori NULL = Habi standard. Privat: doar utilizatorul isi citeste si scrie randul.';

GRANT SELECT, INSERT, UPDATE ON public.user_habi_looks TO authenticated;
GRANT ALL ON public.user_habi_looks TO service_role;

ALTER TABLE public.user_habi_looks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_habi_looks_select_own" ON public.user_habi_looks
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "user_habi_looks_insert_own" ON public.user_habi_looks
  FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "user_habi_looks_update_own" ON public.user_habi_looks
  FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));