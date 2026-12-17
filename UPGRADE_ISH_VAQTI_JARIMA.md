# Xodimlarning ish vaqti va kech qolish jarimasi

## 1. Bazani yangilash (bir marta)
Supabase → **SQL Editor** → `scripts/010_work_schedule_late_fines.sql` ni to'liq qo'yib **Run** qiling.
Qayta ishga tushirsa ham xavfsiz: mavjud ma'lumotlar o'chmaydi.

Skript quyidagilarni qo'shadi:
- `profiles` jadvaliga: `work_start_time`, `work_end_time`, `late_fine_enabled`, `late_fine_percent`.
- `check_ins` jadvaliga: o'sha kungi ish jadvali (`scheduled_start`, `scheduled_end`).
- Yangi jadval `late_fines`: har bir kech qolish jarimasi tarixi.
- Himoya: bu sozlamalarni faqat **Direktor** va **CTO** o'zgartira oladi. Xodim o'zi brauzer orqali o'zgartira olmaydi.

## 2. Ish vaqtini belgilash (Direktor / CTO)
**Davomat** → **"Ish jadvali va jarimalar"** tabi:
- Har bir xodim uchun **ish boshlanishi** va **ish tugashi** vaqtini kiriting, masalan 14:00–20:00, keyin **Saqlash**.
- Maydonni bo'sh qoldirsangiz, filialning ish vaqti ishlatiladi; u ham bo'lmasa 08:00–18:00.
- **"Kech qolsa jarima"** tugmasi bilan jarima kimga amal qilishini tanlaysiz. **Foiz** standart bo'yicha 10%.
- Bir nechta xodimni belgilab, bitta jadvalni hammasiga birdan qo'llash mumkin.
- Direktor davomatdan ozod, shuning uchun ro'yxatda ko'rinmaydi.

## 3. Davomat qanday hisoblanadi
- Kech qolish xodimning **o'z** ish boshlanishiga nisbatan hisoblanadi.
  Filialda "kechikishga ruxsat (daqiqa)" belgilangan bo'lsa, shu daqiqalar kechirib yuboriladi.
- Davomat sahifasida har bir xodim nomi ostida uning ish vaqti ko'rinadi.
- Kech qolgan daqiqalar, erta ketgani ("Erta ketdi · N daq.") va jarima belgisi ham ko'rsatiladi.

## 4. Jarima
- Jarima yoqilgan xodim kech qolsa, check-in paytida avtomatik jarima yoziladi.
- Har bir kech qolish = **shu oy okladining foizi** (standart 10%). Masalan, oklad 5 000 000 bo'lsa, 1 marta kech qolish 500 000 so'm.
- Kuniga ko'pi bilan bitta jarima yoziladi.
- Oy maoshi hali belgilanmagan bo'lsa ham jarima yoziladi. Summasi maosh belgilanganda hisoblanadi.
- Oklad o'zgartirilsa, shu oydagi jarima summasi ham avtomatik qayta hisoblanadi.
- Xodimga bildirishnoma boradi: qachon kelgani, necha daqiqa kech qolgani va jarima foizi.
- Jarima yoqilishidan oldingi kech qolishlar uchun jarima yozilmaydi.

## 5. Maosh bo'limida
- **Direktor / CTO:**
  - Maosh jadvalida yangi **"Kech qolish"** ustuni bor.
  - Ustunni bossangiz, jarimalar ro'yxati ochiladi: sana, ish boshlanishi, kelgan vaqti, kechikish, foiz, summa va holat.
  - Jarimani **sabab yozib bekor qilish** yoki qayta tiklash mumkin.
  - Maosh **to'langan** oyning jarimalarini o'zgartirib bo'lmaydi.
- **Xodim:**
  - O'z maoshida "Kech qolish jarimalari" kartasini ko'radi.
  - **Maosh tarixida** har oy uchun nechta jarima va qancha ushlangani ko'rinadi. Bekor qilinganlari sababi bilan ko'rinadi.
- **Qo'lga tegadigan summa** = oklad + KPI + bonus − jarima − avans − kech qolish jarimalari.

## 6. Boshqa
- Davomatdan check-in o'chirilsa, unga bog'liq jarima ham o'chadi.
- Hamma yozuvlar 3 tilda (uz/ru/en) ko'rsatiladi.
