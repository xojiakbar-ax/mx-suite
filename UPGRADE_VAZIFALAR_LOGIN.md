# Vazifalar (tasks), vazifa jarimasi va login xavfsizligi

## 1. Bazani yangilash (bir marta)
Supabase → **SQL Editor** → avval `scripts/010_work_schedule_late_fines.sql` ishga tushirilgan bo'lishi kerak.
So'ng `scripts/011_tasks_fines.sql` ni to'liq qo'yib **Run** qiling. Qayta ishga tushirsa ham xavfsiz.

## 2. Vazifalar sahifasi
- **Har bir xodim** o'z vazifasini qo'shadi: nomi, izohi va **muddati** (sana). Muddat majburiy, o'tgan sana bo'lmaydi.
  - Xodim boshqa odamga vazifa bera olmaydi.
  - Xodim muddatni keyin o'zgartira olmaydi va vazifani o'chira olmaydi.
- Xodim vazifani **Boshlash**, foizini surish, **Bajarildi** qilish va izoh yozish mumkin.
- **Direktor va CTO**:
  - Hamma xodimlarning vazifalarini **xodimlar bo'yicha alohida guruhda** ko'radi. Har bir guruhda vazifalar soni, bajarilgani, muddati o'tgani va jarimalari ko'rinadi.
  - **Qidiruv** (vazifa yoki xodim nomi) va filtrlar bor: xodim, holat (kutilmoqda, jarayonda, bajarildi, muddati o'tgan, jarima olgan) va davr (7 kun, 30 kun, 3 oy).
  - Istalgan xodimga vazifa beradi. Xodimga bildirishnoma boradi.
  - Vazifani tahrirlaydi va o'chiradi.
- Vazifalar **3 oy saqlanadi**. 3 oydan eski vazifalar avtomatik o'chiriladi, lekin ular bo'yicha jarima tarixi Maoshda qoladi.

## 3. Vazifa jarimasi
- Sozlash: **Vazifalar** → **"Jarima sozlamalari"** tabi (faqat Direktor/CTO).
- Har bir xodim uchun jarimani yoqish/o'chirish va **foizini** belgilash mumkin (standart 5%). Bir nechta xodimni belgilab, birdan qo'llash ham mumkin.
- **Qoida:** jarima yoqilgan xodim vazifani **muddat kuni tugaguncha** (23:59, Toshkent) bajarmasa, o'sha vazifa uchun **shu oy okladi × foiz** jarima yoziladi.
  - Kech bajarilgan vazifaga ham jarima yoziladi.
  - Har bir vazifaga faqat bitta jarima yoziladi.
  - Jarima yoqilishidan oldin muddati o'tgan vazifalar jarimalanmaydi.
- Xodimga bildirishnoma boradi.
- Jarima **Maosh** bo'limida "Jarimalar" ustunida va xodimning maosh tarixida ko'rinadi: qaysi vazifa, muddati, foizi va summasi.
- Direktor/CTO jarimani sabab yozib bekor qilishi mumkin. Maosh to'langan oyning jarimasi o'zgarmaydi.
- Direktor vazifani o'chirsa, uning jarimasi ham o'chadi (maosh hali to'lanmagan bo'lsa).

## 4. Login xavfsizligi (havolani yangi tab / brauzerga qo'yish)
- `/dashboard` va `/admin` sahifalari endi **serverda ham** tekshiriladi. Kirmagan odamga sahifa umuman ko'rsatilmaydi va u login sahifasiga yuboriladi.
- Har bir brauzer tabi alohida tasdiqlanadi:
  - Sahifa havolasi nusxalanib **yangi tab** yoki **boshqa brauzerda** ochilsa, **email va parol qayta so'raladi**.
  - Login qilingandan keyin aynan o'sha sahifa ochiladi.
  - Shu tabni yangilash (F5) login so'ramaydi.
  - Brauzer yopilib qayta ochilsa, login so'raladi.
  - Boshqa tabdagi ochiq ish to'xtamaydi.
- Chiqish (Chiqish tugmasi) hamma joyda sessiyani yopadi.

## 5. Qo'shimcha tuzatish
- Bosh sahifa vazifalarni to'xtovsiz qayta-qayta yuklayotgan edi. Bu cheksiz takrorlanish tuzatildi.
