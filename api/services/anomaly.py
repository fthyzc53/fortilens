"""
Anomali Tespiti Servisi
Her 30 saniyede bir çalışır, son 5-10 dakikadaki logları analiz eder.
Tespit edilen anomaliler ClickHouse + Redis'e yazılır.
"""
import json
import logging
from datetime import datetime, timezone

import redis

from ..core.config import settings

logger = logging.getLogger(__name__)

# Dedup TTL: aynı anomaliyi X saniye içinde tekrar üretme
DEDUP_TTL = {
    'port_scan':   300,   # 5 dk
    'brute_force': 300,
    'flood':       300,
    'data_exfil':  1800,  # 30 dk
    'new_device':  86400, # 24 saat
}

_redis: redis.Redis | None = None


def _get_redis() -> redis.Redis:
    global _redis
    if _redis is None:
        _redis = redis.Redis(
            host=settings.redis_host,
            port=settings.redis_port,
            password=settings.redis_password or None,
            decode_responses=True,
        )
    return _redis


def _get_ch():
    from . import clickhouse as ch
    return ch.get_client()


def _already_seen(fingerprint: str, anomaly_type: str) -> bool:
    """Redis'te dedup anahtarı varsa True döner."""
    try:
        r = _get_redis()
        return r.exists(f'fortilens:anom:{fingerprint}') > 0
    except Exception:
        return False


def _mark_seen(fingerprint: str, anomaly_type: str):
    try:
        r = _get_redis()
        ttl = DEDUP_TTL.get(anomaly_type, 300)
        r.setex(f'fortilens:anom:{fingerprint}', ttl, '1')
    except Exception:
        pass


def _save(anomalies: list[dict]):
    """ClickHouse'a yaz + Redis live queue'ya ekle."""
    if not anomalies:
        return
    client = _get_ch()
    rows = []
    for a in anomalies:
        rows.append([
            a['timestamp'], a.get('device_id', ''), a['anomaly_type'], a['severity'],
            a.get('src_ip', ''), a.get('dst_ip', ''), a.get('dst_port', 0),
            a.get('user', ''), a.get('src_name', ''),
            a['detail'], a.get('context_json', '{}'),
            a.get('score', 50), a.get('fingerprint', ''),
        ])
    try:
        client.insert(
            f'{settings.clickhouse_database}.anomalies',
            rows,
            column_names=[
                'timestamp', 'device_id', 'anomaly_type', 'severity',
                'src_ip', 'dst_ip', 'dst_port', 'user', 'src_name',
                'detail', 'context_json', 'score', 'fingerprint',
            ]
        )
    except Exception as e:
        logger.error("Anomali ClickHouse write hatası: %s", e)

    # Redis live queue — son 50 anomaliyi tut
    try:
        r = _get_redis()
        for a in anomalies:
            payload = json.dumps(a, default=str)
            r.lpush('fortilens:live_anomalies', payload)
        r.ltrim('fortilens:live_anomalies', 0, 49)
    except Exception as e:
        logger.error("Anomali Redis write hatası: %s", e)


# ─────────────────────────────────────────────────────────────────────────────
# TESPIT KURALLARI
# ─────────────────────────────────────────────────────────────────────────────

def _detect_port_scans(client, device_filter: str, p: dict) -> list[dict]:
    """Son 5 dk içinde AYNI hedefe 10+ farklı port deneyen kaynaklar.
    MITRE T1046 (Network Service Scanning). Eşik 15→10 (kurumsal kalibrasyon).
    Monitoring trafiği (Zabbix 10050/10051), IPv6 link-local, multicast hariç.
    Tek portta 10+ farklı hedef sorgulayan (scanner) cihazlar ayrı kuraldan yakalanır."""
    try:
        rows = client.query(f"""
            SELECT src_ip, dst_ip, device_id,
                   uniqExact(dst_port) AS unique_ports,
                   count() AS attempts,
                   any(src_name) AS src_name
            FROM {settings.clickhouse_database}.logs
            WHERE timestamp >= now() - INTERVAL 5 MINUTE
              AND log_subtype = 'forward'
              AND src_ip NOT LIKE 'fe80%%'
              AND dst_ip NOT LIKE 'ff%%'
              AND NOT endsWith(dst_ip, '.255')
              AND dst_ip NOT IN ('255.255.255.255')
              AND dst_port NOT IN (10050, 10051, 5353, 5355, 137, 138, 1900, 3702)
              {device_filter}
            GROUP BY src_ip, dst_ip, device_id
            HAVING unique_ports >= 10
            ORDER BY unique_ports DESC LIMIT 20
        """, parameters=p).result_rows
    except Exception as e:
        logger.debug("port_scan sorgu hatası: %s", e)
        return []

    results = []
    for src_ip, dst_ip, dev_id, unique_ports, attempts, src_name in rows:
        fp = f'port_scan:{dev_id}:{src_ip}:{dst_ip}'
        if _already_seen(fp, 'port_scan'):
            continue
        _mark_seen(fp, 'port_scan')
        results.append({
            'timestamp':    datetime.now(timezone.utc),
            'device_id':    dev_id,
            'anomaly_type': 'port_scan',
            'severity':     'critical' if unique_ports >= 50 else 'high' if unique_ports >= 20 else 'medium',
            'src_ip':       src_ip,
            'dst_ip':       dst_ip,
            'src_name':     src_name or '',
            'detail':       f'{src_ip} → {dst_ip} hedefine 5 dk içinde {unique_ports} farklı port taradı ({attempts} deneme)',
            'context_json': json.dumps({'unique_ports': unique_ports, 'attempts': attempts, 'dst_ip': dst_ip}),
            'score':        min(100, unique_ports * 3),
            'fingerprint':  fp,
        })
    return results


def _detect_brute_force(client, device_filter: str, p: dict) -> list[dict]:
    """Son 5 dk içinde aynı hedefe tekrarlanan engellenen/başarısız bağlantı.
    MITRE T1110 (Brute Force). Tiered eşik:
      - Auth portları (22, 3389, 445, 1433, 3306, 5432, 80, 443, 25, 110, 143, 993, 995): 10 deneme
      - Diğer portlar: 20 deneme
    action=deny/drop/block VE UTM block dahil (accept+utm_block ≠ başarılı oturum)."""
    try:
        rows = client.query(f"""
            SELECT src_ip, dst_ip, dst_port, device_id,
                   count() AS attempts,
                   any(user) AS usr,
                   if(dst_port IN (22, 3389, 445, 1433, 3306, 5432, 80, 443, 25, 110, 143, 993, 995), 'auth', 'other') AS port_type
            FROM {settings.clickhouse_database}.logs
            WHERE timestamp >= now() - INTERVAL 5 MINUTE
              AND (action IN ('deny','drop','block','blocked','reset')
                   OR utm_action IN ('block','blocked','reset'))
              AND dst_port > 0
              AND src_ip NOT LIKE 'fe80%%'
              AND dst_ip NOT LIKE 'ff%%'
              AND NOT endsWith(dst_ip, '.255')
              AND dst_ip NOT IN ('255.255.255.255')
              AND dst_port NOT IN (5353, 5355, 137, 138, 1900, 3702)
              {device_filter}
            GROUP BY src_ip, dst_ip, dst_port, device_id
            HAVING (port_type = 'auth' AND attempts >= 10) OR (port_type = 'other' AND attempts >= 20)
            ORDER BY attempts DESC LIMIT 20
        """, parameters=p).result_rows
    except Exception as e:
        logger.debug("brute_force sorgu hatası: %s", e)
        return []

    results = []
    for src_ip, dst_ip, dst_port, dev_id, attempts, usr, port_type in rows:
        fp = f'brute_force:{dev_id}:{src_ip}:{dst_ip}:{dst_port}'
        if _already_seen(fp, 'brute_force'):
            continue
        _mark_seen(fp, 'brute_force')
        sev = 'critical' if port_type == 'auth' and attempts >= 50 else ('high' if port_type == 'auth' or attempts >= 100 else 'medium')
        results.append({
            'timestamp':    datetime.now(timezone.utc),
            'device_id':    dev_id,
            'anomaly_type': 'brute_force',
            'severity':     sev,
            'src_ip':       src_ip,
            'dst_ip':       dst_ip,
            'dst_port':     dst_port,
            'user':         usr or '',
            'detail':       f'{src_ip} → {dst_ip}:{dst_port} ({port_type}) {attempts} başarısız bağlantı (5 dk)',
            'context_json': json.dumps({'attempts': attempts, 'dst_port': dst_port, 'port_type': port_type}),
            'score':        min(100, attempts * (3 if port_type == 'auth' else 1)),
            'fingerprint':  fp,
        })
    return results


def _detect_flood(client, device_filter: str, p: dict) -> list[dict]:
    """Son 5 dk içinde anormal çok bağlantı üreten kaynaklar (multi-tier).
    MITRE T1498 (Network Denial of Service). Kalibrasyon:
      - medium: 1000+ bağlantı VE 5+ hedef (anormal aktivite)
      - high:   5000+ bağlantı
      - critical: 10000+ bağlantı
    Monitoring/infrastructure trafiği hariç (Zabbix, mDNS, LLMNR, DNS, NTP, NetBIOS)."""
    try:
        rows = client.query(f"""
            SELECT src_ip, device_id, count() AS total,
                   uniqExact(dst_ip) AS unique_dsts,
                   any(src_name) AS src_name
            FROM {settings.clickhouse_database}.logs
            WHERE timestamp >= now() - INTERVAL 5 MINUTE
              AND log_subtype = 'forward'
              AND src_ip NOT LIKE 'fe80%%'
              AND dst_ip NOT LIKE 'ff%%'
              AND NOT endsWith(dst_ip, '.255')
              AND dst_port NOT IN (10050, 10051, 5353, 5355, 137, 138, 53, 123, 1900, 3702, 161, 162)
              {device_filter}
            GROUP BY src_ip, device_id
            HAVING total >= 1000 AND unique_dsts >= 5
            ORDER BY total DESC LIMIT 10
        """, parameters=p).result_rows
    except Exception as e:
        logger.debug("flood sorgu hatası: %s", e)
        return []

    results = []
    for src_ip, dev_id, total, unique_dsts, src_name in rows:
        fp = f'flood:{dev_id}:{src_ip}'
        if _already_seen(fp, 'flood'):
            continue
        _mark_seen(fp, 'flood')
        sev = 'critical' if total >= 10000 else 'high' if total >= 5000 else 'medium'
        results.append({
            'timestamp':    datetime.now(timezone.utc),
            'device_id':    dev_id,
            'anomaly_type': 'flood',
            'severity':     sev,
            'src_ip':       src_ip,
            'src_name':     src_name or '',
            'detail':       f'{src_ip} son 5 dk {total:,} bağlantı ({unique_dsts} hedef)',
            'context_json': json.dumps({'total': total, 'unique_dsts': unique_dsts, 'tier': sev}),
            'score':        min(100, total // 100),
            'fingerprint':  fp,
        })
    return results


def _detect_data_exfil(client, device_filter: str, p: dict) -> list[dict]:
    """Son 1 saatte anormal dış veri gönderimi (asimetrik + off-hours farkındalıklı).
    MITRE T1048 (Exfiltration Over Alternative Protocol).
      - Normal saat (06-22): 512 MB+ sent_delta (sum)
      - Off-hours (22-06): 256 MB+ (eşik yarıya)
      - Bonus asimetri bayrağı: sent_delta >= 10 × rcvd_delta → severity yükselir
    sent_delta kullanılır (FortiGate session delta); sum(sent_byte) kümülatif yanlışına sahip."""
    try:
        rows = client.query(f"""
            SELECT
                if(user != '', user, src_ip) AS identity,
                src_ip, device_id,
                sum(sent_delta) AS sent_total,
                sum(rcvd_delta) AS rcvd_total,
                any(user) AS usr,
                max(toHour(timestamp)) AS latest_hour
            FROM {settings.clickhouse_database}.logs
            WHERE timestamp >= now() - INTERVAL 60 MINUTE
              AND log_subtype = 'forward'
              AND dst_ip NOT LIKE '10.%%'
              AND dst_ip NOT LIKE '192.168.%%'
              AND dst_ip NOT LIKE '172.16.%%'
              AND dst_ip NOT LIKE '127.%%'
              AND dst_ip NOT LIKE 'fe80%%'
              AND sent_delta > 0
              {device_filter}
            GROUP BY identity, src_ip, device_id
            HAVING (latest_hour >= 22 OR latest_hour <= 6)
                     AND sent_total >= 268435456
                OR sent_total >= 536870912
            ORDER BY sent_total DESC LIMIT 10
        """, parameters=p).result_rows
    except Exception as e:
        logger.debug("data_exfil sorgu hatası: %s", e)
        return []

    results = []
    for identity, src_ip, dev_id, sent_total, rcvd_total, usr, latest_hour in rows:
        fp = f'data_exfil:{dev_id}:{src_ip}'
        if _already_seen(fp, 'data_exfil'):
            continue
        _mark_seen(fp, 'data_exfil')
        mb = round(sent_total / 1048576, 1)
        asym = (sent_total / max(rcvd_total, 1)) >= 10
        off_hours = latest_hour is not None and (latest_hour >= 22 or latest_hour <= 6)
        if asym and mb >= 1024:
            sev = 'critical'
        elif mb >= 2048 or (asym and off_hours):
            sev = 'high'
        else:
            sev = 'medium'
        flags = []
        if asym: flags.append('asimetrik')
        if off_hours: flags.append('off-hours')
        flag_s = f" [{','.join(flags)}]" if flags else ''
        results.append({
            'timestamp':    datetime.now(timezone.utc),
            'device_id':    dev_id,
            'anomaly_type': 'data_exfil',
            'severity':     sev,
            'src_ip':       src_ip,
            'user':         usr or '',
            'detail':       f'{identity} son 1sa {mb} MB dış veri{flag_s}',
            'context_json': json.dumps({'sent_mb': mb, 'sent_bytes': sent_total, 'rcvd_bytes': rcvd_total, 'asymmetric': asym, 'off_hours': off_hours}),
            'score':        min(100, int(mb / 10) + (20 if asym else 0) + (10 if off_hours else 0)),
            'fingerprint':  fp,
        })
    return results


def _detect_new_devices(client, device_filter: str, p: dict) -> list[dict]:
    """Son 10 dk içinde ilk kez görülen cihazlar (src_name varsa)."""
    try:
        rows = client.query(f"""
            SELECT src_ip, src_name, device_id, min(timestamp) AS first_ts
            FROM {settings.clickhouse_database}.logs
            WHERE timestamp >= now() - INTERVAL 10 MINUTE
              AND src_name != ''
              {device_filter}
            GROUP BY src_ip, src_name, device_id
        """, parameters=p).result_rows
    except Exception as e:
        logger.debug("new_device sorgu hatası: %s", e)
        return []

    results = []
    for src_ip, src_name, dev_id, first_ts in rows:
        fp = f'new_device:{src_ip}:{src_name}'
        if _already_seen(fp, 'new_device'):
            continue
        # Önceki 7 günde bu cihaz hiç görüldü mü?
        try:
            prev = client.query(f"""
                SELECT count() FROM {settings.clickhouse_database}.logs
                WHERE timestamp < now() - INTERVAL 10 MINUTE
                  AND timestamp >= now() - INTERVAL 7 DAY
                  AND src_ip = {{ip:String}} AND src_name = {{name:String}}
                LIMIT 1
            """, parameters={'ip': src_ip, 'name': src_name}).first_row
            if prev and prev[0] > 0:
                _mark_seen(fp, 'new_device')  # bilinen cihaz, sustur
                continue
        except Exception:
            continue
        _mark_seen(fp, 'new_device')
        results.append({
            'timestamp':    datetime.now(timezone.utc),
            'device_id':    dev_id,
            'anomaly_type': 'new_device',
            'severity':     'low',
            'src_ip':       src_ip,
            'src_name':     src_name,
            'detail':       f'Yeni cihaz görüldü: {src_name} ({src_ip})',
            'context_json': json.dumps({'src_name': src_name}),
            'score':        30,
            'fingerprint':  fp,
        })
    return results


# ─────────────────────────────────────────────────────────────────────────────
# ANA DÖNGÜ
# ─────────────────────────────────────────────────────────────────────────────

def run_detection(device_id: str | None = None):
    """Tüm anomali tespit kurallarını çalıştır. Her 30 sn'de bir çağrılır."""
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    p = {'device_id': device_id or ''}
    try:
        client = _get_ch()
        anomalies = []
        anomalies += _detect_port_scans(client, device_filter, p)
        anomalies += _detect_brute_force(client, device_filter, p)
        anomalies += _detect_flood(client, device_filter, p)
        anomalies += _detect_data_exfil(client, device_filter, p)
        anomalies += _detect_new_devices(client, device_filter, p)
        if anomalies:
            logger.info("Anomali tespit edildi: %d adet", len(anomalies))
            _save(anomalies)
    except Exception as e:
        logger.error("run_detection hatası: %s", e)


def get_recent_anomalies(device_id: str | None, hours: int = 24, limit: int = 100) -> list[dict]:
    """Son N saatin anomalilerini ClickHouse'dan döndür."""
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    p = {'hours': hours, 'device_id': device_id or '', 'limit': limit}
    try:
        client = _get_ch()
        rows = client.query(f"""
            SELECT timestamp, device_id, anomaly_type, severity,
                   src_ip, dst_ip, dst_port, user, src_name, detail, score
            FROM {settings.clickhouse_database}.anomalies
            WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
              {device_filter}
            ORDER BY timestamp DESC
            LIMIT {{limit:Int32}}
        """, parameters=p).result_rows
        return [
            {
                'timestamp':    str(r[0]),
                'device_id':    r[1],
                'anomaly_type': r[2],
                'severity':     r[3],
                'src_ip':       r[4],
                'dst_ip':       r[5],
                'dst_port':     r[6],
                'user':         r[7],
                'src_name':     r[8],
                'detail':       r[9],
                'score':        r[10],
            }
            for r in rows
        ]
    except Exception as e:
        logger.error("get_recent_anomalies hatası: %s", e)
        return []


def get_live_stats(device_id: str | None = None) -> dict:
    """SSE için anlık istatistikler — son 5 ve 60 dk."""
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    p = {'device_id': device_id or ''}
    try:
        client = _get_ch()
        row = client.query(f"""
            SELECT
                countIf(timestamp >= now() - INTERVAL 5 MINUTE)   AS last5,
                countIf(timestamp >= now() - INTERVAL 60 MINUTE)  AS last60,
                countIf(action IN ('deny','drop','block','blocked','reset')
                        AND timestamp >= now() - INTERVAL 60 MINUTE) AS blocked60
            FROM {settings.clickhouse_database}.logs
            WHERE timestamp >= now() - INTERVAL 60 MINUTE
              AND log_subtype = 'forward'
              {device_filter}
        """, parameters=p).first_row

        anom_row = client.query(f"""
            SELECT
                countIf(timestamp >= now() - INTERVAL 60 MINUTE)  AS last_hour,
                countIf(severity IN ('critical','high')
                        AND timestamp >= now() - INTERVAL 60 MINUTE) AS high_sev
            FROM {settings.clickhouse_database}.anomalies
            WHERE timestamp >= now() - INTERVAL 60 MINUTE
              {device_filter}
        """, parameters=p).first_row

        logs5  = row[0] if row else 0
        logs60 = row[1] if row else 0
        return {
            'logs_per_min':      round(logs5 / 5) if logs5 else 0,
            'logs_last_hour':    logs60,
            'blocked_last_hour': row[2] if row else 0,
            'anomalies_last_hour': anom_row[0] if anom_row else 0,
            'high_anomalies':    anom_row[1] if anom_row else 0,
        }
    except Exception as e:
        logger.error("get_live_stats hatası: %s", e)
        return {}
