#!/usr/bin/env python3
"""
FortiLens demo data seeder
- 3 cihaz ekler (API üzerinden)
- 5000 gerçekçi FortiGate syslog gönderir (UDP 514)
"""
import socket
import time
import random
import json
import requests
from datetime import datetime, timedelta

import os

# ── Config (env tabanlı; override edilebilir) ────────────────────────────────
API   = os.environ.get("FORTILENS_API", "http://localhost/api")
SYSLOG_HOST = os.environ.get("FORTILENS_SYSLOG_HOST", "localhost")
SYSLOG_PORT = int(os.environ.get("FORTILENS_SYSLOG_PORT", "514"))
ADMIN_USER  = os.environ.get("FORTILENS_ADMIN_USER", "admin")
ADMIN_PASS  = os.environ.get("FORTILENS_ADMIN_PASS", "change_me")

# ── Örnek cihazlar ───────────────────────────────────────────────────────────
DEVICES = [
    {"device_id": "FGT40F-BRANCH1", "display_name": "40F Şube Ofis",    "ip_address": "192.168.10.1"},
    {"device_id": "FGT60F-MERKEZ",  "display_name": "60F Merkez Ofis",  "ip_address": "192.168.20.1"},
    {"device_id": "FGT100F-VERI",   "display_name": "100F Veri Merkezi","ip_address": "192.168.30.1"},
]

# ── Örnek veri havuzları ─────────────────────────────────────────────────────
USERS   = ["ali.yilmaz","ayse.kaya","mehmet.demir","fatma.celik","can.ozturk",
           "selin.arslan","burak.sahin","deniz.yildiz","emre.koc","zeynep.acar"]
LAN_IPS = [f"192.168.{r}.{h}" for r in (10,20,30) for h in range(2,30)]
WAN_IPS = ["8.8.8.8","8.8.4.4","1.1.1.1","216.58.206.46","31.13.92.36",
           "151.101.1.140","185.53.179.29","104.16.0.0","52.84.0.1","13.227.90.1",
           "185.220.101.1","45.155.205.1","194.165.16.1","77.83.242.1","185.117.82.1"]
COUNTRIES = ["United States","Germany","Netherlands","United Kingdom","France",
             "Russia","China","Turkey","Singapore","Japan","Brazil","Canada"]
APPS    = ["HTTPS.BROWSER","HTTP.Browser","youtube","facebook","instagram",
           "office365","teams","zoom","dropbox","google-drive","smtp","dns",
           "ssl","pop3","imap","rdp","ssh","ftp","torrent","cryptocurrency"]
CATS    = ["Web.Client","Social.Media","Video/Audio","Storage.Backup",
           "Email","Business","Network.Service","Remote.Access","P2P","Finance"]
THREATS = ["Botnet.CnC","SQL.Injection","XSS.Attack","Brute.Force.Login",
           "Port.Scan","Malware.Download","Ransomware.Activity","CVE-2023-44487",
           "Trojan.Generic","Adware.Generic","Phishing.URL","DDOS.Attack"]
SEVERITIES = ["critical","high","medium","low","info"]
SEV_WEIGHTS = [2, 5, 15, 30, 48]  # dağılım ağırlıkları

# ── JWT token al ─────────────────────────────────────────────────────────────
def get_token():
    r = requests.post(f"{API}/auth/login",
                      data={"username": ADMIN_USER, "password": ADMIN_PASS})
    r.raise_for_status()
    return r.json()["access_token"]

# ── Cihazları ekle ───────────────────────────────────────────────────────────
def add_devices(token):
    headers = {"Authorization": f"Bearer {token}"}
    for d in DEVICES:
        try:
            r = requests.post(f"{API}/devices", json=d, headers=headers)
            if r.status_code in (200, 201):
                print(f"  ✓ Cihaz eklendi: {d['display_name']}")
            elif r.status_code == 400:
                print(f"  ~ Zaten var: {d['display_name']}")
            else:
                print(f"  ✗ Hata ({r.status_code}): {d['display_name']} — {r.text}")
        except Exception as e:
            print(f"  ✗ {e}")

# ── Syslog gönderici ─────────────────────────────────────────────────────────
def send_syslog(sock, msg: str):
    # RFC3164 priority: local7.info = (23*8)+6 = 190
    pkt = f"<190>{msg}".encode()
    sock.sendto(pkt, (SYSLOG_HOST, SYSLOG_PORT))

def rand_ts(minutes_ago_max=1440):
    """Son N dakika içinde rastgele timestamp"""
    dt = datetime.now() - timedelta(minutes=random.randint(0, minutes_ago_max))
    return dt.strftime("%Y-%m-%d"), dt.strftime("%H:%M:%S")

def traffic_log(device: dict) -> str:
    date, t = rand_ts()
    src   = random.choice(LAN_IPS)
    dst   = random.choice(WAN_IPS)
    user  = random.choice(USERS)
    app   = random.choice(APPS)
    cat   = random.choice(CATS)
    country = random.choice(COUNTRIES)
    action  = random.choices(["accept","deny","close"], weights=[70,20,10])[0]
    sent  = random.randint(512, 5_000_000)
    rcvd  = random.randint(1024, 10_000_000)
    dur   = random.randint(1, 3600)
    sport = random.randint(10000, 65000)
    dport = random.choice([80,443,443,443,25,53,22,3389,8080,21])
    proto = 6 if dport != 53 else 17
    dev   = device["device_id"]
    return (
        f'date={date} time={t} devname="{dev}" devid="{dev}XYZ0001" '
        f'logid="0000000013" type="traffic" subtype="forward" level="notice" '
        f'vd="root" srcip={src} srcport={sport} srcintf="LAN" '
        f'dstip={dst} dstport={dport} dstintf="WAN" '
        f'proto={proto} action="{action}" policyid={random.randint(1,20)} '
        f'service="{"HTTPS" if dport==443 else "HTTP"}" '
        f'dstcountry="{country}" srccountry="Reserved" '
        f'appid={random.randint(1000,60000)} app="{app}" appcat="{cat}" '
        f'duration={dur} sentbyte={sent} rcvdbyte={rcvd} '
        f'sentpkt={sent//1500+1} rcvdpkt={rcvd//1500+1} '
        f'user="{user}" group="Domain Users" utmaction="allow"'
    )

def utm_log(device: dict) -> str:
    date, t = rand_ts(720)
    src    = random.choice(LAN_IPS + WAN_IPS[:8])
    threat = random.choice(THREATS)
    sev    = random.choices(SEVERITIES, weights=SEV_WEIGHTS)[0]
    user   = random.choice(USERS + [""])
    app    = random.choice(APPS[:10])
    action = random.choices(["blocked","allow","reset","drop"], weights=[60,15,15,10])[0]
    dev    = device["device_id"]
    return (
        f'date={date} time={t} devname="{dev}" devid="{dev}XYZ0001" '
        f'logid="0419016384" type="utm" subtype="ips" level="{sev}" '
        f'vd="root" srcip={src} srcport={random.randint(1024,65000)} '
        f'dstip={random.choice(WAN_IPS)} dstport=443 '
        f'action="{action}" proto=6 '
        f'attack="{threat}" severity="{sev}" '
        f'app="{app}" user="{user}" '
        f'msg="IPS signature matched: {threat}"'
    )

def event_log(device: dict) -> str:
    date, t = rand_ts(360)
    user = random.choice(USERS)
    dev  = device["device_id"]
    events = [
        (f'type="event" subtype="system" level="notice" msg="Admin login successful" user="{user}"', "notice"),
        (f'type="event" subtype="vpn" level="information" msg="SSL VPN tunnel up" user="{user}" remip={random.choice(WAN_IPS[:6])}', "information"),
        (f'type="event" subtype="vpn" level="information" msg="SSL VPN tunnel down" user="{user}"', "information"),
        (f'type="event" subtype="system" level="warning" msg="High CPU usage detected" cpu={random.randint(80,99)}', "warning"),
        (f'type="event" subtype="user" level="notice" msg="User logon" user="{user}" srcip={random.choice(LAN_IPS)}"', "notice"),
    ]
    body, level = random.choice(events)
    return (
        f'date={date} time={t} devname="{dev}" devid="{dev}XYZ0001" '
        f'logid="0100032002" {body}'
    )

# ── Ana akış ─────────────────────────────────────────────────────────────────
def main():
    print("=" * 55)
    print("  FortiLens Demo Data Seeder")
    print("=" * 55)

    # 1) Token al
    print("\n[1] API token alınıyor...")
    token = get_token()
    print("  ✓ Token alındı")

    # 2) Cihazları ekle
    print("\n[2] Cihazlar ekleniyor...")
    add_devices(token)

    # 3) Syslog gönder
    print("\n[3] Örnek loglar gönderiliyor...")
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)

    total = 5000
    batch = 100
    sent  = 0

    for i in range(0, total, batch):
        for _ in range(batch):
            dev = random.choice(DEVICES)
            # log tipi dağılımı: %75 traffic, %20 utm, %5 event
            r = random.random()
            if r < 0.75:
                msg = traffic_log(dev)
            elif r < 0.95:
                msg = utm_log(dev)
            else:
                msg = event_log(dev)
            send_syslog(sock, msg)

        sent += batch
        bar = "█" * (sent * 30 // total)
        print(f"\r  [{bar:<30}] {sent}/{total}", end="", flush=True)
        time.sleep(0.05)  # rate limit — collector'ı boğmamak için

    sock.close()
    print(f"\n  ✓ {total} log gönderildi\n")

    print("=" * 55)
    print(f"  Tamamlandı! {API.replace('/api','')} adresini açın.")
    print("  Dashboard'da cihazlar ve loglar görünmelidir.")
    print("=" * 55)

if __name__ == "__main__":
    main()
