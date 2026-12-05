# MX SUITE — Filiallar, Rollar/Ruxsatlar, Davomat yangilanishi

## 1. O'rnatish (serverda)

1. **Supabase → SQL Editor** ga `scripts/006_branches_roles_permissions.sql` ni to'liq qo'yib **Run** qiling.
   - Skriptni qayta ishga tushirsangiz ham hech narsa buzilmaydi.
   - Mavjud xodimlar, check-inlar, sotuvlar, vazifalar **"Asosiy filial"** ga avtomatik biriktiriladi.
2. `.env` da `SUPABASE_SERVICE_ROLE_KEY` borligiga ishonch hosil qiling (avval ham kerak edi).
3. Kodni almashtiring va qayta build qiling:
   ```bash
   npm install
   npm run build
   npm run start
   ```
   (Yangi paket qo'shilmagan.)

## 2. Nima o'zgardi

### Filiallar — `/dashboard/branches` (faqat Director va CTO)
- Filial qo'shish / tahrirlash / nofaol qilish / o'chirish (xodimi bo'lmasa).
- Har filialga **ish boshlanish vaqti** va **kechikish muhlati** — "kech qoldi" shu bo'yicha hisoblanadi.
- Har filial kartasida: xodimlar soni, bugun kelganlar, kech qolganlar.
- Header'da **filial tanlagich**: Director/CTO "Barcha filiallar" yoki bitta filialni tanlaydi;
  Foydalanuvchilar, Davomat, O'quv anjomlari, Vazifalar, Maosh, Xodimlar shu filial bo'yicha ko'rinadi.
- Oddiy xodim faqat **o'z filiali** ma'lumotlarini ko'radi (serverda ham tekshiriladi).

### Rollar va ruxsatlar — `/dashboard/roles` (faqat Director va CTO)
- **Yangi rol yaratish** (masalan "Qabul menejeri"), nomini o'zgartirish, o'chirish.
- Har bo'lim uchun ikki daraja: **Ko'rish** va **Boshqarish** (qo'shish/tahrirlash/o'chirish).
- Menyu (sidebar) va sahifalar avtomatik shu ruxsatlarga qarab ochiladi/yopiladi.
- Foydalanuvchilar sahifasida 🛡 tugmasi orqali **bitta odamga alohida (shaxsiy) ruxsat** berish mumkin.
- Director va CTO har doim to'liq ruxsatga ega (ularni cheklab bo'lmaydi — tizim qulflanib qolmasligi uchun).

### Foydalanuvchilar — `/admin/users`
- Qidiruv, rol/holat bo'yicha filtr, statistika.
- Yaratishda **rol** (yangi yaratilgan rollar ham) va **filial** tanlanadi.
- Tahrirlash: ism, telefon, parol, rol, filial, faol/bloklangan.
- **Bloklash** — xodim tizimga kira olmaydi, davomat tarixi saqlanadi (o'chirishdan ko'ra tavsiya etiladi).

### Attendance — `/dashboard/attendance`
- **Kunlik holat**: har bir xodim — ✅ vaqtida keldi / ⏰ kech qoldi (necha daqiqa) / ❌ kelmadi,
  kelgan va ketgan vaqti, izohi, rasmi (rasm bosilganda alohida yuklanadi — sahifa tez ishlaydi).
- **Xodimlar bo'yicha (30 kun)**: ish kunlari, vaqtida, kech, kelmagan, o'rtacha kelish vaqti, davomat %,
  oxirgi 14 kun chizig'i. Xodim bosilsa — 30 kunlik kalendar va kunma-kun tarix.
- Standart: **oxirgi 30 kun**. Eski ma'lumotlar bazada saqlanadi — sana tanlab arxivdan ko'rish mumkin (7/30/90 kun).
- "Barcha filiallar" tanlansa — filiallar kesimidagi qisqa statistika.
- Yangi qo'shilgan xodim ishga qo'shilgan kunidan oldin "kelmadi" deb hisoblanmaydi.
- Yakshanba dam olish kuni hisoblanadi (`DAYS_OFF` — `app/dashboard/attendance/page.tsx`).
- Excel eksport (umumiy + kunlik varaq).
- Check-out endi bazaga ham yoziladi.

### O'quv anjomlari — `/dashboard/books`
- **O'quvchi qidiruvi** (ism, familiya, guruh, mahsulot, izoh — bir nechta so'z bilan ham).
- Filtrlar: mahsulot, guruh, davr (bugun/hafta/oy/sana oralig'i), saralash.
- **"O'quvchilar" tabi**: har bir o'quvchi nechta narsa olgani va jami summasi.
- Sahifalash (20 tadan), o'chirishdan oldin tasdiqlash, "Boshqa" mahsulot turi, validatsiya.
- Sotuv filialga biriktiriladi, Excel eksport filtrlangan ro'yxat bo'yicha.

### Xavfsizlik tuzatishlari
- `api/update-user` va `api/delete-user` avval **hech qanday tekshiruvsiz** ishlardi — endi ruxsat talab qilinadi.
- Oddiy xodim brauzer orqali o'z rolini `director` qilib olishi mumkin edi — endi bazadagi trigger bloklaydi.
- Ochiq ro'yxatdan o'tishda (`/auth/sign-up`) Director/CTO tanlab bo'lmaydi.
- Bloklangan akkaunt tizimga kira olmaydi.

## 3. Yangi / o'zgargan fayllar

| Fayl | Nima |
|---|---|
| `scripts/006_branches_roles_permissions.sql` | Migratsiya |
| `lib/permissions.ts` | Bo'limlar va ruxsatlar katalogi |
| `lib/access-store.ts` | Klient: profil, ruxsat, filial tanlovi |
| `lib/supabase/admin.ts` | Server: foydalanuvchi va ruxsatni tekshirish |
| `lib/api-client.ts` | API so'rov yordamchisi |
| `app/api/branches`, `app/api/roles`, `app/api/users`, `app/api/users/permissions`, `app/api/attendance` | Yangi API |
| `app/api/checkin`, `create-user`, `update-user`, `delete-user` | Xavfsizlik + filial |
| `app/dashboard/branches`, `app/dashboard/roles` | Yangi sahifalar |
| `app/dashboard/attendance`, `app/dashboard/books`, `app/admin/users` | Qayta yozildi |
| `components/access/*` | Menyu, filial tanlagich, ruxsat jadvali |
| `components/dashboard/sidebar.tsx`, `mobile-sidebar.tsx`, `header.tsx`, `app/dashboard/layout.tsx` | Ruxsat bo'yicha menyu va sahifa himoyasi |
| `lib/store.ts`, `tasks/page.tsx`, `salary/page.tsx` | Filial bo'yicha filtr (kichik o'zgarish) |
