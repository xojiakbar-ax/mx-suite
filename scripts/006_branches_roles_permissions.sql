-- =====================================================================
-- 006: FILIALLAR + DINAMIK ROLLAR + RUXSATLAR + FILIAL BO'YICHA DAVOMAT
-- ---------------------------------------------------------------------
-- Supabase > SQL Editor ga to'liq qo'yib, bir marta ishga tushiring.
-- Skript xavfsiz: qayta ishga tushirilsa ham hech narsa buzilmaydi
-- (IF NOT EXISTS / ON CONFLICT ishlatilgan). Mavjud ma'lumotlar o'chmaydi.
-- Barcha eski xodimlar, check-inlar va sotuvlar "Asosiy filial"ga biriktiriladi.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------
-- 1. FILIALLAR
-- Bazada "branches" jadvali avvaldan bo'lsa ham ishlaydi: yetishmayotgan
-- ustunlar qo'shiladi, mavjud filiallar o'chmaydi.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.branches (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL
);

ALTER TABLE public.branches
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS work_start_time TIME DEFAULT '08:00',   -- shu vaqtdan keyin kelsa "kech qoldi"
  ADD COLUMN IF NOT EXISTS late_grace_minutes INTEGER DEFAULT 0,   -- necha daqiqa kechikishga ruxsat
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS is_main BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

UPDATE public.branches SET work_start_time = '08:00' WHERE work_start_time IS NULL;
UPDATE public.branches SET late_grace_minutes = 0 WHERE late_grace_minutes IS NULL;
UPDATE public.branches SET is_active = TRUE WHERE is_active IS NULL;
UPDATE public.branches SET is_main = FALSE WHERE is_main IS NULL;
UPDATE public.branches SET created_at = NOW() WHERE created_at IS NULL;
UPDATE public.branches SET name = 'Filial' WHERE name IS NULL OR name = '';

-- Asosiy filial: mavjud filiallardan eng birinchisi, bo'lmasa yangisi yaratiladi
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.branches WHERE is_main) THEN
    IF EXISTS (SELECT 1 FROM public.branches) THEN
      UPDATE public.branches SET is_main = TRUE
      WHERE id = (SELECT id FROM public.branches ORDER BY created_at NULLS LAST, id::TEXT LIMIT 1);
    ELSE
      INSERT INTO public.branches (name, is_main) VALUES ('Asosiy filial', TRUE);
    END IF;
  END IF;
END $$;

-- Faqat bitta "asosiy" filial bo'lishi mumkin
CREATE UNIQUE INDEX IF NOT EXISTS branches_single_main ON public.branches (is_main) WHERE is_main;

-- Yordamchi: jadvalga branch_id ustunini branches.id bilan bir xil turda qo'shish
CREATE OR REPLACE FUNCTION public._mx_add_branch_column(tbl TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  id_type TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = tbl) THEN
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'branch_id') THEN
    RETURN;
  END IF;
  SELECT format_type(a.atttypid, a.atttypmod) INTO id_type
  FROM pg_attribute a WHERE a.attrelid = 'public.branches'::regclass AND a.attname = 'id';
  BEGIN
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN branch_id %s REFERENCES public.branches(id) ON DELETE SET NULL', tbl, id_type);
  EXCEPTION WHEN OTHERS THEN
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS branch_id %s', tbl, id_type);
  END;
  EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (branch_id)', tbl || '_branch_idx', tbl);
END;
$$;

-- ---------------------------------------------------------------------
-- 2. ROLLAR (endi rolni paneldan yaratish mumkin)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles (
  key TEXT PRIMARY KEY,                       -- masalan: 'administrator', 'reception'
  name TEXT NOT NULL,                         -- ko'rinadigan nomi
  description TEXT,
  permissions TEXT[] NOT NULL DEFAULT '{}',   -- masalan: {'tasks.view','books.manage'}
  is_system BOOLEAN NOT NULL DEFAULT FALSE,   -- tizim rollari o'chirilmaydi
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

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

-- ---------------------------------------------------------------------
-- 3. PROFILES: role -> TEXT (yangi rollar uchun), branch_id, shaxsiy ruxsatlar
-- ---------------------------------------------------------------------
DO $$
BEGIN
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
END $$;

SELECT public._mx_add_branch_column('profiles');

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS custom_permissions TEXT[],      -- NULL = rol ruxsatlari ishlatiladi
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;

-- Eski profillardagi rollar roles jadvalida bo'lmasa qo'shib qo'yamiz
INSERT INTO public.roles (key, name, permissions)
SELECT DISTINCT p.role, p.role, '{dashboard.view,tasks.view,about.view}'::TEXT[]
FROM public.profiles p
WHERE p.role IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.roles r WHERE r.key = p.role);

UPDATE public.profiles
SET branch_id = (SELECT id FROM public.branches WHERE is_main LIMIT 1)
WHERE branch_id IS NULL;

CREATE INDEX IF NOT EXISTS profiles_branch_idx ON public.profiles (branch_id);

-- ---------------------------------------------------------------------
-- 4. BOSHQA JADVALLARGA branch_id (faqat mavjud jadvallarga)
-- ---------------------------------------------------------------------
SELECT public._mx_add_branch_column(t)
FROM unnest(ARRAY['check_ins', 'employees', 'student_shop_sales', 'tasks', 'budget_requests', 'support_tickets']) AS t;

DO $$
DECLARE
  t TEXT;
  has_col BOOLEAN;
BEGIN
  -- check_ins: foydalanuvchining filialidan, bo'lmasa asosiy filial
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'check_ins' AND column_name = 'branch_id') THEN
    UPDATE public.check_ins c SET branch_id = p.branch_id
    FROM public.profiles p WHERE c.user_id = p.id AND c.branch_id IS NULL AND p.branch_id IS NOT NULL;
  END IF;

  -- employees: profile orqali (profile_id ustuni bo'lsa)
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'employees' AND column_name = 'profile_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'employees' AND column_name = 'branch_id') THEN
    UPDATE public.employees e SET branch_id = p.branch_id
    FROM public.profiles p WHERE e.profile_id = p.id AND e.branch_id IS NULL AND p.branch_id IS NOT NULL;
  END IF;

  -- qolgan bo'sh yozuvlar — asosiy filialga
  FOREACH t IN ARRAY ARRAY['check_ins', 'employees', 'student_shop_sales', 'tasks']
  LOOP
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = t AND column_name = 'branch_id') INTO has_col;
    IF has_col THEN
      EXECUTE format('UPDATE public.%I SET branch_id = (SELECT id FROM public.branches WHERE is_main LIMIT 1) WHERE branch_id IS NULL', t);
    END IF;
  END LOOP;
END $$;

-- check_ins uchun qo'shimcha ustunlar (agar eski bazada bo'lmasa)
ALTER TABLE public.check_ins
  ADD COLUMN IF NOT EXISTS user_name TEXT,
  ADD COLUMN IF NOT EXISTS caption TEXT,
  ADD COLUMN IF NOT EXISTS late_minutes INTEGER DEFAULT 0;

CREATE INDEX IF NOT EXISTS check_ins_branch_date_idx ON public.check_ins (branch_id, check_in_date DESC);
CREATE INDEX IF NOT EXISTS check_ins_user_date_idx ON public.check_ins (user_id, check_in_date DESC);

-- ---------------------------------------------------------------------
-- 5. RLS YORDAMCHI FUNKSIYALAR (yangi rollar enum'ni buzmasin)
-- ---------------------------------------------------------------------
-- get_user_role() eski siyosatlar uchun qoldiriladi: tizim rollari uchun
-- avvalgidek ishlaydi, yangi (custom) rollar uchun NULL qaytaradi.
DO $outer$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    EXECUTE $f$
      CREATE OR REPLACE FUNCTION public.get_user_role()
      RETURNS user_role AS $body$
      DECLARE
        r TEXT;
      BEGIN
        SELECT role::TEXT INTO r FROM public.profiles WHERE id = auth.uid();
        IF r IN ('director', 'cto', 'academic_director', 'academic_manager', 'marketing_manager', 'administrator', 'teacher') THEN
          RETURN r::user_role;
        END IF;
        RETURN NULL;
      END;
      $body$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;
    $f$;
  END IF;
END $outer$;

CREATE OR REPLACE FUNCTION public.current_role_key()
RETURNS TEXT AS $$
  SELECT role::TEXT FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

DROP FUNCTION IF EXISTS public.current_branch_id();
CREATE OR REPLACE FUNCTION public.current_branch_id()
RETURNS TEXT AS $$
  SELECT branch_id::TEXT FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
  SELECT COALESCE((SELECT role::TEXT IN ('director', 'cto') FROM public.profiles WHERE id = auth.uid()), FALSE);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Yangi user yaratilganda profil (role endi TEXT, branch_id metadata'dan)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Xavfsizlik: ochiq ro'yxatdan o'tishda director/cto bo'lib bo'lmaydi.
  -- (Panel orqali yaratilganda server API rolni keyin to'g'ri qo'yadi.)
  INSERT INTO public.profiles (id, name, phone, email, role, branch_id)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'name', NEW.email),
    NEW.raw_user_meta_data ->> 'phone',
    NEW.email,
    CASE
      WHEN COALESCE(NEW.raw_user_meta_data ->> 'role', '') IN ('director', 'cto', '') THEN 'administrator'
      ELSE NEW.raw_user_meta_data ->> 'role'
    END,
    COALESCE(
      (SELECT b.id FROM public.branches b WHERE b.id::TEXT = NULLIF(NEW.raw_user_meta_data ->> 'branch_id', '') LIMIT 1),
      (SELECT b.id FROM public.branches b WHERE b.is_main LIMIT 1)
    )
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------
-- 6. RLS: branches va roles
-- (Yozish amallari server API orqali service role bilan bajariladi)
-- ---------------------------------------------------------------------
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "branches_select_auth" ON public.branches;
CREATE POLICY "branches_select_auth" ON public.branches
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "branches_write_super" ON public.branches;
CREATE POLICY "branches_write_super" ON public.branches
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "roles_select_auth" ON public.roles;
CREATE POLICY "roles_select_auth" ON public.roles
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "roles_write_super" ON public.roles;
CREATE POLICY "roles_write_super" ON public.roles
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- updated_at triggerlari
DROP TRIGGER IF EXISTS update_branches_updated_at ON public.branches;
CREATE TRIGGER update_branches_updated_at BEFORE UPDATE ON public.branches
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS update_roles_updated_at ON public.roles;
CREATE TRIGGER update_roles_updated_at BEFORE UPDATE ON public.roles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ---------------------------------------------------------------------
-- 7. XAVFSIZLIK: xodim o'z rolini / filialini / ruxsatlarini o'zgartira olmasin
-- (avval "profiles_update_own" siyosati orqali brauzerdan role='director'
--  qilib olish mumkin edi)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_profile_privileges()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- service role (server API) va SQL editor: auth.uid() = NULL — cheklanmaydi
  IF auth.uid() IS NULL OR public.is_super_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.role IN ('director', 'cto') THEN
      NEW.role := 'administrator';
    END IF;
    NEW.custom_permissions := NULL;
    NEW.is_active := TRUE;
    RETURN NEW;
  END IF;

  NEW.role := OLD.role;
  NEW.branch_id := OLD.branch_id;
  NEW.custom_permissions := OLD.custom_permissions;
  NEW.is_active := OLD.is_active;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_profile_privileges_trg ON public.profiles;
CREATE TRIGGER guard_profile_privileges_trg
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privileges();

-- Tayyor. Tekshirish:
--   SELECT * FROM public.branches;
--   SELECT key, name, permissions FROM public.roles;
--   SELECT name, role, branch_id FROM public.profiles;

-- Supabase API sxemasini yangilash
NOTIFY pgrst, 'reload schema';
