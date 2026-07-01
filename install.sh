#!/bin/bash
# =============================================
# MCPanel - Script Instalasi Otomatis
# Jalankan: bash install.sh
# =============================================

set -e

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${GREEN}"
echo "  __  __  ____ ____                  _  "
echo " |  \/  |/ ___|  _ \ __ _ _ __   ___| | "
echo " | |\/| | |   | |_) / _\` | '_ \ / _ \ | "
echo " | |  | | |___|  __/ (_| | | | |  __/ | "
echo " |_|  |_|\____|_|   \__,_|_| |_|\___|_| "
echo ""
echo " Minecraft Hosting Control Panel"
echo -e "${NC}"

# Check requirements
echo -e "${YELLOW}[1/5] Mengecek dependencies...${NC}"
command -v node >/dev/null 2>&1 || { echo -e "${RED}Node.js tidak ditemukan. Install Node.js 18+ terlebih dahulu.${NC}"; exit 1; }
command -v npm >/dev/null 2>&1 || { echo -e "${RED}npm tidak ditemukan.${NC}"; exit 1; }

NODE_VER=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VER" -lt 18 ]; then
  echo -e "${RED}Node.js versi 18+ diperlukan. Versi saat ini: $(node -v)${NC}"
  exit 1
fi

echo -e "  ✅ Node.js $(node -v)"
echo -e "  ✅ npm $(npm -v)"

# Setup .env
echo -e "${YELLOW}[2/5] Menyiapkan konfigurasi...${NC}"
if [ ! -f .env ]; then
  cp .env.example .env
  # Generate JWT secret otomatis
  if command -v openssl >/dev/null 2>&1; then
    JWT_SECRET=$(openssl rand -hex 32)
    sed -i "s/gantiDenganStringAcakPanjangMinimal32Karakter/$JWT_SECRET/" .env
    echo -e "  ✅ JWT secret digenerate otomatis"
  fi
  echo -e "  ✅ File .env dibuat dari template"
  echo -e "  ${YELLOW}⚠️  Edit file .env untuk mengisi konfigurasi Proxmox!${NC}"
else
  echo -e "  ✅ File .env sudah ada"
fi

# Install backend dependencies
echo -e "${YELLOW}[3/5] Install backend dependencies...${NC}"
cd backend
cp ../.env .env 2>/dev/null || true
npm install --omit=dev
echo -e "  ✅ Backend dependencies terinstall"
cd ..

# Install frontend dependencies
echo -e "${YELLOW}[4/5] Install frontend dependencies...${NC}"
cd frontend
npm install
echo -e "  ✅ Frontend dependencies terinstall"
cd ..

# Create directories
echo -e "${YELLOW}[5/5] Membuat direktori data...${NC}"
mkdir -p backend/data backend/uploads backend/backups
echo -e "  ✅ Direktori data, uploads, backups dibuat"

echo ""
echo -e "${GREEN}✅ Instalasi selesai!${NC}"
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  LANGKAH SELANJUTNYA:"
echo ""
echo "  1. Edit konfigurasi Proxmox di .env:"
echo "     nano .env"
echo ""
echo "  2. Jalankan backend:"
echo "     cd backend && npm start"
echo ""
echo "  3. Jalankan frontend (terminal baru):"
echo "     cd frontend && npm start"
echo ""
echo "  4. Buka browser: http://localhost:3000"
echo "     Login: admin / admin123"
echo ""
echo "  📦 Atau gunakan Docker Compose:"
echo "     docker-compose up -d"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
