-- Materialized view'lar (device_id gruplu - multi-device)

-- 1. Saatlik trafik özeti
CREATE TABLE IF NOT EXISTS fortilens.hourly_traffic (
    device_id   LowCardinality(String),
    hour        DateTime,
    sent_byte   UInt64,
    rcvd_byte   UInt64,
    sessions    UInt64
) ENGINE = SummingMergeTree()
ORDER BY (device_id, hour);

CREATE MATERIALIZED VIEW IF NOT EXISTS fortilens.hourly_traffic_mv
TO fortilens.hourly_traffic AS
SELECT
    device_id,
    toStartOfHour(timestamp) AS hour,
    sum(sent_byte)  AS sent_byte,
    sum(rcvd_byte)  AS rcvd_byte,
    count()         AS sessions
FROM fortilens.logs
WHERE log_type = 'traffic'
GROUP BY device_id, hour;

-- 2. Günlük kullanıcı bant genişliği
CREATE TABLE IF NOT EXISTS fortilens.user_bandwidth (
    device_id   LowCardinality(String),
    day         Date,
    user        String,
    sent_byte   UInt64,
    rcvd_byte   UInt64,
    sessions    UInt64
) ENGINE = SummingMergeTree()
ORDER BY (device_id, day, user);

CREATE MATERIALIZED VIEW IF NOT EXISTS fortilens.user_bandwidth_mv
TO fortilens.user_bandwidth AS
SELECT
    device_id,
    toDate(timestamp)   AS day,
    user,
    sum(sent_byte)      AS sent_byte,
    sum(rcvd_byte)      AS rcvd_byte,
    count()             AS sessions
FROM fortilens.logs
WHERE log_type = 'traffic' AND user != ''
GROUP BY device_id, day, user;

-- 3. Tehditler (UTM / deny / drop)
CREATE TABLE IF NOT EXISTS fortilens.threats (
    device_id    LowCardinality(String),
    timestamp    DateTime,
    log_type     LowCardinality(String),
    log_subtype  LowCardinality(String),
    severity     LowCardinality(String),
    action       LowCardinality(String),
    src_ip       String,
    dst_ip       String,
    user         String,
    threat       String,
    threat_level LowCardinality(String),
    app          LowCardinality(String),
    hostname     String,
    utm_action   LowCardinality(String),
    policy_name  String
) ENGINE = MergeTree()
PARTITION BY toYYYYMMDD(timestamp)
ORDER BY (device_id, timestamp)
TTL timestamp + INTERVAL 90 DAY;

CREATE MATERIALIZED VIEW IF NOT EXISTS fortilens.threats_mv
TO fortilens.threats AS
SELECT
    device_id, timestamp, log_type, log_subtype, severity,
    action, src_ip, dst_ip, user, threat, threat_level,
    app, hostname, utm_action, policy_name
FROM fortilens.logs
WHERE log_type IN ('utm', 'security', 'event')
   OR action IN ('deny', 'drop', 'block', 'blocked', 'reset');

-- 4. Uygulama kullanımı (günlük)
CREATE TABLE IF NOT EXISTS fortilens.app_usage (
    device_id   LowCardinality(String),
    day         Date,
    app         LowCardinality(String),
    app_cat     LowCardinality(String),
    sent_byte   UInt64,
    rcvd_byte   UInt64,
    sessions    UInt64
) ENGINE = SummingMergeTree()
ORDER BY (device_id, day, app);

CREATE MATERIALIZED VIEW IF NOT EXISTS fortilens.app_usage_mv
TO fortilens.app_usage AS
SELECT
    device_id,
    toDate(timestamp)   AS day,
    app,
    app_cat,
    sum(sent_byte)      AS sent_byte,
    sum(rcvd_byte)      AS rcvd_byte,
    count()             AS sessions
FROM fortilens.logs
WHERE log_type = 'traffic' AND app != ''
GROUP BY device_id, day, app, app_cat;

-- 5. Session süresi (device_id + session_id bazlı)
CREATE TABLE IF NOT EXISTS fortilens.session_stats (
    device_id     LowCardinality(String),
    user          String,
    day           Date,
    total_seconds AggregateFunction(sum, UInt32),
    session_count AggregateFunction(count, UInt32)
) ENGINE = AggregatingMergeTree()
ORDER BY (device_id, user, day);

CREATE MATERIALIZED VIEW IF NOT EXISTS fortilens.session_stats_mv
TO fortilens.session_stats AS
SELECT
    device_id,
    user,
    toDate(timestamp) AS day,
    sumState(duration) AS total_seconds,
    countState() AS session_count
FROM fortilens.logs
WHERE log_type = 'traffic' AND user != '' AND duration > 0
GROUP BY device_id, user, day;
