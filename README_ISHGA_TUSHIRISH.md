# MX SUITE — ishga tushirish

## 0. Kerakli narsalar
- **Node.js 20 yoki 22** (https://nodejs.org). Tekshirish: `node -v`
- Supabase loyihangiz (hozir ishlatayotganingiz)

## 1. Bazani yangilash (BIR MARTA)
Supabase → **SQL Editor** → `scripts/006_branches_roles_permissions.sql` faylini to'liq qo'yib **Run** qiling.
So'ng xuddi shunday `scripts/008_salary_budget_support_notifications.sql` ni ham **Run** qiling
(maosh, avans, qo'llab-quvvatlash, bildirishnomalar).
So'ng `scripts/009_roles_fix.sql` ni ham **Run** qiling (rollar, profil rasmi; qayta ishga tushirsa bo'ladi).
So'ng `scripts/010_work_schedule_late_fines.sql` ni **Run** qiling (har bir xodimning ish vaqti va kech qolish jarimasi —
batafsil: `UPGRADE_ISH_VAQTI_JARIMA.md`).
So'ng `scripts/011_tasks_fines.sql` ni **Run** qiling (vazifalar: muddat, jarima, 3 oy saqlash —
batafsil: `UPGRADE_VAZIFALAR_LOGIN.md`).
So'ng `scripts/012_password_policy.sql` ni **Run** qiling (parolni faqat Direktor/CTO o'zgartiradi, "Parolni unutdim" tizimi —
batafsil: `UPGRADE_PAROL.md`).
So'ng `scripts/013_task_reminders.sql` ni **Run** qiling (vazifa muddati eslatmalari — bildirishnomalar,
batafsil: `UPGRADE_VAZIFA_NATIJALAR.md`).
Bu skriptlarni qayta ishga tushirsangiz ham xavfsiz, mavjud ma'lumotlar o'chmaydi.

## 2. Kalitlarni yozish
`.env.example` faylidan nusxa olib, `.env.local` nomi bilan saqlang va 3 ta qiymatni yozing
(Supabase → Project Settings → API):

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
```

> Serverdagi eski `.env.local` faylingiz bo'lsa, o'shani shu papkaga ko'chirib qo'ysangiz bo'ladi.

## 3. Ishga tushirish

**Linux / macOS / server:**
```bash
chmod +x start.sh
./start.sh
```

**Windows:** `start.bat` ni ikki marta bosing.

Skript o'zi: Node versiyasini va `.env.local` ni tekshiradi → paketlarni o'rnatadi → build qiladi → ishga tushiradi.
Sayt: **http://localhost:3000**

### Qo'lda (xohlasangiz)
```bash
npm install
npm run build
npm run start
```

## 4. Serverda doimiy ishlatish (PM2)
```bash
npm i -g pm2
npm install && npm run build
pm2 start ecosystem.config.js
pm2 save && pm2 startup
```
Yangilagandan keyin: `npm run build && pm2 restart mx-suite`

## 5. Vercel'da bo'lsa
Kodni GitHub'ga push qiling → Vercel avtomatik build qiladi.
Vercel → Settings → Environment Variables da yuqoridagi 3 ta kalit borligini tekshiring.

## Muhim
- `NEXT_PUBLIC_...` kalitlarni o'zgartirsangiz — **qayta build** qilish kerak.
- `SUPABASE_SERVICE_ROLE_KEY` ni hech kimga bermang va GitHub'ga yuklamang (`.env.local` `.gitignore` da).
- Yangiliklar haqida batafsil: `UPGRADE_FILIAL_ROLLAR.md`, `UPGRADE_MAOSH_AVANS_SUPPORT.md`
