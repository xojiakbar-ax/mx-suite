-- =====================================================================
-- 013: Vazifa muddati eslatmalari (bildirishnomalar)
--   * "Ertaga tugaydi", "Bugun tugaydi", "Muddati o'tdi" — har biri bir marta yuboriladi
--   * Bu jadval qaysi eslatma yuborilganini eslab qoladi (takrorlanmasligi uchun)
-- OLDIN 011_tasks_fines.sql ishga tushirilgan bo'lishi kerak.
-- Qayta ishga tushirsa ham xavfsiz.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.task_reminders (
  task_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  -- muddat uzaytirilsa, yangi muddat uchun eslatma yana yuboriladi
  deadline TEXT NOT NULL DEFAULT '',
  user_id UUID,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (task_id, kind, deadline)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_reminders_kind_check') THEN
    ALTER TABLE public.task_reminders ADD CONSTRAINT task_reminders_kind_check
      CHECK (kind IN ('due_tomorrow', 'due_today', 'overdue'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS task_reminders_sent_at_idx ON public.task_reminders (sent_at);

-- RLS yoqilgan, siyosat yo'q => faqat server (service_role) ishlatadi
ALTER TABLE public.task_reminders ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_reminders TO service_role;
  END IF;
END $$;

-- Vazifani tez topish uchun (muddat bo'yicha eslatmalar)
CREATE INDEX IF NOT EXISTS tasks_deadline_idx ON public.tasks (deadline);

NOTIFY pgrst, 'reload schema';

-- Tekshirish:
-- SELECT * FROM public.task_reminders ORDER BY sent_at DESC LIMIT 20;
