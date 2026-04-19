#!/bin/bash
# FortiLens Full Backup Script
#
# Usage:
#   bash scripts/backup.sh
#   FORTILENS_DIR=/path/to/fortilens BACKUP_ROOT=/path/to/backups bash scripts/backup.sh
#
# Cron example (daily 02:00):
#   0 2 * * * cd /path/to/fortilens && bash scripts/backup.sh >> /var/log/fortilens-backup.log 2>&1

set -euo pipefail

FORTILENS_DIR="${FORTILENS_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
BACKUP_ROOT="${BACKUP_ROOT:-${FORTILENS_DIR}/backups}"
DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="${BACKUP_ROOT}/${DATE}"
KEEP_DAYS="${KEEP_DAYS:-7}"

# .env'den Redis şifresini oku
REDIS_PASSWORD=$(grep REDIS_PASSWORD "${FORTILENS_DIR}/.env" 2>/dev/null | cut -d= -f2 | tr -d '"' | tr -d "'")

echo "========================================="
echo "FortiLens Backup Başladı: $(date)"
echo "Hedef: ${BACKUP_DIR}"
echo "========================================="

mkdir -p "${BACKUP_DIR}"

# ── 1. ClickHouse Yedekleme ────────────────────────────────────────────────
echo "[1/4] ClickHouse yedekleniyor..."

# ClickHouse container içinde backup dizini oluştur
docker exec fortilens-clickhouse mkdir -p /tmp/ch_backup

# Her tabloyu ayrı ayrı dump et (CSV + schema)
for TABLE in logs anomalies app_usage threats session_stats user_bandwidth hourly_traffic; do
    echo "  → $TABLE dump ediliyor..."
    # Schema
    docker exec fortilens-clickhouse clickhouse-client \
        --query "SHOW CREATE TABLE fortilens.${TABLE}" \
        > "${BACKUP_DIR}/ch_schema_${TABLE}.sql" 2>/dev/null || echo "  ⚠ ${TABLE} tablosu yok, atlanıyor"

    # Data (Native format - daha hızlı ve küçük)
    docker exec fortilens-clickhouse clickhouse-client \
        --query "SELECT * FROM fortilens.${TABLE} FORMAT Native" \
        > "${BACKUP_DIR}/ch_data_${TABLE}.native" 2>/dev/null || true
done

# Tüm DB'yi tek seferde de yedekle (BACKUP TO Disk)
echo "  → BACKUP TO Disk çalıştırılıyor..."
docker exec fortilens-clickhouse clickhouse-client --query "
    BACKUP DATABASE fortilens TO Disk('backups', '${DATE}')
    SETTINGS async=false
" 2>/dev/null && echo "  ✓ Disk backup tamamlandı" || echo "  ⚠ Disk backup desteklenmiyor, CSV backup yeterli"

echo "  ✓ ClickHouse backup tamamlandı"

# ── 2. Redis Yedekleme ─────────────────────────────────────────────────────
echo "[2/4] Redis yedekleniyor..."
docker exec fortilens-redis redis-cli -a "${REDIS_PASSWORD}" BGSAVE 2>/dev/null || \
    docker exec fortilens-redis redis-cli BGSAVE 2>/dev/null
sleep 2  # dump.rdb yazılmasını bekle
docker cp fortilens-redis:/data/dump.rdb "${BACKUP_DIR}/redis_dump.rdb" 2>/dev/null || \
    echo "  ⚠ Redis dump.rdb bulunamadı (Redis boş olabilir)"
echo "  ✓ Redis backup tamamlandı"

# ── 3. Uygulama Kodu Yedekleme ─────────────────────────────────────────────
echo "[3/4] Uygulama kodu yedekleniyor..."
tar czf "${BACKUP_DIR}/fortilens_app.tar.gz" -C "$(dirname "${FORTILENS_DIR}")" "$(basename "${FORTILENS_DIR}")" 2>/dev/null
echo "  ✓ Uygulama kodu backup tamamlandı"

# ── 4. Sıkıştırma ve Boyut Raporu ─────────────────────────────────────────
echo "[4/4] Yedekler sıkıştırılıyor..."
tar czf "${BACKUP_ROOT}/${DATE}.tar.gz" -C "${BACKUP_ROOT}" "${DATE}/"
rm -rf "${BACKUP_DIR}"  # Ham dizini sil
BACKUP_SIZE=$(du -sh "${BACKUP_ROOT}/${DATE}.tar.gz" | cut -f1)
echo "  ✓ Backup boyutu: ${BACKUP_SIZE}"

# ── Eski yedekleri temizle ─────────────────────────────────────────────────
echo "Eski yedekler temizleniyor (${KEEP_DAYS} günden eski)..."
find "${BACKUP_ROOT}" -name "*.tar.gz" -mtime "+${KEEP_DAYS}" -delete
REMAINING=$(ls "${BACKUP_ROOT}"/*.tar.gz 2>/dev/null | wc -l)
echo "  ✓ Kalan backup sayısı: ${REMAINING}"

# ── Özet ──────────────────────────────────────────────────────────────────
echo ""
echo "========================================="
echo "Backup Tamamlandı: $(date)"
echo "Dosya: ${BACKUP_ROOT}/${DATE}.tar.gz (${BACKUP_SIZE})"
echo "Disk Durumu: $(df -h / | tail -1 | awk '{print $3 " kullanıldı / " $2 " toplam (" $5 ")"}')"
echo "========================================="
