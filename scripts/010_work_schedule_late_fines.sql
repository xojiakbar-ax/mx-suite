-- =====================================================================
-- 010: Har bir xodimning ish vaqti + kech qolganlik uchun avtomatik jarima
-- (qayta ishga tushirsa bo'ladi)
--
--   * profiles: work_start_time, work_end_time — xodimning shaxsiy ish vaqti
--     (bo'sh bo'lsa filialning ish boshlanish vaqti, u ham bo'lmasa 08:00–18:00)
--   * profiles: late_fine_enabled, late_fine_percent — kech qolsa jarima
--     (faqat Direktor/CTO yoqadi; standart 10%)
--   * check_ins: scheduled_start / scheduled_end — o'sha kungi ish vaqti
--   * late_fines — har bir kech qolish uchun jarima yozuvi (tarix)
--
-- Supabase → SQL Editor → shu faylni to'liq joylab RUN bosing.
-- =====================================================================

-- 1. Xodimning ish vaqti va jarima sozlamasi ----------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS work_start_time TIME,
  ADD COLUMN IF NOT EXISTS work_end_time TIME,
  ADD COLUMN IF NOT EXISTS late_fine_enabled BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS late_fine_percent NUMERIC(5, 2) DEFAULT 10;

UPDATE public.profiles SET late_fine_enabled = FALSE WHERE late_fine_enabled IS NULL;
UPDATE public.profiles SET late_fine_percent = 10 WHERE late_fine_percent IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_late_fine_percent_check') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_late_fine_percent_check CHECK (late_fine_percent >= 0 AND late_fine_percent <= 100);
  END IF;
END $$;

-- 2. Check-in: o'sha kungi ish vaqti ------------------------------------
ALTER TABLE public.check_ins
  ADD COLUMN IF NOT EXISTS late_minutes INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS scheduled_start TIME,
  ADD COLUMN IF NOT EXISTS scheduled_end TIME;

-- 3. Kech qolish jarimalari --------------------------------------------
CREATE TABLE IF NOT EXISTS public.late_fines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_name TEXT,
  branch_id TEXT,
  check_in_id TEXT,
  fine_date DATE NOT NULL,
  month TEXT NOT NULL,                       -- 'YYYY-MM' (maosh oyi)
  scheduled_start TIME,
  check_in_time TIME,
  late_minutes INTEGER NOT NULL DEFAULT 0,
  percent NUMERIC(5, 2) NOT NULL DEFAULT 10, -- oylikning necha foizi
  status TEXT NOT NULL DEFAULT 'active',     -- active | cancelled
  cancel_reason TEXT,
  cancelled_by UUID,
  cancelled_by_name TEXT,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'late_fines_status_check') THEN
    ALTER TABLE public.late_fines ADD CONSTRAINT late_fines_status_check CHECK (status IN ('active', 'cancelled'));
  END IF;
END $$;

-- bir kunga bitta jarima
CREATE UNIQUE INDEX IF NOT EXISTS late_fines_user_date_unique ON public.late_fines(user_id, fine_date);
CREATE INDEX IF NOT EXISTS late_fines_month_idx ON public.late_fines(month);

-- 4. RLS: xodim faqat o'z jarimalarini ko'radi, Direktor/CTO hammasini.
--    Yozish faqat server API orqali (service role).
ALTER TABLE public.late_fines ENABLE ROW LEVEL SECURITY;

-- Ruxsatlar (Supabase odatda o'zi beradi, lekin aniq yozib qo'yamiz)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.late_fines TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT ON public.late_fines TO authenticated;
  END IF;
END $$;

DROP POLICY IF EXISTS "late_fines_select" ON public.late_fines;
CREATE POLICY "late_fines_select" ON public.late_fines
  FOR SELECT USING (
    user_id = auth.uid()
    OR COALESCE((SELECT role::TEXT IN ('director', 'cto') FROM public.profiles WHERE id = auth.uid()), FALSE)
  );

-- 5. Xavfsizlik: xodim brauzerdan o'z ish vaqtini yoki jarimasini o'zgartira olmasin
CREATE OR REPLACE FUNCTION public.guard_work_schedule()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- service role (server API) va SQL editor: auth.uid() = NULL — cheklanmaydi
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  IF COALESCE((SELECT role::TEXT IN ('director', 'cto') FROM public.profiles WHERE id = auth.uid()), FALSE) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.work_start_time := NULL;
    NEW.work_end_time := NULL;
    NEW.late_fine_enabled := FALSE;
    NEW.late_fine_percent := 10;
    RETURN NEW;
  END IF;

  NEW.work_start_time := OLD.work_start_time;
  NEW.work_end_time := OLD.work_end_time;
  NEW.late_fine_enabled := OLD.late_fine_enabled;
  NEW.late_fine_percent := OLD.late_fine_percent;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_work_schedule_trg ON public.profiles;
CREATE TRIGGER guard_work_schedule_trg
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_work_schedule();

-- API sxemani darhol ko'rishi uchun
NOTIFY pgrst, 'reload schema';

-- Tekshirish:
--   SELECT name, work_start_time, work_end_time, late_fine_enabled, late_fine_percent FROM public.profiles;
--   SELECT * FROM public.late_fines ORDER BY fine_date DESC;
