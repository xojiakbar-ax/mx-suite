#!/usr/bin/env bash
# MX SUITE — bitta buyruq bilan o'rnatish va ishga tushirish (Linux / macOS)
#   chmod +x start.sh && ./start.sh
set -e
cd "$(dirname "$0")"

# 1) Node.js tekshirish (Next.js 16 uchun 20.9+ kerak)
if ! command -v node >/dev/null 2>&1; then
  echo "❌ Node.js o'rnatilmagan. https://nodejs.org dan 20 yoki 22 versiyani o'rnating."; exit 1
fi
NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "❌ Node.js versiyasi eski ($(node -v)). Kamida v20 kerak."; exit 1
fi

# 2) .env.local tekshirish
if [ ! -f .env.local ]; then
  cp .env.example .env.local
  echo "⚠️  .env.local yaratildi. Uni ochib Supabase kalitlarini yozing, keyin ./start.sh ni qayta ishga tushiring."
  exit 1
fi
if grep -q "XXXXXXXX" .env.local; then
  echo "⚠️  .env.local da Supabase kalitlari hali yozilmagan."; exit 1
fi

# 3) Paketlar
if [ ! -d node_modules ]; then
  echo "📦 Paketlar o'rnatilmoqda..."
  npm ci --no-audit --no-fund || npm install --no-audit --no-fund
fi

# 4) Build (har safar — .env o'zgarsa ham to'g'ri ishlashi uchun)
echo "🔨 Build qilinmoqda..."
npm run build

# 5) Ishga tushirish
PORT_VAL=$(grep -E '^PORT=' .env.local | cut -d= -f2)
PORT_VAL=${PORT_VAL:-3000}
echo "🚀 Sayt ishga tushdi: http://localhost:$PORT_VAL"
exec npx next start -p "$PORT_VAL"
