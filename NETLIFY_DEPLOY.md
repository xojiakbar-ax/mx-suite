# Netlify'ga joylash (deploy)

Loyiha Netlify uchun tayyorlangan: `netlify.toml` bor, Node 22 tanlangan, Next.js avtomatik aniqlanadi.

## 1. Avval bazani tayyorlang
Supabase → SQL Editor'da migratsiyalar ishga tushirilgan bo'lsin: 006, 008, 009, 010, 011, 012, 013 (`README_ISHGA_TUSHIRISH.md` ga qarang).

## 2. Saytni ulash
**Variant A — GitHub orqali (tavsiya):**
1. Loyihani GitHub repozitoriyga yuklang. `.env.local` fayli `.gitignore` tufayli yuklanmaydi — bu to'g'ri.
2. Netlify → **Add new project → Import an existing project → GitHub** → repozitoriyni tanlang.
3. Build sozlamalari `netlify.toml` dan avtomatik olinadi. Hech narsani o'zgartirmang.

**Variant B — Netlify CLI:**
```
npm i -g netlify-cli
netlify login
netlify init
netlify deploy --build --prod
```

## 3. Environment variables (ENG MUHIMI — birinchi deploy'dan OLDIN)
Netlify → **Site configuration → Environment variables** → quyidagi 3 tasini qo'shing (Supabase → Project Settings → API):

| Nomi | Qiymati | Izoh |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://xxxx.supabase.co` | ochiq |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / public key | ochiq |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key | **MAXFIY** — "Contains secret values" ni belgilang |

- Scopes: **All scopes** (Builds + Functions + Runtime).
- `NEXT_PUBLIC_...` qiymatlari build paytida saytga yoziladi. Ularni qo'shganingizdan yoki o'zgartirganingizdan keyin
  **Deploys → Trigger deploy → Clear cache and deploy site** qiling.
- Kalitlarsiz ham build yiqilmaydi, lekin sayt Supabase'ga ulana olmaydi (brauzer konsolida aniq xabar chiqadi).

## 4. Supabase'da sayt manzilini ruxsat etish
Supabase → **Authentication → URL Configuration**:
- **Site URL**: `https://SIZNING-SAYT.netlify.app` (yoki o'z domeningiz)
- **Redirect URLs**: shu manzilni qo'shing.

## 5. Tekshirish
- `https://SIZNING-SAYT.netlify.app/auth/login` ochilishi, login qilib Dashboard'ga kirish.
- Vazifalar, Maosh, Davomat sahifalari ishlashi.

## Oldi olingan xatolar
- **Ikki xil lock fayl** (`package-lock.json` + `pnpm-lock.yaml`): Netlify pnpm'ni tanlab, boshqa versiyalarni o'rnatishi mumkin edi. Faqat `package-lock.json` qoldirildi.
- **Kalitlarsiz build yiqilardi** ("URL and API key are required"). Endi yiqilmaydi.
- **Middleware**: kalitlar bo'lmasa hamma sahifa 500 xato bermaydi.
- **Vercel Analytics** Netlify'da 404 xato berardi. Endi faqat Vercel'da yoqiladi.
- **Secrets scanning**: ochiq (`NEXT_PUBLIC_`) kalitlar build'ni to'xtatmasligi uchun `netlify.toml` da istisno qilingan. Maxfiy `service_role` kaliti brauzer kodiga tushmaydi (tekshirilgan).
- `.gitignore` tuzatildi: `.env` fayllari GitHub'ga chiqmaydi.
