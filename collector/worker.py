"""
FortiLens Worker
Redis BRPOP → ClickHouse batch INSERT
"""
import asyncio
import json
import logging
import os
import signal
from datetime import datetime

import redis.asyncio as aioredis
from clickhouse_driver import Client
from dotenv import load_dotenv

load_dotenv()

LOG_LEVEL = os.getenv('LOG_LEVEL', 'INFO').upper()
logging.basicConfig(
    level=getattr(logging, LOG_LEVEL, logging.INFO),
    format='%(asctime)s %(levelname)s [worker] %(message)s'
)
logger = logging.getLogger(__name__)

REDIS_HOST   = os.getenv('REDIS_HOST', 'redis')
REDIS_PORT   = int(os.getenv('REDIS_PORT', 6379))
REDIS_PASS   = os.getenv('REDIS_PASSWORD', '')
QUEUE_KEY    = 'fortilens:logs'
CH_HOST      = os.getenv('CLICKHOUSE_HOST', 'clickhouse')
CH_PORT      = int(os.getenv('CLICKHOUSE_PORT', 9000))
CH_DB        = os.getenv('CLICKHOUSE_DATABASE', 'fortilens')
CH_USER      = os.getenv('CLICKHOUSE_USER', 'default')
CH_PASS      = os.getenv('CLICKHOUSE_PASSWORD', '')
BATCH_SIZE   = int(os.getenv('BATCH_SIZE', 2000))
FLUSH_INTERVAL = int(os.getenv('FLUSH_INTERVAL', 5))

# Sütun sırası INSERT için
COLUMNS = [
    'timestamp', 'device_id', 'device_name', 'collector_ip',
    'log_id', 'log_type', 'log_subtype', 'level', 'severity',
    'user', 'src_ip', 'src_port', 'dst_ip', 'dst_port',
    'src_country', 'dst_country', 'src_interface', 'dst_interface',
    'proto', 'action', 'policy_id', 'policy_name',
    'sent_byte', 'rcvd_byte', 'sent_pkt', 'rcvd_pkt',
    'duration', 'session_id',
    'duration_delta', 'sent_delta', 'rcvd_delta',
    'app', 'app_cat', 'app_risk', 'hostname', 'url',
    'utm_action', 'threat', 'threat_level', 'cat_desc',
    'src_geo_country', 'dst_geo_country', 'raw_log', 'log_source',
    # v1.1 — Cihaz / OS / MAC
    'src_name', 'os_name', 'os_version', 'hw_vendor',
    'src_mac', 'auth_source', 'service_name',
]

INSERT_SQL = f"INSERT INTO {CH_DB}.logs ({', '.join(COLUMNS)}) VALUES"


def get_ch_client() -> Client:
    return Client(
        host=CH_HOST, port=CH_PORT,
        database=CH_DB, user=CH_USER, password=CH_PASS,
        connect_timeout=10, send_receive_timeout=30,
        settings={'use_client_time_zone': True}
    )


def record_to_tuple(r: dict) -> tuple:
    ts = r.get('timestamp')
    if isinstance(ts, str):
        try:
            ts = datetime.fromisoformat(ts)
        except ValueError:
            ts = datetime.utcnow()
    return tuple(
        ts if col == 'timestamp' else r.get(col, 0 if col in (
            'src_port', 'dst_port', 'policy_id',
            'sent_byte', 'rcvd_byte', 'sent_pkt', 'rcvd_pkt',
            'duration', 'session_id', 'duration_delta', 'sent_delta', 'rcvd_delta'
        ) else '')
        for col in COLUMNS
    )


class Worker:
    def __init__(self):
        self.redis: aioredis.Redis | None = None
        self.ch: Client | None = None
        self.buffer: list[dict] = []
        self.running = True
        self.stats = {'inserted': 0, 'errors': 0, 'batches': 0}

    async def connect_redis(self):
        self.redis = aioredis.Redis(
            host=REDIS_HOST, port=REDIS_PORT,
            password=REDIS_PASS or None,
            decode_responses=True
        )
        await self.redis.ping()
        logger.info("Redis bağlantısı: %s:%d", REDIS_HOST, REDIS_PORT)

    def connect_ch(self):
        try:
            self.ch = get_ch_client()
            self.ch.execute('SELECT 1')
            logger.info("ClickHouse bağlantısı: %s:%d", CH_HOST, CH_PORT)
        except Exception as e:
            logger.error("ClickHouse bağlantı hatası: %s", e)
            self.ch = None

    async def flush(self):
        if not self.buffer:
            return
        rows = [record_to_tuple(r) for r in self.buffer]
        try:
            if not self.ch:
                self.connect_ch()
            self.ch.execute(INSERT_SQL, rows)
            self.stats['inserted'] += len(rows)
            self.stats['batches'] += 1
            logger.debug("Batch insert: %d satır", len(rows))
            self.buffer.clear()
        except Exception as e:
            logger.error("ClickHouse insert hatası: %s", e)
            self.stats['errors'] += 1
            self.ch = None  # Sonraki flush'ta yeniden bağlan

    async def consume(self):
        """Redis'ten BRPOP ile log oku, buffer'a ekle."""
        while self.running:
            try:
                result = await self.redis.brpop(QUEUE_KEY, timeout=FLUSH_INTERVAL)
                if result:
                    _, payload = result
                    self.buffer.append(json.loads(payload))
                    if len(self.buffer) >= BATCH_SIZE:
                        await self.flush()
                else:
                    # Timeout: mevcut buffer'ı boşalt
                    await self.flush()
            except Exception as e:
                logger.error("Consume hatası: %s", e)
                await asyncio.sleep(1)

    async def stats_loop(self):
        while self.running:
            await asyncio.sleep(60)
            logger.info(
                "İstatistik — insert: %d | batch: %d | hata: %d | buffer: %d",
                self.stats['inserted'], self.stats['batches'],
                self.stats['errors'], len(self.buffer)
            )

    async def run(self):
        await self.connect_redis()
        self.connect_ch()

        stop_event = asyncio.Event()

        def _stop():
            self.running = False
            stop_event.set()

        loop = asyncio.get_event_loop()
        loop.add_signal_handler(signal.SIGTERM, _stop)
        loop.add_signal_handler(signal.SIGINT, _stop)

        await asyncio.gather(
            self.consume(),
            self.stats_loop(),
        )
        # Son flush
        await self.flush()
        await self.redis.aclose()
        logger.info("Worker durduruldu.")


if __name__ == '__main__':
    asyncio.run(Worker().run())
