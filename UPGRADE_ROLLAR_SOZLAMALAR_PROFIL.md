# Rollar, Sozlamalar, Profil va 3 til — yangilanish

## 1. Bazani yangilash (bir marta)
Supabase → SQL Editor → `scripts/009_roles_fix.sql` ni to'liq joylab **Run** bosing.
Qayta ishga tushirsangiz ham hech narsa buzilmaydi.

U nima qiladi:
- `roles` jadvali va barcha ustunlarini tekshiradi, tizim rollarini qo'shadi;
- `profiles.role` / `employees.role` hali eski ENUM bo'lsa TEXT ga o'tkazadi
  (aynan shu sababli yangi rolni xodimga berib bo'lmasdi);
- rol ustunidagi eski CHECK cheklovlarni olib tashlaydi;
- `profiles.avatar_url`, `profiles.phone` ustunlarini qo'shadi.

## 2. Rollar va ruxsatlar (`/dashboard/roles`) — faqat Direktor va CTO
- **Yangi rol**: nom (o'zbek, rus yoki ingliz harflarida), izoh, “Ruxsatlarni nusxalash”
  (boshqa roldan) va ruxsatlar jadvali — hammasi bitta oynada. Kalit avtomatik yasaladi
  (`Кассир-менеджер` → `kassir_menedjer`), takrorlansa `_2` qo'shiladi.
- Bir xil nomli rol yaratib bo'lmaydi.
- **Nusxa olish** — mavjud rolning nusxasini yaratadi.
- Rolni tahrirlash: saqlanmagan o'zgarish belgisi, “Bekor qilish”, boshqa rolga o'tishda ogohlantirish.
- **Shu roldagi xodimlar** ro'yxati va Foydalanuvchilar sahifasiga havola.
- Tizim rollarini o'chirib bo'lmaydi; xodimi bor rolni o'chirishdan oldin xodimlarga boshqa rol berish kerak.
- Xodimga rol berish — **Foydalanuvchilar** sahifasida (yangi rollar ro'yxatda chiqadi).

## 3. Sozlamalar (`/dashboard/settings`)
- Til: O'zbekcha / Русский / English — darhol o'zgaradi (yuqoridagi 🌐 tugmasidan ham).
- Mavzu: Yorug' / Qorong'i / Tizim bo'yicha.
- Bildirishnomalar: popup on/off, brauzer bildirishnomasiga ruxsat, sinov tugmasi, hammasini o'qilgan qilish.
- Hisob: profilga o'tish, sozlamalarni tiklash, chiqish.

## 4. Profil (`/dashboard/profile`)
- Rasm yuklash / o'chirish (Supabase Storage `avatars` bucket, avtomatik yaratiladi).
- Ism va telefonni o'zgartirish (Xodimlar jadvaliga ham yoziladi).
- Parolni o'zgartirish (joriy parol tekshiriladi).
- “Mening ruxsatlarim” — qaysi bo'limlarni ko'ra/boshqara olishingiz.

## 5. Tillar (O'zbekcha / Русский / English)
Butun sayt 3 tilda: menyu, yuqori panel, kirish sahifasi, Bosh sahifa, Davomat, Kitoblar,
Vazifalar, Foydalanuvchilar, Filiallar, Maosh, Budjet, Yordam, KPI, Samaradorlik, Xodimlar,
Platforma haqida, check-in oynasi, Sozlamalar, Profil, Rollar. Oy nomlari, sana formati va
server xato xabarlari ham tanlangan tilda.

Qanday ishlaydi:
- `lib/i18n-phrases.ts` — lug'at: o'zbekcha ibora → [ruscha, inglizcha].
- Sahifalarda matn `tx("O'zbekcha matn")` ko'rinishida yoziladi. Tarjima topilmasa o'zbekchasi chiqadi,
  shuning uchun hech narsa buzilmaydi.
- Yangi matn qo'shsangiz: kodda `tx("...")` yozing va lug'atga ruscha/inglizcha tarjimasini qo'shing.

Eslatma: foydalanuvchi o'zi yozgan matnlar (vazifa nomi, muammo matni, avans sababi) va bildirishnomalar
matnining ichki qismi o'zgarmaydi — ular qanday yozilgan bo'lsa shunday chiqadi.
