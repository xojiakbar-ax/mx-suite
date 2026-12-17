# Parol siyosati va "Parolni unutdim" tizimi

## 1. O'rnatish
Supabase → **SQL Editor** → `scripts/012_password_policy.sql` ni to'liq qo'yib **Run** qiling.
Qayta ishga tushirsangiz ham xavfsiz. Netlify'da hech narsa o'zgartirish shart emas — kodni qayta deploy qilsangiz bo'ldi.

## 2. Nima o'zgardi
| Kim | Parolni o'zgartira oladimi? |
|-----|-----------------------------|
| Oddiy xodim (o'qituvchi, menejer va h.k.) | **Yo'q.** Profil sahifasida parol formasi yo'q, faqat "Parolni faqat Direktor yoki CTO o'zgartira oladi" degan izoh turadi |
| Direktor, CTO | **Ha** — o'z parolini Profil'da, boshqa xodimlar parolini **Foydalanuvchilar → ✏️ tahrirlash → Yangi parol** orqali |

"Foydalanuvchilar" huquqi berilgan boshqa xodim ham birovning parolini o'zgartira olmaydi — bu faqat Direktor/CTO da.

Himoya 3 qavatli:
1. **Interfeys** — formalar ko'rinmaydi.
2. **Server (API)** — Direktor/CTO bo'lmasa 403 xato qaytaradi.
3. **Baza (trigger)** — `auth.users` jadvalida parol faqat server bergan bir martalik (2 daqiqalik) ruxsat bilan o'zgaradi. Xodim brauzer konsoli orqali `supabase.auth.updateUser({password})` qilsa ham — rad etiladi.

## 3. "Parolni unutdim" qanday ishlaydi
1. Xodim login sahifasida **"Parolni unutdingizmi?"** ni bosadi, emailini (va xohlasa izoh, masalan telefonini) yozadi.
2. Unga **so'rov kodi** beriladi (masalan `K7MQ-3XPA`). Kod shu brauzerda eslab qolinadi, baribir yozib olishi tavsiya etiladi.
3. Direktor va CTO ga 🔑 bildirishnoma keladi. **Foydalanuvchilar** sahifasining tepasida "Parolni tiklash so'rovlari" kartasi chiqadi:
   - **Yangi parol berish** — parolni o'zingiz yozasiz yoki bo'sh qoldirsangiz avtomatik yaratiladi (10 belgi). Parol sizga bir marta ko'rsatiladi.
   - **Rad etish** — sabab yozasiz (masalan "Shaxsan keling"), xodim uni ko'radi.
4. Xodim "Parolni unutdim" sahifasida **"2. Yangi parolni olish"** bo'limiga email + kodni kiritadi va yangi parolni **faqat bir marta** ko'radi. Shu parol bilan kiradi.
5. Keyin parolni o'zi **o'zgartira olmaydi** — yana kerak bo'lsa, qaytadan so'rov yuboradi.

## 4. Xavfsizlik cheklovlari
- Bir email uchun sutkasiga **3 ta** so'rov; bir IP dan soatiga 10 ta.
- Kutilayotgan so'rov **48 soat**, tasdiqlangan parolni olish **24 soat** amal qiladi.
- Kod 10 marta noto'g'ri kiritilsa — so'rov yopiladi.
- Bazada kod ochiq saqlanmaydi (hash), vaqtinchalik parol shifrlangan (AES-256), xodim olgandan keyin o'chiriladi.
- Mavjud bo'lmagan email kiritilsa ham bir xil javob beriladi — begonalar qaysi email tizimda borligini bila olmaydi.

## 5. Favqulodda holat
Agar Direktor/CTO ning o'zi parolini unutsa — ikkinchisi (CTO yoki Direktor) Foydalanuvchilar sahifasidan yangi parol beradi.
Ikkalasi ham kira olmasa, Supabase dashboard'dan parol o'zgartirish uchun avval SQL Editor'da quyidagini bajaring
(2 daqiqa ichida Authentication → Users → Reset/Update password qiling):

```sql
insert into public.password_change_grants (user_id, expires_at)
select id, now() + interval '2 minutes' from auth.users where email = 'direktor@misol.uz'
on conflict (user_id) do update set expires_at = excluded.expires_at;
```

> Agar biror sabab bilan trigger o'rnatilmasa (SQL natijasida NOTICE chiqsa), interfeys va server cheklovlari baribir ishlaydi,
> lekin bazaviy himoya bo'lmaydi.
