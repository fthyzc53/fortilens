"""
FortiGate syslog parser.
Orijinal: pairs34/loganalyzer — multi-device desteği ile port edildi.
"""
import re
import logging
from datetime import datetime
from typing import Optional

logger = logging.getLogger(__name__)

# FortiGate key=value regex (quoted ve unquoted değerler)
KV_PATTERN = re.compile(r'(\w+)=(?:"([^"]*)"|(\S+))')

SEVERITY_MAP = {
    'emergency': 'critical', 'alert': 'critical', 'critical': 'critical',
    'error': 'high',
    'warning': 'medium',
    'notice': 'low', 'information': 'low',
    'debug': 'info', 'notification': 'info',
}


class FortiGateParser:
    def parse(self, raw: str) -> Optional[dict]:
        """Ham syslog satırını parse et, schema dict döndür."""
        try:
            kv = self._extract_kv(raw)
            if not kv:
                return None
            return self._to_schema(kv, raw)
        except Exception as e:
            logger.debug("Parse hatası: %s | log: %.100s", e, raw)
            return None

    def _extract_kv(self, raw: str) -> dict:
        return {k: (v1 if v1 != '' else v2)
                for k, v1, v2 in KV_PATTERN.findall(raw)}

    def _to_schema(self, kv: dict, raw: str) -> dict:
        # Zaman damgası
        ts_str = kv.get('date', '') + ' ' + kv.get('time', '')
        try:
            ts = datetime.strptime(ts_str.strip(), '%Y-%m-%d %H:%M:%S')
        except ValueError:
            ts = datetime.utcnow()

        # device_id: devname öncelikli, yoksa srcip, yoksa unknown
        device_id = (kv.get('devname') or kv.get('srcip') or 'unknown').lower()
        device_name = kv.get('devname', device_id)

        # Kullanıcı: user → srcuser → dstunauthuser → unauthuser; N/A değerlerini temizle
        _NA = {'n/a', 'na', '-', 'none', 'unknown'}
        def _clean(v): return '' if (v or '').strip().lower() in _NA else (v or '')
        user = (_clean(kv.get('user')) or _clean(kv.get('srcuser'))
                or _clean(kv.get('dstunauthuser')) or _clean(kv.get('unauthuser')) or '')

        # Hostname: hostname → sni → dstname
        hostname = kv.get('hostname') or kv.get('sni') or kv.get('dstname') or ''

        severity_raw = kv.get('level', 'information').lower()
        severity = SEVERITY_MAP.get(severity_raw, 'info')

        return {
            'timestamp':      ts,
            'device_id':      device_id,
            'device_name':    device_name,
            'collector_ip':   '',
            'log_id':         kv.get('logid', ''),
            'log_type':       kv.get('type', '').lower(),
            'log_subtype':    kv.get('subtype', '').lower(),
            'level':          severity_raw,
            'severity':       severity,
            'user':           user,
            'src_ip':         kv.get('srcip', ''),
            'src_port':       self._int(kv.get('srcport', 0)),
            'dst_ip':         kv.get('dstip', ''),
            'dst_port':       self._int(kv.get('dstport', 0)),
            'src_country':    kv.get('srccountry', ''),
            'dst_country':    kv.get('dstcountry', ''),
            'src_interface':  kv.get('srcintf', ''),
            'dst_interface':  kv.get('dstintf', ''),
            'proto':          kv.get('proto', ''),
            'action':         kv.get('action', '').lower(),
            'policy_id':      self._int(kv.get('policyid', 0)),
            'policy_name':    kv.get('policyname', ''),
            'sent_byte':      self._int(kv.get('sentbyte', 0)),
            'rcvd_byte':      self._int(kv.get('rcvdbyte', 0)),
            'sent_pkt':       self._int(kv.get('sentpkt', 0)),
            'rcvd_pkt':       self._int(kv.get('rcvdpkt', 0)),
            'duration':       self._int(kv.get('duration', 0)),
            'session_id':     self._int(kv.get('sessionid', 0)),
            'duration_delta': self._int(kv.get('durationdelta', 0)),
            'sent_delta':     self._int(kv.get('sentdelta', 0)),
            'rcvd_delta':     self._int(kv.get('rcvddelta', 0)),
            'app':            kv.get('app', ''),
            'app_cat':        kv.get('appcat', ''),
            'app_risk':       kv.get('apprisk', ''),
            'hostname':       hostname,
            'url':            kv.get('url', '')[:2000],
            'utm_action':     kv.get('utmaction', '').lower(),
            'threat':         kv.get('threat', ''),
            'threat_level':   kv.get('threatlevel', '').lower(),
            'cat_desc':       kv.get('catdesc', ''),
            'src_geo_country': kv.get('srccountry', ''),
            'dst_geo_country': kv.get('dstcountry', ''),
            # Cihaz / OS / MAC alanları (v1.1)
            'src_name':       kv.get('srcname', ''),
            'os_name':        kv.get('osname', ''),
            'os_version':     kv.get('srcswversion', ''),
            'hw_vendor':      kv.get('srchwvendor', ''),
            'src_mac':        kv.get('srcmac') or kv.get('mastersrcmac', ''),
            'auth_source':    kv.get('unauthusersource', ''),
            'service_name':   kv.get('service', ''),
            'raw_log':        raw[:4000],
            'log_source':     'syslog',
        }

    @staticmethod
    def _int(val) -> int:
        try:
            return int(val)
        except (TypeError, ValueError):
            return 0
