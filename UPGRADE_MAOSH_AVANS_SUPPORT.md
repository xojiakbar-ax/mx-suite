# MX SUITE — Maosh, Avans (Byudjet), Qo'llab-quvvatlash va Bildirishnomalar

## 1. O'rnatish (BIR MARTA)

1. **Supabase → SQL Editor** ga `scripts/008_salary_budget_support_notifications.sql` ni to'liq qo'yib **Run** qiling.
   - 006 skripti avval ishga tushirilgan bo'lishi kerak (filial/rollar).
   - Skriptni qayta ishga tushirsangiz ham hech narsa buzilmaydi, mavjud ma'lumotlar o'chmaydi.
2. Kodni almashtiring va qayta build qiling:
   ```bash
   npm install
   npm run build
   npm run start
   ```
   (Yangi paket qo'shilmagan. `.env.local` dagi 3 ta kalit avvalgidek kerak — ayniqsa `SUPABASE_SERVICE_ROLE_KEY`.)

## 2. Maosh — `/dashboard/salary`

**Director va CTO:**
- Oy tanlanadi (◀ ▶ yoki kalendar). Har xodimga oylik belgilanadi: **oklad + KPI bonus + bonus − jarima**.
- **Tasdiqlangan avanslar avtomatik ushlab qolinadi** → "Qo'lga" summasi.
- "Maoshi belgilanmagan xodimlar" ro'yxati — bir tugma bilan belgilash.
- "O'tgan oydan" — o'tgan oy okladlarini yangi oyga ko'chiradi (bonus/jarima 0).
- "To'landi" belgisi — to'langan maoshni o'zgartirib/o'chirib bo'lmaydi (avval qaytarish kerak).
- Director/CTO hammaning maoshini ko'radi, **o'zinikini ham** ("Mening maoshim" kartasi).
- Belgilanganda / o'zgarganda / to'langanda xodimga **bildirishnoma** boradi.

**Oddiy xodim:** faqat **o'z maoshini** ko'radi (joriy oy + tarix). Bu serverda tekshiriladi —
boshqa birovning maoshini hech qanday yo'l bilan ola olmaydi (bazada ham RLS).

## 3. Byudjet (avans) — `/dashboard/budget`

- Har bir xodim **oyiga jami 600 000 so'mgacha** avans so'raydi (summa + **nima uchun kerakligi** majburiy).
  Kutilayotgan + tasdiqlangan so'rovlar limitga kiradi; rad etilgan/bekor qilingani limitni qaytaradi.
- So'rov yuborilishi bilan **Director va CTO ga bildirishnoma** keladi: kim, qancha, nima uchun.
- Director/CTO "Kutilayotgan" bo'limida **Roziman** yoki **Rad etish** (sababi bilan) qiladi.
  - Bir so'rovni faqat bir marta ko'rib chiqish mumkin (ikkinchi rahbarga "allaqachon ko'rib chiqilgan" chiqadi).
  - O'z so'rovini o'zi tasdiqlay olmaydi — boshqa rahbar (CTO ↔ Director) ko'rib chiqadi.
- Natija xodimga bildirishnoma bo'lib boradi. Tasdiqlangan avans shu oy maoshidan ushlab qolinadi.
- Xodim kutilayotgan so'rovini bekor qilishi mumkin.
- Limit: `lib/finance.ts` → `ADVANCE_MONTHLY_LIMIT`.

## 4. Qo'llab-quvvatlash — `/dashboard/support`

- Xodim muammo yuboradi: nomi, turi, muhimligi, batafsil, rasm (kamera/galereya, avtomatik kichraytiriladi).
- Director/CTO ga darhol bildirishnoma (shoshilinch bo'lsa 🚨).
- Holatlar: **Yangi → Ishlanmoqda → Hal qilindi → Yopilgan**. Rahbar javob yozsa avtomatik "Ishlanmoqda".
- Suhbat (javoblar) — xodim ham, rahbar ham yozadi; har javobda qarshi tomonga bildirishnoma.
- Xodim: o'z muammolarini ko'radi, yopadi yoki "hal bo'lmadi" deb qayta ochadi.
- Avval bazada `status='pending'` cheklov tufayli muammo umuman saqlanmasdi — tuzatildi.

## 5. Bildirishnomalar (header'dagi 🔔)

- Haqiqiy bazadan: o'qilmaganlar soni (qizil belgi), bosilsa tegishli sahifaga o'tadi.
- Yangi bildirishnoma kelganda ekranda xabar (toast) chiqadi. Realtime + har 30 soniyada yangilanadi.
- "O'qildi", bittasini o'chirish, o'qilganlarni tozalash.
- Sozlamalarda bildirishnomalar o'chirilsa — toast chiqmaydi (🔔 ro'yxati ishlayveradi).

## 6. Ruxsatlar

Maosh (o'zinikini ko'rish), avans so'rash va qo'llab-quvvatlash **har bir xodimga doim ochiq**
(rollar sahifasida belgilangan va o'chirib bo'lmaydigan ko'rinadi). Maosh belgilash, avans tasdiqlash,
muammo holatini o'zgartirish — faqat **Director va CTO**.

## 7. O'zgargan / yangi fayllar

| Fayl | Nima |
|---|---|
| `scripts/008_salary_budget_support_notifications.sql` | Migratsiya (salaries jadvali, yangi ustunlar, RLS, realtime) |
| `app/api/salaries/route.ts` | Yangi: maosh API |
| `app/api/budget-requests/route.ts` | Qayta yozildi: avans so'rash / tasdiqlash / bekor qilish |
| `app/api/support-tickets/route.ts` | Qayta yozildi: muammo, javob, holat, rasm |
| `app/api/notifications/route.ts` | Qayta yozildi: o'qish, o'qildi, o'chirish |
| `app/dashboard/salary/page.tsx`, `budget/page.tsx`, `support/page.tsx` | Qayta yozildi |
| `components/dashboard/notification-bell.tsx` | Yangi: 🔔 bildirishnomalar |
| `components/dashboard/header.tsx` | Faqat 🔔 qismi almashtirildi |
| `components/finance/money-input.tsx` | Summa kiritish maydoni |
| `lib/finance.ts`, `lib/notify.ts`, `lib/notifications-client.ts` | Yordamchilar |
| `lib/permissions.ts`, `components/access/permission-matrix.tsx` | Maosh/avans/support har kimga ochiq |
