#!/bin/bash
# FortiLens — Temiz Ubuntu 22.04 kurulum scripti
# Kullanım: sudo bash install.sh

set -e

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'
info()  { echo -e "${GREEN}[INFO]${NC}  $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC}  $*"; }
error() { echo -e "${RED}[ERROR]${NC} $*"; exit 1; }

# ─── Root kontrolü ───────────────────────────────────────────────────────────
[[ $EUID -ne 0 ]] && error "Bu script root olarak çalıştırılmalı: sudo bash install.sh"

# ─── Sistem güncellemesi ─────────────────────────────────────────────────────
info "Sistem güncelleniyor..."
apt-get update -qq
apt-get upgrade -y -qq
apt-get install -y -qq curl git openssl ufw

# ─── Docker kurulumu ─────────────────────────────────────────────────────────
if command -v docker &>/dev/null; then
    warn "Docker zaten kurulu: $(docker --version)"
else
    info "Docker kuruluyor..."
    curl -fsSL https://get.docker.com | sh
    systemctl enable docker
    systemctl start docker
    # Mevcut kullanıcıyı docker grubuna ekle
    REAL_USER=${SUDO_USER:-$USER}
    usermod -aG docker "$REAL_USER"
    info "Docker kuruldu. '$REAL_USER' kullanıcısı docker grubuna eklendi."
fi

# ─── .env dosyası ────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if [[ -f .env ]]; then
    warn ".env zaten mevcut, atlanıyor."
else
    info ".env dosyası oluşturuluyor..."
    cp .env.example .env

    # Güçlü rastgele şifreler üret
    CH_PASS=$(openssl rand -base64 24 | tr -dc 'a-zA-Z0-9' | head -c 32)
    REDIS_PASS=$(openssl rand -base64 24 | tr -dc 'a-zA-Z0-9' | head -c 32)
    SECRET_KEY=$(openssl rand -base64 48 | tr -dc 'a-zA-Z0-9' | head -c 64)
    ADMIN_PASS=$(openssl rand -base64 16 | tr -dc 'a-zA-Z0-9' | head -c 16)

    sed -i "s|change_me_strong_password|${CH_PASS}|g" .env
    sed -i "s|change_me_redis_password|${REDIS_PASS}|g" .env
    sed -i "s|change_me_very_long_random_secret_key_min_32_chars|${SECRET_KEY}|g" .env
    sed -i "s|change_me_admin_password|${ADMIN_PASS}|g" .env

    info "Üretilen admin şifresi: ${ADMIN_PASS}"
    info "Bu şifreyi kaydedin! Sonradan .env dosyasından da görebilirsiniz."
fi

# ─── UFW güvenlik duvarı ─────────────────────────────────────────────────────
info "UFW firewall yapılandırılıyor..."
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw allow ssh
ufw allow 80/tcp    comment 'FortiLens Web UI'
ufw allow 514/udp   comment 'FortiGate Syslog'
ufw --force enable
info "UFW aktif. Açık portlar: 22/tcp, 80/tcp, 514/udp"

# ─── Syslog portuna kernel izni (514 < 1024) ─────────────────────────────────
# Docker container'ı 514 UDP'yi bind etmek için
if ! grep -q "net.ipv4.ip_unprivileged_port_start" /etc/sysctl.conf 2>/dev/null; then
    echo "net.ipv4.ip_unprivileged_port_start=514" >> /etc/sysctl.conf
    sysctl -p -q
fi

# ─── Docker Compose ile build + başlatma ─────────────────────────────────────
info "Docker image'ları build ediliyor (ilk seferde ~5 dakika sürebilir)..."
docker compose build

info "Servisler başlatılıyor..."
docker compose up -d

# ─── Sağlık kontrolü ─────────────────────────────────────────────────────────
info "Servisler başlıyor, bekleniyor (30s)..."
sleep 30

HEALTHY=0
for i in {1..12}; do
    STATUS=$(curl -s -o /dev/null -w "%{http_code}" http://localhost/api/health 2>/dev/null || echo "000")
    if [[ "$STATUS" == "200" ]]; then
        HEALTHY=1
        break
    fi
    sleep 5
done

echo ""
if [[ $HEALTHY -eq 1 ]]; then
    VM_IP=$(hostname -I | awk '{print $1}')
    info "================================================================"
    info "  FortiLens başarıyla kuruldu!"
    info "  Web UI   : http://${VM_IP}"
    info "  Kullanıcı: admin"
    info "  Şifre    : $(grep ADMIN_PASSWORD .env | cut -d= -f2)"
    info "  Syslog   : ${VM_IP}:514/UDP"
    info "================================================================"
    info "FortiGate syslog ayarı:"
    info "  Log & Report → Log Settings → Syslog Server"
    info "  IP: ${VM_IP} | Port: 514 | Protocol: UDP"
else
    warn "Servisler henüz hazır olmayabilir. Logları kontrol edin:"
    warn "  docker compose logs --tail=50"
fi
