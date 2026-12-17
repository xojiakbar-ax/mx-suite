-- =====================================================================
-- 011: Vazifalar (tasks) — muddat, jarima va 3 oylik saqlash
--
-- OLDIN 010_work_schedule_late_fines.sql ishga tushirilgan bo'lishi kerak
-- (jarimalar o'sha 010 dagi late_fines jadvalida saqlanadi).
-- Qayta ishga tushirsa ham xavfsiz: mavjud ma'lumotlar o'chmaydi.
-- =====================================================================

DO $$
BEGIN
  IF to_regclass('public.late_fines') IS NULL THEN
    RAISE EXCEPTION 'Avval scripts/010_work_schedule_late_fines.sql ni ishga tushiring';
  END IF;
END $$;

-- 1. tasks jadvalidagi kerakli ustunlar (bor bo'lsa — tegilmaydi)
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS deadline DATE,
  ADD COLUMN IF NOT EXISTS progress INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS note TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS tasks_created_at_idx ON public.tasks (created_at DESC);
CREATE INDEX IF NOT EXISTS tasks_assigned_to_idx ON public.tasks (assigned_to);

-- 2. Xodim bo'yicha vazifa jarimasi sozlamasi (faqat Direktor / CTO o'zgartiradi)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS task_fine_enabled BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS task_fine_percent NUMERIC(5,2) DEFAULT 5,
  ADD COLUMN IF NOT EXISTS task_fine_since TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_task_fine_percent_check') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_task_fine_percent_check CHECK (task_fine_percent >= 0 AND task_fine_percent <= 100);
  END IF;
END $$;

-- 3. late_fines endi ikki xil jarimani saqlaydi: 'late' (kech qolish) va 'task' (vazifa muddati)
ALTER TABLE public.late_fines
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'late',
  ADD COLUMN IF NOT EXISTS task_id TEXT,
  ADD COLUMN IF NOT EXISTS task_title TEXT,
  ADD COLUMN IF NOT EXISTS task_deadline TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'late_fines_kind_check') THEN
    ALTER TABLE public.late_fines ADD CONSTRAINT late_fines_kind_check CHECK (kind IN ('late', 'task'));
  END IF;
END $$;

-- kech qolish: kuniga bitta; vazifa: har bir vazifaga bitta
DROP INDEX IF EXISTS public.late_fines_user_date_unique;
CREATE UNIQUE INDEX IF NOT EXISTS late_fines_user_date_late_unique
  ON public.late_fines (user_id, fine_date) WHERE kind = 'late';
CREATE UNIQUE INDEX IF NOT EXISTS late_fines_task_unique
  ON public.late_fines (task_id) WHERE kind = 'task';

-- 4. Vazifa bajarilgan vaqtni avtomatik yozish (muddatda bajarilganini aniqlash uchun)
CREATE OR REPLACE FUNCTION public.tasks_set_completed_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'completed' THEN
    IF TG_OP = 'UPDATE' AND OLD.status = 'completed' THEN
      NEW.completed_at := OLD.completed_at;
    ELSE
      NEW.completed_at := NOW();
    END IF;
  ELSE
    NEW.completed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tasks_set_completed_at_trg ON public.tasks;
CREATE TRIGGER tasks_set_completed_at_trg
  BEFORE INSERT OR UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.tasks_set_completed_at();

-- 5. Himoya: xodim brauzerdan muddatni surib yoki vazifani o'chirib jarimadan qochmasin
CREATE OR REPLACE FUNCTION public.guard_tasks()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- service role (server API) va SQL editor — cheklanmaydi
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF COALESCE((SELECT role::TEXT IN ('director', 'cto') FROM public.profiles WHERE id = auth.uid()), FALSE) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Vazifani faqat Direktor yoki CTO o''chira oladi';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.assigned_to := auth.uid();
    NEW.assigned_by := auth.uid();
    NEW.is_locked := FALSE;
    RETURN NEW;
  END IF;

  NEW.deadline := OLD.deadline;
  NEW.assigned_to := OLD.assigned_to;
  NEW.assigned_by := OLD.assigned_by;
  NEW.is_locked := OLD.is_locked;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_tasks_trg ON public.tasks;
CREATE TRIGGER guard_tasks_trg
  BEFORE INSERT OR UPDATE OR DELETE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.guard_tasks();

CREATE OR REPLACE FUNCTION public.guard_task_fine_settings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  IF COALESCE((SELECT role::TEXT IN ('director', 'cto') FROM public.profiles WHERE id = auth.uid()), FALSE) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.task_fine_enabled := FALSE;
    NEW.task_fine_percent := 5;
    NEW.task_fine_since := NULL;
    RETURN NEW;
  END IF;

  NEW.task_fine_enabled := OLD.task_fine_enabled;
  NEW.task_fine_percent := OLD.task_fine_percent;
  NEW.task_fine_since := OLD.task_fine_since;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_task_fine_settings_trg ON public.profiles;
CREATE TRIGGER guard_task_fine_settings_trg
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_task_fine_settings();

-- 6. Ruxsatlar
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.tasks TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.late_fines TO service_role;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

-- Tekshirish:
--   SELECT name, task_fine_enabled, task_fine_percent FROM public.profiles;
--   SELECT kind, user_name, task_title, fine_date, percent, status FROM public.late_fines ORDER BY created_at DESC;
