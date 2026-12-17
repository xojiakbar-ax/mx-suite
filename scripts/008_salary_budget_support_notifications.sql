-- =====================================================================
-- 008: MAOSH + AVANS (BYUDJET) + QO'LLAB-QUVVATLASH + BILDIRISHNOMALAR
-- ---------------------------------------------------------------------
-- Supabase > SQL Editor ga to'liq qo'yib, bir marta Run qiling.
-- (006 skripti avval ishga tushirilgan bo'lishi kerak.)
-- Skript xavfsiz: qayta ishga tushirilsa ham hech narsa buzilmaydi,
-- mavjud ma'lumotlar o'chmaydi.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Director / CTO tekshiruvi (006 da ham bor — bu yerda zaxira sifatida)
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
  SELECT COALESCE((SELECT role::TEXT IN ('director', 'cto') FROM public.profiles WHERE id = auth.uid()), FALSE);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- ---------------------------------------------------------------------
-- 1. MAOSHLAR (har bir xodim uchun har oy bitta yozuv)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.salaries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_name TEXT,
  role TEXT,
  branch_id TEXT,
  month TEXT NOT NULL,                        -- 'YYYY-MM'
  base_salary NUMERIC(14, 2) NOT NULL DEFAULT 0,
  kpi_bonus NUMERIC(14, 2) NOT NULL DEFAULT 0,
  bonus NUMERIC(14, 2) NOT NULL DEFAULT 0,
  penalty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  paid_at TIMESTAMPTZ,
  created_by UUID,
  created_by_name TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS salaries_user_month_unique ON public.salaries (user_id, month);
CREATE INDEX IF NOT EXISTS salaries_month_idx ON public.salaries (month);
CREATE INDEX IF NOT EXISTS salaries_branch_idx ON public.salaries (branch_id);

ALTER TABLE public.salaries ENABLE ROW LEVEL SECURITY;

-- Xodim faqat o'z maoshini ko'radi, Director/CTO — hammanikini.
-- Yozish faqat server API orqali (service role) bajariladi.
DROP POLICY IF EXISTS "salaries_select" ON public.salaries;
CREATE POLICY "salaries_select" ON public.salaries
  FOR SELECT USING (auth.uid() = user_id OR public.is_super_admin());

DROP POLICY IF EXISTS "salaries_write_super" ON public.salaries;
CREATE POLICY "salaries_write_super" ON public.salaries
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP TRIGGER IF EXISTS update_salaries_updated_at ON public.salaries;
CREATE TRIGGER update_salaries_updated_at BEFORE UPDATE ON public.salaries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ---------------------------------------------------------------------
-- 2. AVANS SO'ROVLARI (budget_requests)
-- Bazadagi jadval boshqacha bo'lsa ham ishlaydi: yetishmayotgan ustunlar qo'shiladi
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.budget_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.budget_requests
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS user_name TEXT,
  ADD COLUMN IF NOT EXISTS amount NUMERIC(14, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS note TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS approved_by UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.budget_requests ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.budget_requests
  ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'advance',
  ADD COLUMN IF NOT EXISTS reason TEXT,
  ADD COLUMN IF NOT EXISTS month TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID,
  ADD COLUMN IF NOT EXISTS reviewed_by_name TEXT,
  ADD COLUMN IF NOT EXISTS review_note TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS user_role TEXT;

-- 006 ishga tushmagan bo'lsa ham filial ustuni bo'lsin
ALTER TABLE public.budget_requests ADD COLUMN IF NOT EXISTS branch_id TEXT;

-- Eski yozuvlar uchun oy va sababni to'ldirish
UPDATE public.budget_requests
SET month = to_char(created_at AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM')
WHERE month IS NULL;

UPDATE public.budget_requests SET reason = note WHERE reason IS NULL AND note IS NOT NULL;
UPDATE public.budget_requests SET type = 'advance' WHERE type IS NULL;

-- status: 'cancelled' (xodim o'zi bekor qildi) qo'shildi
ALTER TABLE public.budget_requests DROP CONSTRAINT IF EXISTS budget_requests_status_check;
UPDATE public.budget_requests SET status = 'pending'
WHERE status IS NULL OR status NOT IN ('pending', 'approved', 'rejected', 'cancelled');
ALTER TABLE public.budget_requests
  ADD CONSTRAINT budget_requests_status_check CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled'));

CREATE INDEX IF NOT EXISTS budget_requests_user_month_idx ON public.budget_requests (user_id, month);
CREATE INDEX IF NOT EXISTS budget_requests_status_idx ON public.budget_requests (status);

-- ---------------------------------------------------------------------
-- 3. QO'LLAB-QUVVATLASH (support_tickets)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS user_name TEXT,
  ADD COLUMN IF NOT EXISTS subject TEXT,
  ADD COLUMN IF NOT EXISTS message TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'open',
  ADD COLUMN IF NOT EXISTS priority TEXT DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS attachments TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS replies JSONB DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS handled_by UUID,
  ADD COLUMN IF NOT EXISTS handled_by_name TEXT,
  ADD COLUMN IF NOT EXISTS user_role TEXT;

ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS branch_id TEXT;

UPDATE public.support_tickets SET replies = '[]'::JSONB WHERE replies IS NULL;

-- Eski sahifa 'pending' yozardi — bazadagi cheklov uni rad etardi
ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_status_check;
UPDATE public.support_tickets SET status = 'resolved' WHERE status IN ('done', 'completed', 'solved');
UPDATE public.support_tickets SET status = 'in_progress' WHERE status IN ('working', 'progress', 'in-progress');
UPDATE public.support_tickets SET status = 'open'
WHERE status IS NULL OR status NOT IN ('open', 'in_progress', 'resolved', 'closed');
ALTER TABLE public.support_tickets
  ADD CONSTRAINT support_tickets_status_check CHECK (status IN ('open', 'in_progress', 'resolved', 'closed'));

ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_priority_check;
UPDATE public.support_tickets SET priority = 'medium'
WHERE priority IS NULL OR priority NOT IN ('low', 'medium', 'high', 'urgent');
ALTER TABLE public.support_tickets
  ADD CONSTRAINT support_tickets_priority_check CHECK (priority IN ('low', 'medium', 'high', 'urgent'));

CREATE INDEX IF NOT EXISTS support_tickets_user_idx ON public.support_tickets (user_id);
CREATE INDEX IF NOT EXISTS support_tickets_status_idx ON public.support_tickets (status);

-- Rasm uchun storage bucket (ochiq o'qish)
INSERT INTO storage.buckets (id, name, public)
VALUES ('support', 'support', TRUE)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- 4. BILDIRISHNOMALAR
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS title TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS message TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS link TEXT,
  ADD COLUMN IF NOT EXISTS image TEXT,
  ADD COLUMN IF NOT EXISTS read BOOLEAN DEFAULT FALSE;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
UPDATE public.notifications SET type = 'system'
WHERE type IS NULL OR type NOT IN ('budget', 'task', 'support', 'reminder', 'system', 'checkin', 'salary');
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('budget', 'task', 'support', 'reminder', 'system', 'checkin', 'salary'));

CREATE INDEX IF NOT EXISTS notifications_user_created_idx ON public.notifications (user_id, created_at DESC);

-- Faqat o'z bildirishnomalari (avval user_id IS NULL bo'lganlar hammaga ko'rinardi)
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own" ON public.notifications
  FOR SELECT USING (auth.uid() = user_id);

-- Realtime (yangi bildirishnoma darhol chiqishi uchun)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- Supabase API sxemasini yangilash
NOTIFY pgrst, 'reload schema';

-- Tekshirish:
--   SELECT * FROM public.salaries ORDER BY month DESC;
--   SELECT user_name, amount, reason, status, month FROM public.budget_requests ORDER BY created_at DESC;
--   SELECT subject, status, jsonb_array_length(replies) FROM public.support_tickets;
