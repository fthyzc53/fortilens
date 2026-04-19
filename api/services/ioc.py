"""
IOC (Indicator of Compromise) servisi — Yerel Davranışsal Analiz.
Harici API gerekmez. Kendi ClickHouse verilerinden tehdit skoru hesaplar.
Shodan InternetDB zenginleştirmesi frontend (tarayıcı) tarafından yapılır.
"""
import ipaddress
import logging
from typing import Optional

from ..core.config import settings

logger = logging.getLogger(__name__)


def _is_private(ip: str) -> bool:
    """RFC1918 / loopback / link-local → iç ağ"""
    try:
        addr = ipaddress.ip_address(ip)
        return addr.is_private or addr.is_loopback or addr.is_link_local or addr.is_multicast
    except ValueError:
        return True


def analyze_ip(device_id: Optional[str], ip: str, hours: int = 24) -> dict:
    """
    Tek bir harici IP için ClickHouse verisinden davranışsal analiz.
    Bu ağda iç kullanıcılar dışa bağlanıyor → dst_ip = harici sunucu.
    Skor 0-100: yüksek = şüpheli/riskli bağlantı hedefi.
    """
    from . import clickhouse as ch
    client = ch.get_client()
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    params = {'ip': ip, 'hours': hours, 'device_id': device_id or ''}

    if _is_private(ip):
        return {'ip': ip, 'private': True, 'risk_score': 0}

    # Bu harici IP'ye yapılan bağlantı istatistikleri
    row = client.query(f"""
        SELECT
            count()                                                         AS total,
            countIf(action IN ('deny','drop','block','blocked','reset'))    AS blocked,
            uniqExact(src_ip)                                               AS unique_src,
            uniqExact(dst_port)                                             AS unique_ports,
            groupUniqArray(3)(dst_port)                                     AS sample_ports,
            any(dst_country)                                                AS country,
            min(timestamp)                                                  AS first_seen,
            max(timestamp)                                                  AS last_seen
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND dst_ip = {{ip:String}}
          {device_filter}
    """, parameters=params).first_row

    if not row or row[0] == 0:
        return {'ip': ip, 'private': False, 'risk_score': 0, 'no_data': True}

    total, blocked, unique_src, unique_ports, sample_ports, country, first_seen, last_seen = row
    block_rate = (blocked / total * 100) if total else 0

    # UTM/IDS uyarıları bu hedef IP için
    threat_row = client.query(f"""
        SELECT count(), groupUniqArray(3)(threat)
        FROM {settings.clickhouse_database}.threats
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND dst_ip = {{ip:String}}
          {device_filter}
    """, parameters=params).first_row
    threat_count = threat_row[0] if threat_row else 0
    threats_seen = list(threat_row[1]) if threat_row and threat_row[1] else []

    # Risk skoru (0-100)
    score_block   = min(block_rate * 0.4, 35)          # Engelleme oranı → max 35 puan
    score_ports   = min(unique_ports * 2.0, 25)        # Çok porta bağlantı (tünel/sızdırma?) → max 25 puan
    score_spread  = min(unique_src * 2.0, 20)          # Çok iç IP bu adrese gidiyorsa → max 20 puan
    score_threat  = min(threat_count * 5, 20)          # IPS/AV uyarısı → max 20 puan
    risk_score = int(min(score_block + score_ports + score_spread + score_threat, 100))

    # Etiketler
    tags = []
    if block_rate >= 70:    tags.append('Çoğunlukla Engellendi')
    if unique_ports >= 5:   tags.append('Çok Portlu Bağlantı')
    if unique_src >= 5:     tags.append('Çok Kaynaklı')
    if threat_count > 0:    tags.append('IPS/AV Tetikledi')
    if total >= 500:        tags.append('Yüksek Hacim')

    return {
        'ip':           ip,
        'private':      False,
        'risk_score':   risk_score,
        'country':      country or '',
        'total':        total,
        'blocked':      blocked,
        'block_rate':   round(block_rate, 1),
        'unique_src':   unique_src,
        'unique_ports': unique_ports,
        'sample_ports': list(sample_ports) if sample_ports else [],
        'utm_hits':     0,
        'threat_count': threat_count,
        'threats_seen': threats_seen,
        'tags':         tags,
        'first_seen':   str(first_seen) if first_seen else None,
        'last_seen':    str(last_seen) if last_seen else None,
    }


def scan_top_ips(device_id: Optional[str], hours: int = 24, limit: int = 50) -> list[dict]:
    """
    En çok bağlantı alan / en çok engellenen harici dst_ip'leri analiz eder.
    Bu ağ topolojisinde iç→dış trafik: dst_ip = harici sunucu.
    """
    from . import clickhouse as ch
    client = ch.get_client()
    device_filter = "AND device_id = {device_id:String}" if device_id else ""

    rows = client.query(f"""
        SELECT
            dst_ip,
            count()                                                         AS total,
            countIf(action IN ('deny','drop','block','blocked','reset'))    AS blocked
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND dst_ip != ''
          {device_filter}
        GROUP BY dst_ip
        HAVING total >= 3
        ORDER BY blocked DESC, total DESC
        LIMIT {{limit:Int32}}
    """, parameters={'hours': hours, 'device_id': device_id or '', 'limit': limit * 3}).result_rows

    external_ips = [r[0] for r in rows if not _is_private(r[0])][:limit]

    results = []
    for ip in external_ips:
        results.append(analyze_ip(device_id, ip, hours))

    return sorted(results, key=lambda x: x.get('risk_score', 0), reverse=True)
