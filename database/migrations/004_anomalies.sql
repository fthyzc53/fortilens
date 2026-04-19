-- FortiLens v1.2: Anomali tespiti tablosu
CREATE TABLE IF NOT EXISTS fortilens.anomalies (
    timestamp       DateTime,
    device_id       LowCardinality(String) DEFAULT '',
    anomaly_type    LowCardinality(String),  -- port_scan, brute_force, data_exfil, flood, new_device
    severity        LowCardinality(String),  -- critical, high, medium, low
    src_ip          String DEFAULT '',
    dst_ip          String DEFAULT '',
    dst_port        UInt16 DEFAULT 0,
    user            String DEFAULT '',
    src_name        String DEFAULT '',
    detail          String DEFAULT '',       -- açıklama metni
    context_json    String DEFAULT '',       -- ham sayılar (JSON)
    score           UInt8 DEFAULT 0,         -- 0-100 güven skoru
    fingerprint     String DEFAULT ''        -- dedup anahtarı
)
ENGINE = MergeTree()
PARTITION BY toYYYYMMDD(timestamp)
ORDER BY (device_id, timestamp, anomaly_type)
TTL timestamp + INTERVAL 90 DAY
SETTINGS index_granularity = 8192;
