-- =====================================================================
-- 009: Rollar va ruxsatlar + Profil uchun tuzatish (qayta ishga tushirsa bo'ladi)
--
-- Nima qiladi:
--   * roles jadvali va uning barcha ustunlarini tekshiradi / qo'shadi
--   * tizim rollarini (Direktor, CTO, ...) qo'shadi (bor bo'lsa tegmaydi)
--   * profiles.role va employees.role eski ENUM bo'lsa TEXT ga o'tkazadi —
--     aks holda yangi yaratilgan rolni xodimga berib bo'lmaydi
--   * rol ustunidagi eski CHECK cheklovlarni olib tashlaydi (yangi rollar uchun)
--   * profiles.avatar_url va phone ustunlarini qo'shadi (Profil sahifasi uchun)
--   * RLS siyosatlari: hamma o'qiydi, faqat Direktor/CTO yozadi
--
-- Supabase → SQL Editor → shu faylni to'liq joylab RUN bosing.
-- =====================================================================

-- 1. ROLES jadvali -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  permissions TEXT[] NOT NULL DEFAULT '{}',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS permissions TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_system BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

UPDATE public.roles SET name = key WHERE name IS NULL OR btrim(name) = '';
UPDATE public.roles SET permissions = '{}' WHERE permissions IS NULL;
UPDATE public.roles SET is_system = FALSE WHERE is_system IS NULL;
UPDATE public.roles SET created_at = NOW() WHERE created_at IS NULL;

-- 2. Tizim rollari -----------------------------------------------------
INSERT INTO public.roles (key, name, description, permissions, is_system) VALUES
  ('director', 'Direktor', 'Barcha filiallar va bo''limlarga to''liq ruxsat', '{}', TRUE),
  ('cto', 'CTO', 'Barcha filiallar va bo''limlarga to''liq ruxsat', '{}', TRUE),
  ('academic_director', 'Akademik direktor', NULL,
    '{dashboard.view,tasks.view,tasks.manage,salary.view,budget.view,budget.manage,support.view,support.manage,about.view}', TRUE),
  ('academic_manager', 'Akademik menejer', NULL,
    '{dashboard.view,tasks.view,tasks.manage,salary.view,budget.view,budget.manage,support.view,support.manage,about.view}', TRUE),
  ('marketing_manager', 'Marketing menejer', NULL,
    '{dashboard.view,tasks.view,tasks.manage,salary.view,budget.view,budget.manage,support.view,support.manage,about.view}', TRUE),
  ('administrator', 'Administrator', NULL,
    '{dashboard.view,books.view,books.manage,tasks.view,tasks.manage,salary.view,budget.view,budget.manage,support.view,support.manage,about.view}', TRUE),
  ('teacher', 'O''qituvchi', NULL,
    '{dashboard.view,tasks.view,support.view,support.manage,about.view}', TRUE)
ON CONFLICT (key) DO NOTHING;

UPDATE public.roles SET is_system = TRUE
WHERE key IN ('director', 'cto', 'academic_director', 'academic_manager', 'marketing_manager', 'administrator', 'teacher');

-- 3. profiles.role / employees.role -> TEXT, eski CHECK larni olib tashlash
--    Rol ustuniga bog'liq RLS siyosatlari (masalan "Only boss can delete")
--    vaqtincha olib tashlanadi, ustun TEXT qilinadi va siyosatlar qayta yaratiladi.
DO $$
DECLARE
  c RECORD;
  pol RECORD;
  enum_types TEXT[] := '{}';
  q TEXT;
  wc TEXT;
  t TEXT;
  stmt TEXT;
BEGIN
  SELECT COALESCE(array_agg(DISTINCT udt_name), '{}') INTO enum_types
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name IN ('profiles', 'employees')
    AND column_name = 'role' AND data_type = 'USER-DEFINED';

  IF array_length(enum_types, 1) IS NOT NULL THEN
    -- rol ustuniga bog'liq siyosatlarni saqlab qo'yamiz
    CREATE TEMP TABLE IF NOT EXISTS _mx_saved_policies (
      schemaname TEXT, tablename TEXT, policyname TEXT, permissive TEXT,
      roles TEXT[], cmd TEXT, qual TEXT, with_check TEXT
    ) ON COMMIT DROP;

    INSERT INTO _mx_saved_policies
    SELECT DISTINCT p.schemaname, p.tablename, p.policyname, p.permissive,
           p.roles::TEXT[], p.cmd, p.qual, p.with_check
    FROM pg_policies p
    JOIN pg_policy pp ON pp.polname = p.policyname
    JOIN pg_class pc ON pc.oid = pp.polrelid AND pc.relname = p.tablename
    JOIN pg_namespace pn ON pn.oid = pc.relnamespace AND pn.nspname = p.schemaname
    JOIN pg_depend d ON d.classid = 'pg_policy'::regclass AND d.objid = pp.oid
    JOIN pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid
    WHERE d.refobjid IN ('public.profiles'::regclass, 'public.employees'::regclass)
      AND a.attname = 'role';

    FOR pol IN SELECT * FROM _mx_saved_policies LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
    END LOOP;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profiles'
        AND column_name = 'role' AND data_type = 'USER-DEFINED'
    ) THEN
      ALTER TABLE public.profiles ALTER COLUMN role DROP DEFAULT;
      ALTER TABLE public.profiles ALTER COLUMN role TYPE TEXT USING role::TEXT;
      ALTER TABLE public.profiles ALTER COLUMN role SET DEFAULT 'administrator';
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'employees'
        AND column_name = 'role' AND data_type = 'USER-DEFINED'
    ) THEN
      ALTER TABLE public.employees ALTER COLUMN role TYPE TEXT USING role::TEXT;
    END IF;

    -- siyosatlarni qayta yaratamiz ('director'::user_role -> 'director'::text)
    FOR pol IN SELECT * FROM _mx_saved_policies LOOP
      q := pol.qual;
      wc := pol.with_check;
      FOREACH t IN ARRAY enum_types LOOP
        q := regexp_replace(q, '::(public\.)?"?' || t || '"?(\[\])?', '::text\2', 'g');
        wc := regexp_replace(wc, '::(public\.)?"?' || t || '"?(\[\])?', '::text\2', 'g');
      END LOOP;
      stmt := format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s',
        pol.policyname, pol.schemaname, pol.tablename, pol.permissive, pol.cmd,
        (SELECT string_agg(CASE WHEN r = 'public' THEN 'public' ELSE quote_ident(r) END, ', ') FROM unnest(pol.roles) r));
      IF q IS NOT NULL THEN stmt := stmt || ' USING (' || q || ')'; END IF;
      IF wc IS NOT NULL THEN stmt := stmt || ' WITH CHECK (' || wc || ')'; END IF;
      EXECUTE stmt;
    END LOOP;
  END IF;

  -- role ustunidagi "role IN (...)" kabi CHECK cheklovlar yangi rollarni bloklaydi
  FOR c IN
    SELECT con.conname, rel.relname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace ns ON ns.oid = rel.relnamespace
    WHERE ns.nspname = 'public'
      AND rel.relname IN ('profiles', 'employees')
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', c.relname, c.conname);
  END LOOP;
END $$;

-- Profillardagi, lekin roles jadvalida yo'q rollarni qo'shib qo'yamiz
INSERT INTO public.roles (key, name, permissions)
SELECT DISTINCT p.role::TEXT, p.role::TEXT, '{dashboard.view,tasks.view,about.view}'::TEXT[]
FROM public.profiles p
WHERE p.role IS NOT NULL AND btrim(p.role::TEXT) <> ''
  AND NOT EXISTS (SELECT 1 FROM public.roles r WHERE r.key = p.role::TEXT);

-- 4. Profil sahifasi uchun ustunlar ------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT;

-- 5. is_super_admin (RLS uchun) ----------------------------------------
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
  SELECT COALESCE((SELECT role::TEXT IN ('director', 'cto') FROM public.profiles WHERE id = auth.uid()), FALSE);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- 6. RLS ---------------------------------------------------------------
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "roles_select_auth" ON public.roles;
CREATE POLICY "roles_select_auth" ON public.roles
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "roles_write_super" ON public.roles;
CREATE POLICY "roles_write_super" ON public.roles
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- 7. updated_at trigger (funksiya bo'lsa) ------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_updated_at' AND pronamespace = 'public'::regnamespace) THEN
    EXECUTE 'DROP TRIGGER IF EXISTS update_roles_updated_at ON public.roles';
    EXECUTE 'CREATE TRIGGER update_roles_updated_at BEFORE UPDATE ON public.roles
             FOR EACH ROW EXECUTE FUNCTION public.update_updated_at()';
  END IF;
END $$;

-- API sxemani darhol ko'rishi uchun
NOTIFY pgrst, 'reload schema';

-- Tekshirish:
--   SELECT key, name, is_system, array_length(permissions, 1) FROM public.roles ORDER BY created_at;
