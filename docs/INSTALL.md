# FortiLens Kurulum Kılavuzu

Bu kılavuz FortiLens'i sıfırdan bir sunucuya kurmanız için adım adım talimatlar içerir.

## İçindekiler

1. [Ön Gereksinimler](#ön-gereksinimler)
2. [Hızlı Kurulum (Recommended)](#hızlı-kurulum)
3. [Manuel Kurulum](#manuel-kurulum)
4. [FortiGate Yapılandırması](#fortigate-yapılandırması)
5. [İlk Giriş ve Yapılandırma](#ilk-giriş)
6. [Sorun Giderme](#sorun-giderme)

---

## Ön Gereksinimler

### Donanım

| Rol | Minimum | Önerilen |
|-----|---------|----------|
| CPU | 2 core | 4 core |
| RAM | 4 GB | 8 GB |
| Disk | 50 GB | 200 GB SSD |
| Network | 100 Mbps | 1 Gbps |

**Disk hesaplaması:** 1 FortiGate cihazı günde ~2-3 GB compressed log üretir. 30 gün TTL ile 10 cihaz için ~600-900 GB ayırın (sıkıştırma sonrası ~75-100 GB).

### İşletim Sistemi

- Ubuntu 22.04 LTS (test edildi)
- Debian 12 (test edildi)
- Diğer Linux dağıtımları (Docker destekleyen) — çalışabilir ama test edilmedi

### Ağ

- Sunucu IP'si statik olmalı (FortiGate syslog ayarı için)
- Port 80 (HTTP) — Web UI
- Port 443 (HTTPS, opsiyonel) — ayrı reverse proxy gerekir
- Port 514/UDP — FortiGate syslog
- FortiGate cihazları sunucuya ulaşabilmeli (iç ağ / VPN / IPsec tünel)

---

## Hızlı Kurulum

Temiz bir Ubuntu 22.04 sunucusunda:

```bash
# 1. Sudo yetkisine sahip kullanıcıyla bağlan
ssh ubuntu@<sunucu-ip>

# 2. Repo'yu klonla
git clone https://github.com/fthyzc53/fortilens.git
cd fortilens

# 3. Install script'i çalıştır
sudo bash install.sh
```

Script otomatik olarak:

1. Sistem paketlerini günceller
2. Docker + Docker Compose kurar
3. Kullanıcıyı `docker` grubuna ekler
4. `.env` dosyası oluşturur, güçlü rastgele şifreler üretir
5. UFW firewall'u yapılandırır (SSH + HTTP + 514/UDP)
6. `net.ipv4.ip_unprivileged_port_start=514` ekler (Docker için gerekli)
7. Docker image'ları build eder (~5 dk ilk kez)
8. Servisleri başlatır
9. Sağlık kontrolü yapar

**Kurulum bitince çıktıda:**
```
[INFO]  FortiLens başarıyla kuruldu!
[INFO]  Web UI   : http://<sunucu-ip>
[INFO]  Kullanıcı: admin
[INFO]  Şifre    : xxxxxxxxxxxxxxxx   ← bunu kaydedin!
[INFO]  Syslog   : <sunucu-ip>:514/UDP
```

**Şifreyi kaydetmeyi unutursanız:** `.env` dosyasından `ADMIN_PASSWORD=` satırını okuyun.

---

## Manuel Kurulum

Kendi Docker ortamında veya install.sh'ı kullanmak istemiyorsanız:

### 1. Docker Kurulumu

```bash
curl -fsSL https://get.docker.com | sh
sudo systemctl enable --now docker
sudo usermod -aG docker $USER
newgrp docker  # shell restart olmadan grup etkinleşsin
```

### 2. Kernel Ayarı

514 port 1024'ten küçük olduğu için Docker container'ının bind edebilmesi:

```bash
echo "net.ipv4.ip_unprivileged_port_start=514" | sudo tee -a /etc/sysctl.conf
sudo sysctl -p
```

### 3. Repo'yu İndir

```bash
git clone https://github.com/fthyzc53/fortilens.git
cd fortilens
```

### 4. `.env` Dosyasını Hazırla

```bash
cp .env.example .env
```

`.env` dosyasını düzenle. **Kritik alanlar** (varsayılan `change_me_*` değerler API başlatmada hata verir):

```env
CLICKHOUSE_PASSWORD=$(openssl rand -base64 24 | tr -dc 'a-zA-Z0-9' | head -c 32)
REDIS_PASSWORD=$(openssl rand -base64 24 | tr -dc 'a-zA-Z0-9' | head -c 32)
SECRET_KEY=$(openssl rand -base64 48 | tr -dc 'a-zA-Z0-9' | head -c 64)
ADMIN_PASSWORD=$(openssl rand -base64 16 | tr -dc 'a-zA-Z0-9' | head -c 16)
```

Veya tek komutla:

```bash
sed -i "s|change_me_strong_password|$(openssl rand -base64 24 | tr -dc 'a-zA-Z0-9' | head -c 32)|g" .env
sed -i "s|change_me_redis_password|$(openssl rand -base64 24 | tr -dc 'a-zA-Z0-9' | head -c 32)|g" .env
sed -i "s|change_me_very_long_random_secret_key_min_32_chars|$(openssl rand -base64 48 | tr -dc 'a-zA-Z0-9' | head -c 64)|g" .env
sed -i "s|change_me_admin_password|$(openssl rand -base64 16 | tr -dc 'a-zA-Z0-9' | head -c 16)|g" .env
grep ADMIN_PASSWORD .env  # admin şifresini öğrenmek için
```

### 5. Build ve Başlat

```bash
docker compose build
docker compose up -d
```

İlk build 5-10 dakika sürebilir. `docker compose logs -f` ile takip edebilirsin.

### 6. Sağlık Kontrolü

```bash
curl http://localhost/api/health
# Beklenen: {"status":"ok"}

docker compose ps
# Tüm servisler "healthy" veya "Up" olmalı
```

### 7. Firewall

```bash
sudo ufw allow 80/tcp
sudo ufw allow 514/udp
sudo ufw allow ssh
sudo ufw enable
```

---

## FortiGate Yapılandırması

### CLI Yöntemi

FortiGate'e SSH ile bağlan:

```
config log syslogd setting
    set status enable
    set server "<FORTILENS_IP>"
    set port 514
    set mode udp
    set facility local7
    set format default
    set source-ip "<FORTIGATE_IC_IP>"
end
```

**Opsiyonel — log-all-url açık olsun:** (Web filter log yoğunluğunu artırır)
```
config webfilter profile
    edit "default"
        set log-all-url enable
    next
end
```

### GUI Yöntemi

1. **Log & Report** → **Log Settings**
2. **Send Logs to Syslog** bölümünde:
   - Status: **Enable**
   - IP Address/FQDN: `<FORTILENS_IP>`
3. **Event Logging** + **Local Traffic Logging** → tümünü enable
4. **Apply**

### VPN/IPsec Üzerinden Gönderim

Eğer FortiGate farklı bir lokasyondan IPsec tüneli üzerinden log gönderiyorsa ve SD-WAN kuralları trafiği yanlış interface'e yönlendirebiliyorsa, **interface-select-method** ile tüneli zorla:

```
config log syslogd setting
    set interface-select-method specify
    set interface "<IPSEC_TUNNEL_ADI>"
end
```

### Doğrulama

FortiGate CLI'dan:
```
diagnose sniffer packet any "host <FORTILENS_IP> and port 514" 4 10
```

20 saniye içinde `out <interface>` satırları çıkmalı.

FortiLens tarafından (sunucu terminal):
```bash
sudo tcpdump -nn -i any 'udp port 514' | head -10
```

Paketleri görüyorsanız ilk log 2-3 saniye içinde FortiLens'in **Devices** sayfasında otomatik görünmeli.

---

## İlk Giriş

1. Tarayıcıda aç: `http://<sunucu-ip>`
2. **Kullanıcı adı:** `admin`
3. **Şifre:** kurulum sırasında üretilen (install.sh çıktısında veya `.env`'de)
4. **Güvenlik Kodu** (captcha): basit matematik, cevabı yaz

### İlk Oturumda Yapılması Gerekenler

#### 1. Admin şifreni değiştir (opsiyonel ama önerilen)

Kullanıcılar → admin → Düzenle → yeni şifre

#### 2. Ek kullanıcı ekle

- **admin**: tam yetki (config, kullanıcı yönetimi)
- **operator**: tüm sayfalar erişim, config değişikliği yapamaz
- **viewer**: sadece görüntüleme (raporlar, dashboard)

#### 3. Alarmlar yapılandır

Alarmlar sayfası → Yeni Alarm:
- "Kritik anomali tespiti"
- Email notification (opsiyonel, `.env` içinde SMTP_HOST ayarlı olmalı)

#### 4. FortiGate cihazlarını grupla

Cihazlar → her cihaz için **Location** ata (ör. "Merkez Ofis", "Şube 1"). Dashboard'da cihazlar otomatik gruplanır.

---

## Sorun Giderme

### Loglar gelmiyor

```bash
# 1. Collector 514 UDP dinliyor mu?
docker compose logs collector | grep -iE 'listening|bound'

# 2. Paketler sunucuya ulaşıyor mu?
sudo tcpdump -nn -i any 'udp port 514'
# FortiGate tarafından paket akıyor olmalı

# 3. Firewall izin veriyor mu?
sudo ufw status | grep 514
```

### Build sırasında network hatası

Eğer sunucu internete ulaşamıyorsa (air-gapped), başka bir ortamda build edip export edin:

```bash
# Build ortamında
docker compose build
docker save fortilens-api fortilens-nginx fortilens-collector > fortilens-images.tar

# Hedef sunucuda
docker load < fortilens-images.tar
docker compose up -d
```

### Disk dolu

```bash
# ClickHouse disk kullanımı
docker exec fortilens-clickhouse clickhouse-client \
  --password "$(grep CLICKHOUSE_PASSWORD .env | cut -d= -f2)" \
  --query "SELECT table, formatReadableSize(sum(bytes_on_disk)) FROM system.parts WHERE database='fortilens' AND active GROUP BY table"
```

TTL'i azaltmak için (varsayılan 30 gün → 15 gün):

```bash
docker exec fortilens-clickhouse clickhouse-client \
  --password "<pass>" \
  --query "ALTER TABLE fortilens.logs MODIFY TTL timestamp + INTERVAL 15 DAY"
```

### Admin şifresi kayboldu

```bash
docker exec fortilens-api python3 -c "
from app.core.auth import hash_password
import sqlite3
conn = sqlite3.connect('/data/fortilens.db')
conn.execute(\"UPDATE users SET password_hash = ? WHERE username = 'admin'\", (hash_password('yeni-sifre-123'),))
conn.commit()
print('OK')
"
docker restart fortilens-api
```

### API başlamıyor / "SECRET_KEY" hatası

`.env` içindeki `SECRET_KEY`, `ADMIN_PASSWORD` değerleri `change_me_*` formatında kalmış. Güçlü değerlerle değiştir:

```bash
sed -i "s|change_me_very_long_random_secret_key_min_32_chars|$(openssl rand -base64 48 | tr -dc 'a-zA-Z0-9' | head -c 64)|g" .env
sed -i "s|change_me_admin_password|$(openssl rand -base64 16 | tr -dc 'a-zA-Z0-9' | head -c 16)|g" .env
docker compose restart api
```

### Container sürekli restart oluyor

```bash
docker compose logs --tail 50 <servis-adı>
```

En yaygın sebepler:
- `CLICKHOUSE_PASSWORD` yanlış veya eksik
- Disk dolu (`/var/lib/docker`)
- Port çakışması (başka servis 80 veya 514 kullanıyor)

---

## Güncelleme

```bash
cd fortilens
git pull
docker compose build
docker compose up -d
```

Veritabanı şema değişiklikleri `database/migrations/` altındaki yeni dosyalarla otomatik uygulanır.

---

## Production İpuçları

### HTTPS (Reverse Proxy)

Doğrudan Docker stack HTTPS yapmaz. Önünde Caddy veya Nginx kullanın:

**Caddy örnek `Caddyfile`:**
```
fortilens.sirket.com {
    reverse_proxy localhost:80
}
```

Caddy otomatik Let's Encrypt sertifikası alır.

### Systemd servisi

```ini
# /etc/systemd/system/fortilens.service
[Unit]
Description=FortiLens Docker Compose
Requires=docker.service
After=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/home/ubuntu/fortilens
ExecStart=/usr/bin/docker compose up -d
ExecStop=/usr/bin/docker compose down

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable fortilens
```

### Backup

Günlük cron:
```bash
sudo crontab -e
# 0 2 * * * cd /path/to/fortilens && bash scripts/backup.sh >> /var/log/fortilens-backup.log 2>&1
```

### Monitoring

FortiLens kendi içinde Prometheus metric endpoint yayınlamaz (şimdilik). Docker-level izleme için:

```bash
docker stats fortilens-api fortilens-clickhouse fortilens-redis
```

---

## Daha Fazla

- Geliştirici kılavuzu: [CONTRIBUTING.md](../CONTRIBUTING.md)
- Mimari detaylar: [ARCHITECTURE.md](./ARCHITECTURE.md) *(opsiyonel — henüz yazılmadı)*
- API referansı: `http://<sunucu-ip>/api/docs` (FastAPI Swagger UI)
