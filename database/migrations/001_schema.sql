-- FortiLens: Ana log tablosu (multi-device ready)
CREATE DATABASE IF NOT EXISTS fortilens;

CREATE TABLE IF NOT EXISTS fortilens.logs (
    -- Zaman
    timestamp          DateTime,
    -- Cihaz kimliği (multi-device)
    device_id          LowCardinality(String),
    device_name        LowCardinality(String),
    collector_ip       String DEFAULT '',
    -- Log meta
    log_id             String DEFAULT '',
    log_type           LowCardinality(String) DEFAULT '',
    log_subtype        LowCardinality(String) DEFAULT '',
    level              LowCardinality(String) DEFAULT 'information',
    severity           LowCardinality(String) DEFAULT 'info',
    -- Kullanıcı / Session
    user               String DEFAULT '',
    src_ip             String DEFAULT '',
    src_port           UInt16 DEFAULT 0,
    dst_ip             String DEFAULT '',
    dst_port           UInt16 DEFAULT 0,
    src_country        LowCardinality(String) DEFAULT '',
    dst_country        LowCardinality(String) DEFAULT '',
    src_interface      LowCardinality(String) DEFAULT '',
    dst_interface      LowCardinality(String) DEFAULT '',
    -- Trafik
    proto              LowCardinality(String) DEFAULT '',
    action             LowCardinality(String) DEFAULT '',
    policy_id          UInt32 DEFAULT 0,
    policy_name        String DEFAULT '',
    sent_byte          UInt64 DEFAULT 0,
    rcvd_byte          UInt64 DEFAULT 0,
    sent_pkt           UInt32 DEFAULT 0,
    rcvd_pkt           UInt32 DEFAULT 0,
    duration           UInt32 DEFAULT 0,
    session_id         UInt64 DEFAULT 0,
    -- Delta (FortiView uyumlu)
    duration_delta     UInt32 DEFAULT 0,
    sent_delta         UInt64 DEFAULT 0,
    rcvd_delta         UInt64 DEFAULT 0,
    -- Uygulama / URL
    app                LowCardinality(String) DEFAULT '',
    app_cat            LowCardinality(String) DEFAULT '',
    app_risk           LowCardinality(String) DEFAULT '',
    hostname           String DEFAULT '',
    url                String DEFAULT '',
    -- UTM / Güvenlik
    utm_action         LowCardinality(String) DEFAULT '',
    threat             String DEFAULT '',
    threat_level       LowCardinality(String) DEFAULT '',
    cat_desc           String DEFAULT '',
    -- Geo
    src_geo_country    LowCardinality(String) DEFAULT '',
    dst_geo_country    LowCardinality(String) DEFAULT '',
    -- Ham log
    raw_log            String DEFAULT '',
    log_source         LowCardinality(String) DEFAULT 'syslog'
)
ENGINE = MergeTree()
PARTITION BY toYYYYMMDD(timestamp)
ORDER BY (device_id, timestamp, src_ip)
TTL timestamp + INTERVAL 90 DAY
SETTINGS index_granularity = 8192, storage_policy = 'default'
COMMENT 'FortiGate syslog - multi-device';
