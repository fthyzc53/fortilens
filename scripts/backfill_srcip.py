"""
src_ip backfill: eski loglarda src_ip boş kaldı (parser bug).
INSERT SELECT ile src_ip'yi raw_log'dan çıkarıp yeni kayıt ekler,
eski boş kayıtları ALTER TABLE DELETE ile temizler.

Çalıştır (VM üzerinde):
  docker exec fortilens-api python3 /scripts/backfill_srcip.py
"""
import os
import sys
import clickhouse_connect

CH_HOST = os.environ.get('CLICKHOUSE_HOST', 'fortilens-clickhouse')
CH_DB   = os.environ.get('CLICKHOUSE_DATABASE', 'fortilens')
CH_USER = os.environ.get('CLICKHOUSE_USER', 'default')
CH_PASS = os.environ.get('CLICKHOUSE_PASSWORD')
if not CH_PASS:
    raise RuntimeError('CLICKHOUSE_PASSWORD env değişkeni set edilmeli')

client = clickhouse_connect.get_client(
    host=CH_HOST, database=CH_DB,
    username=CH_USER, password=CH_PASS,
    query_limit=0, send_receive_timeout=600
)

total = client.query(
    f"SELECT count() FROM {CH_DB}.logs WHERE src_ip = '' AND raw_log != ''"
).first_row[0]
print(f"Backfill edilecek kayıt: {total:,}", flush=True)

if total == 0:
    print("Yapılacak iş yok.")
    sys.exit(0)

# 1. Adım: src_ip dolu yeni kayıtları INSERT et
print("Adım 1/2: INSERT SELECT çalışıyor...", flush=True)
client.command(f"""
INSERT INTO {CH_DB}.logs
SELECT
  timestamp, device_id, device_name, collector_ip, log_id,
  log_type, log_subtype, level, severity, user,
  extract(raw_log, 'srcip=([0-9.]+)') AS src_ip,
  src_port, dst_ip, dst_port,
  src_country, dst_country, src_interface, dst_interface,
  proto, action, policy_id, policy_name,
  sent_byte, rcvd_byte, sent_pkt, rcvd_pkt,
  duration, session_id, duration_delta, sent_delta, rcvd_delta,
  app, app_cat, app_risk, hostname, url,
  utm_action, threat, threat_level, cat_desc,
  src_geo_country, dst_geo_country, raw_log, log_source
FROM {CH_DB}.logs
WHERE src_ip = '' AND raw_log != ''
""")
print("  INSERT tamamlandı.", flush=True)

# 2. Adım: eski boş src_ip kayıtlarını sil
print("Adım 2/2: Eski boş kayıtlar siliniyor (async mutation)...", flush=True)
client.command(f"""
ALTER TABLE {CH_DB}.logs DELETE
WHERE src_ip = '' AND raw_log != ''
""")
print("  DELETE mutation gönderildi (arka planda çalışır).", flush=True)

print(f"\nTamamlandı. {total:,} kayıt yeniden işlendi.")
print("Not: DELETE mutation birkaç dakika sürebilir. OPTIMIZE TABLE ile hızlandırabilirsiniz.")
