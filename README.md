# FortiLens

> Multi-device FortiGate syslog analyzer — real-time anomaly detection, traffic visualization, and compliance reporting in a single self-hosted platform.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)

FortiLens, 10–50 FortiGate cihazından gelen syslog verilerini merkezi olarak toplayıp anlık analiz eden, **SIEM değil operasyonel izleme** odaklı bir platformdur. Tek bir Docker Compose stack olarak kurulur, harici SaaS bağımlılığı yoktur.

![FortiLens Dashboard](docs/screenshots/dashboard.png)

---

## Özellikler

- 🔍 **Multi-device** — Birden fazla FortiGate cihazını tek arayüzde izle
- ⚡ **Real-time** — Server-Sent Events (SSE) ile canlı anomali akışı
- 🚨 **Anomali tespiti** — Port scan, brute force, flood, data exfiltration, yeni cihaz, WAN saturasyonu
- 📊 **Zengin dashboard** — KPI kartları, trafik trendi, ülke haritası, uygulama analizi
- 🌍 **Coğrafi izleme** — IP geolocation ile tehdit haritası
- 📑 **Compliance raporları** — ISO 27001 / GDPR / KVKK uyumlu yönetim özeti (HTML/PDF)
- 🧩 **Log Explorer** — Ham log sorgulama, filtreleme, arama
- 👥 **RBAC** — admin / operator / viewer rolleri, JWT + captcha auth
- 🐳 **Self-hosted** — Tüm yığın tek `docker compose up` ile

## Mimari

```
FortiGate (UDP 514) → Collector → Redis (queue) → Worker → ClickHouse (OLAP)
                                    ↓
                              FastAPI (backend) ← → React (frontend) → Nginx
                                    ↓
                              SQLite (users, alerts)
```

| Bileşen | Teknoloji |
|---------|-----------|
| Log Collector | Python (asyncio UDP listener) |
| Queue | Redis 7 |
| Storage | ClickHouse (logs, 30 gün TTL, LZ4 compression) |
| Metadata | SQLite (users, devices, alert rules) |
| Backend | FastAPI + Pydantic |
| Frontend | React 18 + TypeScript + Vite + TailwindCSS |
| Reverse proxy | Nginx |

---

## Hızlı Kurulum (Ubuntu 22.04 / Debian 12)

Temiz bir Linux sunucuda (min 4 GB RAM, 100 GB disk önerilir):

```bash
git clone https://github.com/fthyzc53/fortilens.git
cd fortilens
sudo bash install.sh
```

Script otomatik olarak:
- Docker ve Docker Compose kurar
- Güçlü rastgele şifreler üretir (`.env` dosyasına yazılır)
- UFW firewall'u yapılandırır (SSH + HTTP + UDP 514)
- Servisleri build edip başlatır
- Kurulumu test eder

Kurulum bitince admin şifresi terminal ekranına yazılır. Web UI: `http://<sunucu-ip>`

---

## Manuel Kurulum

Kendi Docker ortamında, mevcut bir sunucuya eklemek için:

### 1. Gerekli yazılım
- Docker Engine ≥ 20.10
- Docker Compose V2
- Port 80, 514/UDP sunucuda açık

### 2. Repo'yu al
```bash
git clone https://github.com/fthyzc53/fortilens.git
cd fortilens
```

### 3. `.env` oluştur
```bash
cp .env.example .env
```

`.env` dosyasını düzenle — **değiştirilmesi ZORUNLU** alanlar:

```env
CLICKHOUSE_PASSWORD=<güçlü-rastgele-şifre>
REDIS_PASSWORD=<güçlü-rastgele-şifre>
SECRET_KEY=<minimum-32-karakter-rastgele-string>
ADMIN_PASSWORD=<güçlü-admin-şifresi>
```

Şifre üretmek için:
```bash
openssl rand -base64 24 | tr -dc 'a-zA-Z0-9' | head -c 32
```

### 4. Kernel: unprivileged port ayarı (514 < 1024 için)
```bash
echo "net.ipv4.ip_unprivileged_port_start=514" | sudo tee -a /etc/sysctl.conf
sudo sysctl -p
```

### 5. Build + başlat
```bash
docker compose build
docker compose up -d
```

### 6. Sağlık kontrolü
```bash
curl http://localhost/api/health
# {"status":"ok"}
```

---

## FortiGate Syslog Yapılandırması

FortiGate cihazında **CLI** üzerinden:

```
config log syslogd setting
    set status enable
    set server "<FORTILENS_SUNUCU_IP>"
    set port 514
    set mode udp
    set facility local7
    set format default
    set source-ip "<FORTIGATE_İÇ_IP>"
end
```

**GUI üzerinden:**
- `Log & Report` → `Log Settings` → `Send Logs to Syslog`
- Server: FortiLens sunucu IP'si
- Port: 514, Protocol: UDP

Doğrulama:
```
execute log fortianalyzer test-connectivity
diagnose sniffer packet any "host <FORTILENS_IP> and port 514" 4 10
```

İlk log gelir gelmez cihaz otomatik olarak FortiLens Device listesine eklenir.

---

## İlk Giriş

1. Tarayıcıda `http://<sunucu-ip>` aç
2. Kullanıcı adı: `admin`
3. Şifre: `.env` içindeki `ADMIN_PASSWORD` değeri (ya da install.sh terminalde gösterdi)
4. Güvenlik kodunu (captcha) gir, giriş yap

**İlk yapılması gerekenler:**
- Ayarlar → Kullanıcılar → şifreni değiştir veya ek operator/viewer hesapları oluştur
- Alarmlar → tehdit eşiklerini ihtiyacına göre ayarla

---

## Ortam Değişkenleri Referansı

| Değişken | Varsayılan | Açıklama |
|----------|-----------|----------|
| `CLICKHOUSE_DATABASE` | `fortilens` | ClickHouse DB adı |
| `CLICKHOUSE_USER` | `default` | ClickHouse kullanıcı |
| `CLICKHOUSE_PASSWORD` | **zorunlu** | ClickHouse şifresi |
| `REDIS_PASSWORD` | **zorunlu** | Redis şifresi |
| `SECRET_KEY` | **zorunlu** | JWT imzalama anahtarı (min 32 char) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | Access token ömrü |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `7` | Refresh token ömrü |
| `ADMIN_USERNAME` | `admin` | İlk admin kullanıcısı |
| `ADMIN_PASSWORD` | **zorunlu** | İlk admin şifresi |
| `SMTP_HOST/PORT/USER/PASSWORD` | boş | Email alert için SMTP ayarları |
| `BATCH_SIZE` | `2000` | Worker batch boyutu |
| `FLUSH_INTERVAL` | `5` | Batch flush aralığı (saniye) |
| `ALERT_CHECK_INTERVAL` | `60` | Alarm kontrolü sıklığı |
| `CORS_ALLOWED_ORIGINS` | `http://localhost` | Virgülle ayrılmış CORS origin listesi |
| `LOG_LEVEL` | `INFO` | DEBUG/INFO/WARNING/ERROR |

**Not:** `SECRET_KEY` değeri `change_me`, `default`, `secret` gibi zayıf değerler olursa API başlatırken hata verir (fail-fast güvenlik).

---

## Anomali Kuralları

| Kural | Eşik | Not |
|-------|------|-----|
| `port_scan` | 5 dk içinde aynı src→dst'ye 10+ farklı port | Monitoring portları hariç |
| `brute_force` | 5 dk içinde aynı src→dst:port'a auth portlarında 10, diğerlerinde 20 engel | `deny/drop/block/reset` aksiyonlar |
| `flood` | 5 dk içinde 1000+ bağlantı VE 5+ farklı hedef | DNS/NTP/NetBIOS hariç |
| `data_exfil` | 1 saatte 512 MB+ dış veri gönderimi | Off-hours 256 MB, asimetri (10× sent:rcvd) |
| `new_device` | Son 7 günde görülmemiş src_name | 24 saat dedup |

Her kural Redis dedup ile tekrarları filtreler, ClickHouse `anomalies` tablosuna yazar.

---

## Güncelleme

```bash
git pull
docker compose build
docker compose up -d
```

Veritabanı şema migration'ları `database/migrations/` altında, ilk container başlatmada otomatik uygulanır.

---

## Yedekleme

`scripts/backup.sh` örnek bir backup script'i içerir. Günlük cron ile:

```bash
sudo crontab -e
# 0 2 * * * /path/to/fortilens/scripts/backup.sh
```

İçerik: ClickHouse tablo dump'ları (Native format) + Redis snapshot + SQLite + config.

---

## Sorun Giderme

**Loglar gelmiyor:**
```bash
# Collector'ın 514 UDP'yi dinlediğini doğrula
docker compose logs collector | tail
sudo tcpdump -nn -i any 'udp port 514'
```

**ClickHouse disk dolu:**
```bash
docker exec fortilens-clickhouse clickhouse-client --query "SELECT formatReadableSize(sum(bytes_on_disk)) FROM system.parts WHERE database='fortilens'"
```
TTL varsayılan 30 gün. `database/migrations/` dosyasından değiştirilebilir.

**Admin şifresini unuttum:**
```bash
docker exec fortilens-api python3 -c "
from app.core.auth import hash_password
import sqlite3
conn = sqlite3.connect('/data/fortilens.db')
conn.execute(\"UPDATE users SET password_hash = ? WHERE username = 'admin'\", (hash_password('yeni-sifre'),))
conn.commit()
"
docker restart fortilens-api
```

---

## Katkıda Bulunma

PR'lar hoş geldin. Büyük değişiklikler için önce issue aç. Kodlama standartları için `CONTRIBUTING.md` dosyasına bakın.

## Lisans

[MIT](LICENSE) — tamamen ücretsiz, ticari kullanıma uygun.

## Destek

- 🐛 Sorunlar: [GitHub Issues](https://github.com/fthyzc53/fortilens/issues)
- 💬 Tartışma: [GitHub Discussions](https://github.com/fthyzc53/fortilens/discussions)
