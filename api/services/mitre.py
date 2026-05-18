"""MITRE ATT&CK klasifikasyon servisi.

FortiGate UTM/IPS log'larındaki `threat`, `app`, `log_type`, `utm_action` alanlarını
pattern matching ile bilinen MITRE ATT&CK Enterprise teknikleri ile eşler.

Basit, deterministik, hızlı — her satır için bir kez çağrılır.
Eşleşme yoksa boş liste döner (UI'da rozet gösterilmez).
"""
from __future__ import annotations
import re
from typing import Optional

# ─────────────────────────────────────────────────────────────────────────────
# MITRE ATT&CK Enterprise — FortiGate UTM context'inde en sık karşılaşılan teknikler
# Kaynak: attack.mitre.org/techniques (Enterprise v14)
# ─────────────────────────────────────────────────────────────────────────────
TECHNIQUES: dict[str, dict] = {
    'T1110': {'id': 'T1110', 'name': 'Brute Force',                       'tactic': 'Credential Access'},
    'T1190': {'id': 'T1190', 'name': 'Exploit Public-Facing Application', 'tactic': 'Initial Access'},
    'T1046': {'id': 'T1046', 'name': 'Network Service Discovery',         'tactic': 'Discovery'},
    'T1498': {'id': 'T1498', 'name': 'Network Denial of Service',         'tactic': 'Impact'},
    'T1499': {'id': 'T1499', 'name': 'Endpoint Denial of Service',        'tactic': 'Impact'},
    'T1041': {'id': 'T1041', 'name': 'Exfiltration over C2 Channel',      'tactic': 'Exfiltration'},
    'T1048': {'id': 'T1048', 'name': 'Exfiltration over Alternative Protocol', 'tactic': 'Exfiltration'},
    'T1071': {'id': 'T1071', 'name': 'Application Layer Protocol',        'tactic': 'Command and Control'},
    'T1572': {'id': 'T1572', 'name': 'Protocol Tunneling',                'tactic': 'Command and Control'},
    'T1090': {'id': 'T1090', 'name': 'Proxy',                             'tactic': 'Command and Control'},
    'T1204': {'id': 'T1204', 'name': 'User Execution (Malware)',          'tactic': 'Execution'},
    'T1059': {'id': 'T1059', 'name': 'Command and Scripting Interpreter', 'tactic': 'Execution'},
    'T1566': {'id': 'T1566', 'name': 'Phishing',                          'tactic': 'Initial Access'},
    'T1021': {'id': 'T1021', 'name': 'Remote Services',                   'tactic': 'Lateral Movement'},
    'T1133': {'id': 'T1133', 'name': 'External Remote Services',          'tactic': 'Initial Access'},
    'T1219': {'id': 'T1219', 'name': 'Remote Access Software',            'tactic': 'Command and Control'},
    'T1505': {'id': 'T1505', 'name': 'Server Software Component',         'tactic': 'Persistence'},
    'T1027': {'id': 'T1027', 'name': 'Obfuscated Files or Information',   'tactic': 'Defense Evasion'},
}


# Pattern → technique ID listesi. İlk eşleşen kazanır + ek pattern'ler birikir.
# Pattern lower-case'e indirgenmiş input üstünde çalışır.
_PATTERNS: list[tuple[re.Pattern, list[str]]] = [
    # Brute force / dictionary attack
    (re.compile(r'\b(brute[\s_-]?force|dict(ionary)?[\s_-]?attack|credential[\s_-]?stuff|password[\s_-]?guess)\b'), ['T1110']),
    (re.compile(r'\b(ssh|rdp|smb|ftp|imap|pop3|telnet).*?(brute|fail|attempt)\b'), ['T1110', 'T1021']),

    # Web exploits
    (re.compile(r'\b(sql[\s_-]?inj(ection)?|sqli)\b'),                ['T1190']),
    (re.compile(r'\b(xss|cross[\s_-]?site[\s_-]?script)\b'),           ['T1190']),
    (re.compile(r'\b(cmd[\s_-]?inj(ection)?|command[\s_-]?inject)\b'), ['T1190', 'T1059']),
    (re.compile(r'\b(path[\s_-]?travers|directory[\s_-]?travers|lfi|rfi)\b'), ['T1190']),
    (re.compile(r'\b(xxe|xml[\s_-]?ext[\s_-]?entity)\b'),               ['T1190']),
    (re.compile(r'\b(deserializ|rce|remote[\s_-]?code[\s_-]?exec)\b'),  ['T1190', 'T1059']),
    (re.compile(r'\b(log4j|log4shell|spring4shell|shellshock)\b'),      ['T1190']),
    (re.compile(r'\b(web[\s_-]?shell|webshell)\b'),                     ['T1505', 'T1190']),

    # Recon / scanning
    (re.compile(r'\b(port[\s_-]?scan|host[\s_-]?scan|net[\s_-]?scan|recon|sweep)\b'), ['T1046']),
    (re.compile(r'\b(nmap|masscan|zmap)\b'),                                          ['T1046']),

    # DoS / DDoS / flood
    (re.compile(r'\b(ddos|flood)\b'),                                ['T1498']),
    (re.compile(r'\b(syn[\s_-]?flood|udp[\s_-]?flood|icmp[\s_-]?flood|http[\s_-]?flood)\b'), ['T1498']),
    (re.compile(r'\b(dos[\s_-]?attack|denial[\s_-]?of[\s_-]?service)\b'), ['T1498', 'T1499']),

    # Malware / virus / trojan
    (re.compile(r'\b(malware|trojan|virus|worm|backdoor|ransomware|rat|stealer|loader|dropper)\b'), ['T1204']),
    (re.compile(r'\b(c2|c&c|command[\s_-]?and[\s_-]?control|botnet)\b'), ['T1071', 'T1572']),
    (re.compile(r'\b(obfusc|packed|encoded|base64)\b'), ['T1027']),

    # Phishing / spam
    (re.compile(r'\b(phish|spear[\s_-]?phish|spam)\b'), ['T1566']),

    # Proxy / anonymizer / tunneling
    (re.compile(r'\b(tor|i2p|anonymizer|anonymous[\s_-]?proxy)\b'), ['T1090']),
    (re.compile(r'\b(proxy|socks|http[\s_-]?proxy)\b'),              ['T1090']),
    (re.compile(r'\b(dns[\s_-]?tunnel|icmp[\s_-]?tunnel|tunneling)\b'), ['T1572']),

    # Remote access / RAT
    (re.compile(r'\b(teamviewer|anydesk|logmein|gotomypc|splashtop|ammyy|chrome[\s_-]?remote)\b'), ['T1219']),
    (re.compile(r'\b(vpn|remote[\s_-]?access)\b'), ['T1133']),

    # Exfiltration patterns
    (re.compile(r'\b(exfiltr|data[\s_-]?leak|data[\s_-]?theft)\b'), ['T1041']),
    (re.compile(r'\b(dropbox|wetransfer|mega\.nz|file[\s_-]?share)\b'), ['T1048']),
]


def classify_threat(threat: Optional[str], app: Optional[str] = None,
                    log_type: Optional[str] = None) -> list[dict]:
    """Verilen threat/app/log_type bilgilerinden MITRE technique listesi döndür.

    Args:
        threat: FortiGate threat name (örn. 'Worm/Stuxnet', 'SSH.Brute.Force')
        app: Application name (örn. 'Tor', 'Anydesk')
        log_type: 'utm' | 'event' | 'traffic'

    Returns:
        [{'id': 'T1110', 'name': 'Brute Force', 'tactic': 'Credential Access'}, ...]
        En fazla 3 eşleşme döndürülür (en spesifik öne).
    """
    # Tüm girdileri tek string'e topla, normalize et
    parts = [s for s in (threat, app, log_type) if s]
    if not parts:
        return []
    haystack = ' '.join(parts).lower()

    matched: list[str] = []
    seen: set[str] = set()
    for rx, techs in _PATTERNS:
        if rx.search(haystack):
            for t in techs:
                if t not in seen:
                    matched.append(t)
                    seen.add(t)

    # En fazla 3 technique göster (UI rozet alanı sınırlı)
    return [TECHNIQUES[t] for t in matched[:3] if t in TECHNIQUES]


def list_all_techniques() -> list[dict]:
    """UI filter dropdown'u için tüm desteklenen teknikleri döndür."""
    return sorted(TECHNIQUES.values(), key=lambda t: t['id'])
