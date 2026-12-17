-- =====================================================================
-- 012: Parol siyosati
--   * Parolni faqat Direktor va CTO o'zgartiradi (xodim o'zi o'zgartira olmaydi)
--   * "Parolni unutdingizmi?" — so'rov → Direktor/CTO tasdiqlaydi → yangi parol
-- Qayta ishga tushirsa ham xavfsiz.
-- =====================================================================

-- 1. Parolni tiklash so'rovlari (faqat server API orqali ishlatiladi)
CREATE TABLE IF NOT EXISTS public.password_reset_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_name TEXT,
  email TEXT NOT NULL,
  note TEXT,
  code_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  temp_password_enc TEXT,
  decided_by UUID,
  decided_by_name TEXT,
  decided_at TIMESTAMPTZ,
  reject_reason TEXT,
  expires_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'password_reset_requests_status_check') THEN
    ALTER TABLE public.password_reset_requests ADD CONSTRAINT password_reset_requests_status_check
      CHECK (status IN ('pending', 'approved', 'rejected', 'completed', 'expired'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS password_reset_requests_email_idx ON public.password_reset_requests (email, created_at DESC);
CREATE INDEX IF NOT EXISTS password_reset_requests_status_idx ON public.password_reset_requests (status, created_at DESC);

-- 2. Parol o'zgartirishga bir martalik ruxsat (server API Direktor/CTO nomidan yozadi)
CREATE TABLE IF NOT EXISTS public.password_change_grants (
  user_id UUID PRIMARY KEY,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS yoqilgan, siyosat yo'q => brauzerdan (anon/authenticated) umuman ko'rinmaydi
ALTER TABLE public.password_reset_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_change_grants ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.password_reset_requests TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.password_change_grants TO service_role;
  END IF;
END $$;

-- 3. Himoya: parol faqat ruxsat (grant) bo'lsa o'zgaradi.
--    Xodim brauzerdan supabase.auth.updateUser({ password }) yoki email orqali
--    "reset password" qilsa ham — rad etiladi.
CREATE OR REPLACE FUNCTION public.guard_password_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.encrypted_password IS DISTINCT FROM OLD.encrypted_password THEN
    IF EXISTS (SELECT 1 FROM public.password_change_grants WHERE user_id = NEW.id AND expires_at > NOW()) THEN
      DELETE FROM public.password_change_grants WHERE user_id = NEW.id;
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Parolni faqat Direktor yoki CTO o''zgartira oladi';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  DROP TRIGGER IF EXISTS guard_password_change_trg ON auth.users;
  CREATE TRIGGER guard_password_change_trg
    BEFORE UPDATE ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.guard_password_change();
EXCEPTION WHEN OTHERS THEN
  -- auth sxemasiga trigger qo'yib bo'lmasa — ilova darajasidagi cheklov baribir ishlaydi
  RAISE NOTICE 'auth.users trigger o''rnatilmadi: %', SQLERRM;
END $$;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- Favqulodda holat: Supabase Dashboard'dan parol o'zgartirish kerak bo'lsa,
-- avval shu qatorni ishga tushiring (2 daqiqa amal qiladi):
--   INSERT INTO public.password_change_grants (user_id, expires_at)
--   SELECT id, NOW() + INTERVAL '2 minutes' FROM auth.users WHERE email = 'user@example.com'
--   ON CONFLICT (user_id) DO UPDATE SET expires_at = EXCLUDED.expires_at;
-- ---------------------------------------------------------------------
