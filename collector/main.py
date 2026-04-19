"""
FortiLens Collector
UDP 514 → parse → Redis LPUSH
"""
import asyncio
import json
import logging
import os
import signal
from datetime import datetime

import redis.asyncio as aioredis
from dotenv import load_dotenv

from parsers.fortigate import FortiGateParser

load_dotenv()

LOG_LEVEL = os.getenv('LOG_LEVEL', 'INFO').upper()
logging.basicConfig(
    level=getattr(logging, LOG_LEVEL, logging.INFO),
    format='%(asctime)s %(levelname)s [collector] %(message)s'
)
logger = logging.getLogger(__name__)

SYSLOG_HOST  = os.getenv('SYSLOG_HOST', '0.0.0.0')
SYSLOG_PORT  = int(os.getenv('SYSLOG_PORT', 514))
REDIS_HOST   = os.getenv('REDIS_HOST', 'redis')
REDIS_PORT   = int(os.getenv('REDIS_PORT', 6379))
REDIS_PASS   = os.getenv('REDIS_PASSWORD', '')
QUEUE_KEY    = 'fortilens:logs'
HEARTBEAT_PREFIX = 'fortilens:heartbeat:'

parser = FortiGateParser()
redis_client: aioredis.Redis | None = None
stats = {'received': 0, 'parsed': 0, 'errors': 0, 'filtered': 0}

# Düşük değerli loglar için drop filtresi — disk ve analiz gürültüsünü azaltır.
_LOW_VALUE_ACTIONS = {
    'close', 'timeout', 'server-rst', 'client-rst',
    'ip-conn', 'clear_session', 'dns',
}
# Minimum oturum büyüklüğü (byte) — bunun altındaki close/timeout loglarını at
_MIN_BYTES_FOR_LOW_ACTION = 10 * 1024  # 10 KB
_NOISE_SUBTYPES = {'sniffer'}


def _should_drop(record: dict) -> bool:
    """FortiGate log akışından düşük değerli kayıtları ele."""
    # 1) sniffer/debug subtype'ları drop
    if record.get('log_subtype') in _NOISE_SUBTYPES:
        return True
    # 2) Multicast / broadcast dst_ip
    dst_ip = record.get('dst_ip', '')
    if dst_ip == '255.255.255.255' or dst_ip.startswith('224.') \
       or dst_ip.startswith('239.') or dst_ip.endswith('.255'):
        return True
    # 3) Küçük session'ların close/timeout/rst logları
    action = record.get('action', '')
    if action in _LOW_VALUE_ACTIONS:
        total_bytes = int(record.get('sent_byte', 0) or 0) + int(record.get('rcvd_byte', 0) or 0)
        if total_bytes < _MIN_BYTES_FOR_LOW_ACTION:
            return True
    return False


class SyslogProtocol(asyncio.DatagramProtocol):
    def __init__(self, loop: asyncio.AbstractEventLoop):
        self.loop = loop

    def datagram_received(self, data: bytes, addr: tuple):
        try:
            raw = data.decode('utf-8', errors='replace').strip()
            self.loop.create_task(self._process(raw, addr[0]))
            stats['received'] += 1
        except Exception as e:
            logger.error("datagram_received hata: %s", e)
            stats['errors'] += 1

    async def _process(self, raw: str, src_ip: str):
        record = parser.parse(raw)
        if not record:
            stats['errors'] += 1
            return

        record['collector_ip'] = src_ip
        stats['parsed'] += 1

        # Heartbeat: cihazın son görülme zamanını Redis'e yaz (drop öncesi — heartbeat her zaman güncel)
        device_id = record['device_id']
        await redis_client.hset(
            f"{HEARTBEAT_PREFIX}{device_id}",
            mapping={
                'last_seen': datetime.utcnow().isoformat(),
                'ip': src_ip,
                'device_name': record['device_name'],
            }
        )
        await redis_client.expire(f"{HEARTBEAT_PREFIX}{device_id}", 3600)

        # Düşük değerli logları ele — disk ve analitik gürültüsü azalt
        if _should_drop(record):
            stats['filtered'] += 1
            return

        # Log queue'ya ekle
        payload = json.dumps(record, default=str)
        await redis_client.lpush(QUEUE_KEY, payload)


async def log_stats():
    while True:
        await asyncio.sleep(60)
        received = stats['received']
        filtered = stats['filtered']
        filter_pct = (filtered * 100 / received) if received else 0
        logger.info(
            "İstatistik — alınan: %d | parse: %d | filtrelenen: %d (%.1f%%) | hata: %d",
            received, stats['parsed'], filtered, filter_pct, stats['errors']
        )


async def main():
    global redis_client

    redis_client = aioredis.Redis(
        host=REDIS_HOST, port=REDIS_PORT,
        password=REDIS_PASS or None,
        decode_responses=True
    )
    # Redis bağlantı testi
    await redis_client.ping()
    logger.info("Redis bağlantısı başarılı: %s:%d", REDIS_HOST, REDIS_PORT)

    loop = asyncio.get_event_loop()
    transport, _ = await loop.create_datagram_endpoint(
        lambda: SyslogProtocol(loop),
        local_addr=(SYSLOG_HOST, SYSLOG_PORT)
    )
    logger.info("Collector başlatıldı: UDP %s:%d", SYSLOG_HOST, SYSLOG_PORT)

    loop.create_task(log_stats())

    stop_event = asyncio.Event()
    loop.add_signal_handler(signal.SIGTERM, stop_event.set)
    loop.add_signal_handler(signal.SIGINT, stop_event.set)

    await stop_event.wait()
    transport.close()
    await redis_client.aclose()
    logger.info("Collector durduruldu.")


if __name__ == '__main__':
    asyncio.run(main())
