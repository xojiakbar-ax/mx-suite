# MX SUITE — ishga tushirish

## 0. Kerakli narsalar
- **Node.js 20 yoki 22** (https://nodejs.org). Tekshirish: `node -v`
- Supabase loyihangiz (hozir ishlatayotganingiz)

## 1. Bazani yangilash (BIR MARTA)
Supabase → **SQL Editor** → `scripts/006_branches_roles_permissions.sql` faylini to'liq qo'yib **Run** qiling.
Bu skriptni qayta ishga tushirsangiz ham xavfsiz, mavjud ma'lumotlar o'chmaydi.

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
- Yangiliklar haqida batafsil: `UPGRADE_FILIAL_ROLLAR.md`
