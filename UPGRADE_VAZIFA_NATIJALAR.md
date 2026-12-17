# Vazifalar: progress, xodimlar natijalari va muddat eslatmalari

## 1. O'rnatish
Supabase → **SQL Editor** → `scripts/013_task_reminders.sql` ni **Run** qiling (qayta ishga tushirsa ham xavfsiz).
Shundan keyin kodni deploy qiling. 013 ishga tushirilmasa ham sahifalar ishlaydi, faqat bildirishnomaga eslatma kelmaydi
(Direktor/CTO Vazifalar sahifasida sariq ogohlantirish ko'radi).

## 2. Har bir vazifa kartasida
- **Holat belgisi:** Reja bo'yicha · Orqada qolyapti · Bugun tugaydi · Ertaga tugaydi · Muddati o'tdi · Muddatida bajarildi · Kech bajarildi.
- **Progress chizig'i + vaqt belgisi (|):** chiziq — qancha ish qilingan, belgi — ajratilgan vaqtning qanchasi o'tgan.
  Ostida: "Vaqt: 70% o'tdi · Ish vaqtdan 30% orqada" (yoki "Ish vaqtga mos", "Ish vaqtdan oldinda").
- **Orqada qolyapti** = vaqtning yarmidan ko'pi o'tgan va ish vaqtdan 25% dan ko'proq orqada.

## 3. Xodim ko'radigan "Mening natijalarim"
Halqa — **muddatida bajarish foizi**:
`muddatida bajarilganlar ÷ (bajarilganlar + muddati o'tib bajarilmaganlar)`.
Muddati hali kelmagan vazifalar foizni buzmaydi. Baho: 90%+ A'lo · 75%+ Yaxshi · 50%+ O'rtacha · undan past — Past.
Yonida: jami, bajarildi, jarayonda, muddati yaqin, muddati o'tgan, jarima olgan va rangli taqsimot chizig'i.

## 4. Direktor / CTO — "Xodimlar natijalari" (Vazifalar sahifasining birinchi bo'limi)
- Tepada **umumiy natija** (barcha xodimlar).
- Har bir xodim alohida kartada: muddatida bajarish %, baho, rangli chiziq, jami/bajarildi/jarayonda/o'tgan,
  "Muddatida bajarilgan 5/6", ochiq vazifalar progressi, muddati yaqin, orqada qolayotgan, jarima.
- Qidiruv (ism/rol), saralash (natija, muddati o'tganlar, vazifalar soni, ism), davr (7 kun / 30 kun / 3 oy).
- **"Vazifalarini ko'rish"** — o'sha xodimning vazifalari ro'yxatini ochadi.
- Vazifa bermagan xodimlar ham ko'rinadi ("Bu davrda vazifa yo'q").

## 5. Bosh sahifadagi eslatma
"⏰ Muddati yaqin vazifalarim" kartasi — xodimning **o'z** vazifalari: muddati o'tgan, bugun, ertaga va 3 kun ichida tugaydiganlar,
qolgan vaqt (masalan "6 soat 28 min qoldi" / "17 soat kechikdi") va progress bilan. Har daqiqada yangilanadi.
Hammasi joyida bo'lsa — yashil "Muddati yaqin yoki o'tgan vazifalaringiz yo'q".
Direktor/CTO da qo'shimcha qator: "Xodimlar vazifalari: N ta muddati o'tgan (M xodim) · K ta bugun tugaydi".

## 6. Bildirishnomalar (🔔)
| Qachon | Kimga | Xabar |
|---|---|---|
| Muddatdan bir kun oldin | xodimga | ⏰ Vazifa muddati ertaga tugaydi |
| Muddat kuni | xodimga | ⏰ Vazifa muddati bugun tugaydi (23:59 gacha) |
| Muddat o'tganda | xodimga | ⚠️ Vazifa muddati o'tdi |
| Muddat o'tganda (vazifani boshqa odam bergan bo'lsa) | bergan odamga (Direktor/CTO) | ⚠️ Xodim vazifani muddatida bajarmadi |

Qoidalar:
- Har bir eslatma **bir marta** keladi (bir nechta tab yoki server bo'lsa ham takrorlanmaydi).
- Muddat **uzaytirilsa** — yangi muddat uchun eslatma qaytadan keladi.
- Bajarilgan yoki bekor qilingan vazifaga eslatma kelmaydi.
- Xodim vazifani hozirgina yaratgan bo'lsa, 1 soat ichida eslatma yuborilmaydi.
- Muddati 3 kundan ko'proq oldin o'tgan eski vazifalar uchun "o'tdi" xabari yuborilmaydi (013 ni keyinroq o'rnatsangiz ham xabar yog'ilib ketmaydi).
- Vazifaga jarima yozilgan bo'lsa, xodimga jarima xabari boradi, "muddati o'tdi" xabari takrorlanmaydi.
- Bloklangan xodimga yuborilmaydi.
- Vaqt hamma joyda **Toshkent** vaqti bo'yicha. Muddat — o'sha kunning 23:59 i.

Eslatmalar xodim tizimga kirgan paytda (bildirishnomalar har 30 soniyada yangilanadi) yaratiladi va 🔔 da chiqadi.

## 7. Eski kod
Bosh sahifadagi eski brauzer ichidagi muddat tekshiruvi olib tashlandi. U sanani UTC bo'yicha olardi va soat 05:00 da
"muddati o'tdi" deb yozardi, Direktorga hamma xodimlarning xabarini chiqarardi. Endi yagona to'g'ri manba — server.
