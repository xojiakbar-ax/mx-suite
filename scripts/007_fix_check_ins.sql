-- =====================================================================
-- 007: check_ins jadvaliga yetishmayotgan ustunlarni qo'shish
-- ("column check_ins.late_minutes does not exist" xatosi uchun)
-- Xavfsiz: qayta ishga tushirsa ham bo'ladi.
-- =====================================================================

ALTER TABLE public.check_ins
  ADD COLUMN IF NOT EXISTS user_name TEXT,
  ADD COLUMN IF NOT EXISTS caption TEXT,
  ADD COLUMN IF NOT EXISTS late_minutes INTEGER DEFAULT 0;

-- branch_id ustunini 006 skripti qo'shadi (uni ham ishga tushiring)

-- Eski kech qolishlar uchun daqiqani hisoblab qo'yish (08:00 dan)
UPDATE public.check_ins
SET late_minutes = GREATEST(0, EXTRACT(EPOCH FROM (check_in_time::time - TIME '08:00')) / 60)::INT
WHERE is_late = TRUE AND COALESCE(late_minutes, 0) = 0 AND check_in_time IS NOT NULL;

CREATE INDEX IF NOT EXISTS check_ins_user_date_idx ON public.check_ins (user_id, check_in_date DESC);

-- Supabase API ga yangi ustunlarni darhol ko'rsatish
NOTIFY pgrst, 'reload schema';

-- Tekshirish:
-- SELECT column_name FROM information_schema.columns WHERE table_name = 'check_ins';
