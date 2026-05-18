"""
ClickHouse sorgu servisi — tüm veri erişimi buradan.
"""
from typing import Optional
import clickhouse_connect
from ..core.config import settings


def _time_cond(hours: int = 24, date: Optional[str] = None) -> tuple[str, dict]:
    """
    Zaman filtresi SQL koşulu ve parametresi döndürür.
    date='YYYY-MM-DD' verilirse o günün tüm kayıtları, yoksa son N saat.
    NOT: Bu string f-string VALUE olarak insert edildiği için tek brace kullan.
    """
    if date:
        start = f"{date} 00:00:00"
        end   = f"{date} 23:59:59"
        return (
            "timestamp >= {_start:DateTime} AND timestamp <= {_end:DateTime}",
            {'_start': start, '_end': end}
        )
    return "timestamp >= now() - INTERVAL {hours:Int32} HOUR", {'hours': hours}


def get_recent_log_counts(minutes: int = 10) -> dict:
    """Son N dakikadaki log sayısını device_id bazında döndürür (HA primary tespiti için)."""
    client = get_client()
    rows = client.query(f"""
        SELECT device_id, count() AS cnt
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{minutes:Int32}} MINUTE
        GROUP BY device_id
    """, parameters={'minutes': minutes}).result_rows
    return {r[0]: r[1] for r in rows}


def get_client():
    return clickhouse_connect.get_client(
        host=settings.clickhouse_host,
        port=settings.clickhouse_port,
        database=settings.clickhouse_database,
        username=settings.clickhouse_user,
        password=settings.clickhouse_password,
        connect_timeout=10,
        query_limit=0,
    )


# ─── Dashboard ───────────────────────────────────────────────────────────────

def get_dashboard_stats(device_id: Optional[str], hours: int = 24, date: Optional[str] = None) -> dict:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or ''}

    row = client.query(f"""
        SELECT
            count()                              AS total_sessions,
            countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked,
            sum(sent_delta + rcvd_delta)         AS total_bytes,
            uniq(src_ip)                         AS unique_ips,
            uniq(user)                           AS unique_users,
            -- WAN egress: dst_interface 'wan' ile başlayan kayıtlarda sent_delta
            -- (FortiGate'te wan1/wan2 — internet çıkışı). Memory: kümülatif değil delta.
            sumIf(sent_delta, startsWith(lower(dst_interface), 'wan')) AS wan_egress_bytes,
            -- Tehdit olayları (severity high/critical UTM)
            countIf(severity IN ('high','critical') AND log_type = 'utm') AS threat_count
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND log_subtype = 'forward'
          {device_filter}
    """, parameters=params).first_row

    return {
        'total_sessions':   row[0],
        'blocked':          row[1],
        'total_bytes':      row[2],
        'unique_ips':       row[3],
        'unique_users':     row[4],
        'wan_egress_bytes': row[5] or 0,
        'threat_count':     row[6] or 0,
    }


def get_traffic_trend(device_id: Optional[str], hours: int = 24, date: Optional[str] = None) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or ''}
    rows = client.query(f"""
        SELECT
            toStartOfHour(timestamp) AS hour,
            sum(sent_delta + rcvd_delta) AS bytes,
            count() AS sessions
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND log_subtype = 'forward'
          {device_filter}
        GROUP BY hour
        ORDER BY hour
    """, parameters=params).result_rows
    return [{'hour': str(r[0]), 'bytes': r[1], 'sessions': r[2]} for r in rows]


def get_top_apps(device_id: Optional[str], hours: int = 24, limit: int = 10, date: Optional[str] = None) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or '', 'limit': limit}
    rows = client.query(f"""
        SELECT app, sum(sent_delta + rcvd_delta) AS bytes, count() AS sessions
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND app != ''
          {device_filter}
        GROUP BY app
        ORDER BY bytes DESC
        LIMIT {{limit:Int32}}
    """, parameters=params).result_rows
    return [{'app': r[0], 'bytes': r[1], 'sessions': r[2]} for r in rows]


# ─── Reports ─────────────────────────────────────────────────────────────────

def get_top_users(device_id: Optional[str], hours: int = 24, page: int = 1, per_page: int = 20, search: str = '', date: Optional[str] = None) -> dict:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    search_filter = "AND user ILIKE {search:String}" if search else ""
    # IP adresi gibi görünen "kullanıcıları" filtrele (örn. 176.236.122.58)
    ip_filter = r"AND NOT match(user, '^\d+\.\d+\.\d+\.\d+$')"
    client = get_client()
    offset = (page - 1) * per_page
    time_sql, time_params = _time_cond(hours, date)
    base_params = {**time_params, 'device_id': device_id or '',
                   'search': f'%{search}%' if search else ''}

    total_row = client.query(f"""
        SELECT uniq(user) FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND user != '' {ip_filter} {device_filter} {search_filter}
    """, parameters=base_params).first_row
    total = total_row[0] if total_row else 0

    # Kümülatif byte sorununu çözmek için: session_id > 0 olan satırlarda
    # her session için MAX bytes al, session_id = 0 için 10GB cap uygula.
    rows = client.query(f"""
        SELECT
            user,
            sum(sent_bytes)  AS sent_byte,
            sum(rcvd_bytes)  AS rcvd_byte,
            sum(sent_bytes) + sum(rcvd_bytes) AS total_byte,
            sum(sess_count)  AS sessions
        FROM (
            -- session_id > 0: her session için son kümülatif değer (MAX)
            SELECT user,
                   session_id,
                   max(sent_byte)  AS sent_bytes,
                   max(rcvd_byte)  AS rcvd_bytes,
                   1               AS sess_count
            FROM {settings.clickhouse_database}.logs
            WHERE {time_sql}
              AND user != '' AND session_id > 0
              {ip_filter} {device_filter} {search_filter}
            GROUP BY user, session_id
            UNION ALL
            -- session_id = 0: cap at 10GB per row
            SELECT user,
                   0 AS session_id,
                   sum(if(sent_byte > 5368709120, 0, sent_byte)) AS sent_bytes,
                   sum(if(rcvd_byte > 5368709120, 0, rcvd_byte)) AS rcvd_bytes,
                   count() AS sess_count
            FROM {settings.clickhouse_database}.logs
            WHERE {time_sql}
              AND user != '' AND session_id = 0
              {ip_filter} {device_filter} {search_filter}
            GROUP BY user, session_id
        )
        GROUP BY user
        ORDER BY total_byte DESC
        LIMIT {{per_page:Int32}} OFFSET {{offset:Int32}}
    """, parameters={
        **base_params,
        'per_page': per_page, 'offset': offset
    }).result_rows

    return {
        'total': total,
        'data': [{'user': r[0], 'sent_byte': r[1], 'rcvd_byte': r[2],
                  'total_byte': r[3], 'sessions': r[4]} for r in rows]
    }


def get_user_detail_full(device_id: Optional[str], username: str, hours: int = 168, date: Optional[str] = None) -> dict:
    """Kullanıcı detay sayfası için tüm veriler — özet, trend, top apps, top hedefler, son loglar."""
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params_base = {**time_params, 'user': username, 'device_id': device_id or ''}

    # Özet istatistik
    stat = client.query(f"""
        SELECT
            count()                                                         AS sessions,
            countIf(action IN ('deny','drop','block','blocked','reset'))    AS blocked,
            sum(sent_delta + rcvd_delta)                                    AS bytes,
            uniqExact(dst_ip)                                               AS unique_dst,
            uniqExact(app)                                                  AS unique_apps,
            max(timestamp)                                                  AS last_seen,
            min(timestamp)                                                  AS first_seen
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND user = {{user:String}}
          {device_filter}
    """, parameters=params_base).first_row

    # Saatlik trend
    trend_rows = client.query(f"""
        SELECT
            toStartOfHour(timestamp) AS hour,
            count()                  AS sessions,
            sum(sent_delta + rcvd_delta) AS bytes,
            countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND user = {{user:String}}
          {device_filter}
        GROUP BY hour
        ORDER BY hour
    """, parameters=params_base).result_rows

    # Top uygulamalar
    app_rows = client.query(f"""
        SELECT
            app,
            count()                  AS sessions,
            countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked,
            sum(sent_delta + rcvd_delta) AS bytes
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND user = {{user:String}}
          AND app != ''
          {device_filter}
        GROUP BY app
        ORDER BY sessions DESC
        LIMIT 10
    """, parameters=params_base).result_rows

    # Top hedef IP / hostname
    dst_rows = client.query(f"""
        SELECT
            dst_ip,
            any(hostname)            AS hostname,
            any(dst_country)         AS country,
            count()                  AS sessions,
            countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked,
            sum(sent_delta + rcvd_delta) AS bytes
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND user = {{user:String}}
          AND dst_ip != ''
          {device_filter}
        GROUP BY dst_ip
        ORDER BY sessions DESC
        LIMIT 15
    """, parameters=params_base).result_rows

    # Son loglar
    log_rows = client.query(f"""
        SELECT timestamp, device_id, log_type, action,
               src_ip, dst_ip, dst_port, app, app_cat,
               sent_byte, rcvd_byte, hostname, cat_desc
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND user = {{user:String}}
          {device_filter}
        ORDER BY timestamp DESC
        LIMIT 200
    """, parameters=params_base).result_rows

    return {
        'username': username,
        'summary': {
            'sessions': stat[0], 'blocked': stat[1], 'bytes': stat[2],
            'unique_dst': stat[3], 'unique_apps': stat[4],
            'last_seen': str(stat[5]) if stat[5] else None,
            'first_seen': str(stat[6]) if stat[6] else None,
        } if stat else {},
        'trend': [{'hour': str(r[0]), 'sessions': r[1], 'bytes': r[2], 'blocked': r[3]}
                  for r in trend_rows],
        'top_apps': [{'app': r[0], 'sessions': r[1], 'blocked': r[2], 'bytes': r[3]}
                     for r in app_rows],
        'top_dsts': [{'dst_ip': r[0], 'hostname': r[1], 'country': r[2],
                      'sessions': r[3], 'blocked': r[4], 'bytes': r[5]}
                     for r in dst_rows],
        'recent_logs': [
            {'timestamp': str(r[0]), 'device_id': r[1], 'log_type': r[2],
             'action': r[3], 'src_ip': r[4], 'dst_ip': r[5], 'dst_port': r[6],
             'app': r[7], 'app_cat': r[8], 'sent_byte': r[9], 'rcvd_byte': r[10],
             'hostname': r[11], 'category': r[12]}
            for r in log_rows
        ],
    }


def get_user_interests(device_id: Optional[str], username: str, hours: int = 168, date: Optional[str] = None) -> dict:
    """Kullanıcının izin verilen trafikten türetilen ilgi alanları ve en çok ziyaret edilen içerikler."""
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'user': username, 'device_id': device_id or ''}
    ALLOWED = "action IN ('accept','pass','close','client-rst','server-rst','passthrough','tunnel-up','ssl-new-con')"

    # Kategori bazlı oturum ve bytes
    cat_rows = client.query(f"""
        SELECT
            if(app_cat != '', app_cat, 'Other') AS category,
            count()   AS sessions,
            sum(sent_delta + rcvd_delta) AS bytes
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND user = {{user:String}}
          AND {ALLOWED}
          AND app_cat != ''
          {device_filter}
        GROUP BY category
        ORDER BY sessions DESC
        LIMIT 15
    """, parameters=params).result_rows

    # Her kategori için top 5 uygulama
    result_cats = []
    for row in cat_rows:
        category, sessions, bytes_ = row
        app_rows = client.query(f"""
            SELECT app, count() AS cnt
            FROM {settings.clickhouse_database}.logs
            WHERE {time_sql}
              AND user = {{user:String}}
              AND {ALLOWED}
              AND app_cat = {{cat:String}}
              AND app != ''
              {device_filter}
            GROUP BY app ORDER BY cnt DESC LIMIT 5
        """, parameters={**params, 'cat': category}).result_rows
        result_cats.append({
            'category': category,
            'sessions': sessions,
            'bytes': bytes_,
            'top_apps': [{'app': r[0], 'count': r[1]} for r in app_rows],
        })

    # En çok erişilen hostname'ler (varsa)
    host_rows = client.query(f"""
        SELECT hostname, count() AS cnt
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND user = {{user:String}}
          AND {ALLOWED}
          AND hostname != ''
          {device_filter}
        GROUP BY hostname ORDER BY cnt DESC LIMIT 15
    """, parameters=params).result_rows

    return {
        'categories': result_cats,
        'top_sites': [{'hostname': r[0], 'count': r[1]} for r in host_rows],
    }


def get_user_blocked_categories(device_id: Optional[str], username: str, hours: int = 168, date: Optional[str] = None) -> list[dict]:
    """Kullanıcının deny olan kategorileri ve içerikleri (app + hedef)."""
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'user': username, 'device_id': device_id or ''}

    # Kategori özeti
    cat_rows = client.query(f"""
        SELECT
            if(app_cat != '', app_cat, 'Kategorisiz') AS category,
            count()                                     AS blocked_count,
            uniqExact(dst_ip)                          AS unique_dsts,
            uniqExact(app)                             AS unique_apps
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND user = {{user:String}}
          AND action IN ('deny','drop','block','blocked','reset')
          {device_filter}
        GROUP BY category
        ORDER BY blocked_count DESC
        LIMIT 20
    """, parameters=params).result_rows

    result = []
    for cat_row in cat_rows:
        category, blocked_count, unique_dsts, unique_apps = cat_row

        # Bu kategorideki top uygulamalar
        app_rows = client.query(f"""
            SELECT app, count() AS cnt
            FROM {settings.clickhouse_database}.logs
            WHERE {time_sql}
              AND user = {{user:String}}
              AND action IN ('deny','drop','block','blocked','reset')
              AND if(app_cat != '', app_cat, 'Kategorisiz') = {{category:String}}
              AND app != ''
              {device_filter}
            GROUP BY app ORDER BY cnt DESC LIMIT 10
        """, parameters={**params, 'category': category}).result_rows

        # Bu kategorideki top hedefler (hostname öncelikli)
        dst_rows = client.query(f"""
            SELECT
                if(hostname != '', hostname, dst_ip) AS target,
                dst_ip,
                count() AS cnt
            FROM {settings.clickhouse_database}.logs
            WHERE {time_sql}
              AND user = {{user:String}}
              AND action IN ('deny','drop','block','blocked','reset')
              AND if(app_cat != '', app_cat, 'Kategorisiz') = {{category:String}}
              AND dst_ip != ''
              {device_filter}
            GROUP BY target, dst_ip ORDER BY cnt DESC LIMIT 10
        """, parameters={**params, 'category': category}).result_rows

        result.append({
            'category': category,
            'blocked_count': blocked_count,
            'unique_dsts': unique_dsts,
            'unique_apps': unique_apps,
            'top_apps': [{'app': r[0], 'count': r[1]} for r in app_rows],
            'top_dsts': [{'target': r[0], 'dst_ip': r[1], 'count': r[2]} for r in dst_rows],
        })

    return result


def get_user_history(device_id: Optional[str], user: str, limit: int = 100) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    rows = client.query(f"""
        SELECT timestamp, hostname, dst_ip, dst_port, app, app_cat,
               sent_byte, rcvd_byte, action, duration
        FROM {settings.clickhouse_database}.logs
        WHERE user = {{user:String}} {device_filter}
        ORDER BY timestamp DESC
        LIMIT {{limit:Int32}}
    """, parameters={'user': user, 'device_id': device_id or '', 'limit': limit}).result_rows
    return [
        {'timestamp': str(r[0]), 'hostname': r[1], 'dst_ip': r[2],
         'dst_port': r[3], 'app': r[4], 'app_cat': r[5],
         'sent_byte': r[6], 'rcvd_byte': r[7], 'action': r[8], 'duration': r[9]}
        for r in rows
    ]


# ─── Security ────────────────────────────────────────────────────────────────

def get_threats(device_id: Optional[str], hours: int = 24, severity: Optional[str] = None,
                limit: int = 50, offset: int = 0, date: Optional[str] = None) -> dict:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    sev_filter = "AND severity = {severity:String}" if severity else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    base_params = {**time_params, 'device_id': device_id or '', 'severity': severity or ''}

    total_row = client.query(f"""
        SELECT count() FROM {settings.clickhouse_database}.threats
        WHERE {time_sql}
          {device_filter} {sev_filter}
    """, parameters=base_params).first_row
    total = total_row[0] if total_row else 0

    rows = client.query(f"""
        SELECT timestamp, device_id, severity, action, src_ip, dst_ip,
               user, threat, threat_level, app, hostname, utm_action, log_type
        FROM {settings.clickhouse_database}.threats
        WHERE {time_sql}
          {device_filter} {sev_filter}
        ORDER BY timestamp DESC
        LIMIT {{limit:Int32}} OFFSET {{offset:Int32}}
    """, parameters={
        **base_params, 'limit': limit, 'offset': offset
    }).result_rows

    from .mitre import classify_threat

    return {
        'total': total,
        'data': [
            {'timestamp': str(r[0]), 'device_id': r[1], 'severity': r[2],
             'action': r[3], 'src_ip': r[4], 'dst_ip': r[5], 'user': r[6],
             'threat': r[7], 'threat_level': r[8], 'app': r[9],
             'hostname': r[10], 'utm_action': r[11], 'log_type': r[12],
             # MITRE ATT&CK technique etiketleri — pattern matching ile
             'mitre': classify_threat(r[7], r[9], r[12])}
            for r in rows
        ]
    }


def get_severity_distribution(device_id: Optional[str], hours: int = 24, date: Optional[str] = None) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or ''}
    rows = client.query(f"""
        SELECT severity, count() AS cnt
        FROM {settings.clickhouse_database}.threats
        WHERE {time_sql}
          {device_filter}
        GROUP BY severity
        ORDER BY cnt DESC
    """, parameters=params).result_rows
    return [{'severity': r[0], 'count': r[1]} for r in rows]


# ─── Logs ────────────────────────────────────────────────────────────────────

def get_log_options(device_id: Optional[str], hours: int = 24, date: Optional[str] = None) -> dict:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    time_sql, time_params = _time_cond(hours, date)
    params: dict = {**time_params}
    if device_id:
        params['device_id'] = device_id
    client = get_client()

    def distinct(col: str, limit: int = 60) -> list:
        rows = client.query(f"""
            SELECT {col}, count() as cnt
            FROM {settings.clickhouse_database}.logs
            WHERE {time_sql}
              AND {col} != '' {device_filter}
            GROUP BY {col} ORDER BY cnt DESC LIMIT {limit}
        """, parameters=params).result_rows
        return [r[0] for r in rows]

    return {
        'actions':   distinct('action'),
        'log_types': distinct('log_type', 10),
        'users':     distinct('user', 50),
        'apps':      distinct('app', 50),
        'src_ips':   distinct('src_ip', 50),
        'hostnames': distinct('hostname', 50),
    }


def search_logs(filters: dict, limit: int, offset: int) -> dict:
    _hours = filters.get('hours', 24)
    _date = filters.get('date')
    time_sql, time_params = _time_cond(_hours, _date)
    wheres = [time_sql]
    params = {**time_params, 'limit': limit, 'offset': offset}

    for field in ('device_id', 'src_ip', 'dst_ip', 'user', 'action', 'log_type', 'log_subtype', 'app', 'hostname'):
        val = filters.get(field)
        if val:
            wheres.append(f"{field} = {{{field}:String}}")
            params[field] = val

    # Serbest metin araması: src_ip, dst_ip, hostname, user, app alanlarında
    q = (filters.get('q') or '').strip()
    if q:
        wheres.append(
            "(src_ip LIKE {q:String} OR dst_ip LIKE {q:String} "
            "OR hostname LIKE {q:String} OR user LIKE {q:String} OR app LIKE {q:String})"
        )
        params['q'] = f'%{q}%'

    where_sql = ' AND '.join(wheres)
    client = get_client()

    total_row = client.query(
        f"SELECT count() FROM {settings.clickhouse_database}.logs WHERE {where_sql}",
        parameters=params
    ).first_row
    total = min(total_row[0] if total_row else 0, 10000)

    rows = client.query(f"""
        SELECT timestamp, device_id, log_type, log_subtype, severity, action,
               src_ip, dst_ip, user, app, hostname, sent_byte, rcvd_byte, raw_log
        FROM {settings.clickhouse_database}.logs
        WHERE {where_sql}
        ORDER BY timestamp DESC
        LIMIT {{limit:Int32}} OFFSET {{offset:Int32}}
    """, parameters=params).result_rows

    return {
        'total': total,
        'data': [
            {'timestamp': str(r[0]), 'device_id': r[1], 'log_type': r[2],
             'log_subtype': r[3], 'severity': r[4], 'action': r[5],
             'src_ip': r[6], 'dst_ip': r[7], 'user': r[8], 'app': r[9],
             'hostname': r[10], 'sent_byte': r[11], 'rcvd_byte': r[12],
             'raw_log': r[13]}
            for r in rows
        ]
    }


# ─── Dashboard ek widget'lar ─────────────────────────────────────────────────

def get_top_sources(device_id: Optional[str], hours: int = 24, limit: int = 10, date: Optional[str] = None) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or '', 'limit': limit}
    rows = client.query(f"""
        SELECT src_ip,
               sum(sent_delta + rcvd_delta) AS bytes,
               count()                    AS sessions,
               countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND src_ip != ''
          {device_filter}
        GROUP BY src_ip
        ORDER BY bytes DESC
        LIMIT {{limit:Int32}}
    """, parameters=params).result_rows
    return [{'src_ip': r[0], 'bytes': r[1], 'sessions': r[2], 'blocked': r[3]} for r in rows]


def get_top_countries(device_id: Optional[str], hours: int = 24, limit: int = 10, date: Optional[str] = None) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or '', 'limit': limit}
    rows = client.query(f"""
        SELECT dst_country,
               count()                    AS sessions,
               sum(sent_delta + rcvd_delta) AS bytes,
               countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND dst_country != ''
          {device_filter}
        GROUP BY dst_country
        ORDER BY sessions DESC
        LIMIT {{limit:Int32}}
    """, parameters=params).result_rows
    return [{'country': r[0], 'sessions': r[1], 'bytes': r[2], 'blocked': r[3]} for r in rows]


def get_top_categories(device_id: Optional[str], hours: int = 24, limit: int = 10, date: Optional[str] = None) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or '', 'limit': limit}
    rows = client.query(f"""
        SELECT if(cat_desc != '', cat_desc, app_cat) AS category,
               count()                         AS sessions,
               countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND (cat_desc != '' OR app_cat != '')
          {device_filter}
        GROUP BY category
        ORDER BY sessions DESC
        LIMIT {{limit:Int32}}
    """, parameters=params).result_rows
    return [{'category': r[0], 'sessions': r[1], 'blocked': r[2]} for r in rows]


def get_device_traffic(device_id: Optional[str], hours: int = 24, date: Optional[str] = None) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or ''}
    rows = client.query(f"""
        SELECT device_id,
               sum(sent_delta + rcvd_delta) AS bytes,
               count()                    AS sessions,
               countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          {device_filter}
        GROUP BY device_id
        ORDER BY bytes DESC
    """, parameters=params).result_rows
    return [{'device_id': r[0], 'bytes': r[1], 'sessions': r[2], 'blocked': r[3]} for r in rows]


def get_action_trend(device_id: Optional[str], hours: int = 24, date: Optional[str] = None) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or ''}
    rows = client.query(f"""
        SELECT toStartOfHour(timestamp) AS hour,
               countIf(action NOT IN ('deny','drop','block','blocked','reset')) AS allowed,
               countIf(action IN ('deny','drop','block','blocked','reset'))     AS blocked
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          {device_filter}
        GROUP BY hour
        ORDER BY hour
    """, parameters=params).result_rows
    return [{'hour': str(r[0]), 'allowed': r[1], 'blocked': r[2]} for r in rows]


def get_recent_threats(device_id: Optional[str], limit: int = 8) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    rows = client.query(f"""
        SELECT timestamp, device_id, severity, src_ip, user, threat, action
        FROM {settings.clickhouse_database}.threats
        WHERE 1=1 {device_filter}
        ORDER BY timestamp DESC
        LIMIT {{limit:Int32}}
    """, parameters={'device_id': device_id or '', 'limit': limit}).result_rows
    return [
        {'timestamp': str(r[0]), 'device_id': r[1], 'severity': r[2],
         'src_ip': r[3], 'user': r[4], 'threat': r[5], 'action': r[6]}
        for r in rows
    ]


# ─── Policy Analysis ────────────────────────────────────────────────────────

def get_policy_insights(device_id: Optional[str], hours: int = 24, compare_hours: int = 168) -> dict:
    """Policy optimizasyon önerileri:
      - dormant: uzun pencerede hit alıp kısa pencerede 0 hit (gölgede kalan kural)
      - low_usage: kısa pencerede <10 hit (devre dışı bırakılabilir adayı)
      - too_broad: çok fazla src/dst/app çeşitliliği (any-any benzeri kural)
      - no_blocks: hit>100 ama blocked=0 (izin-only, denetim eksik)
      - high_block_rate: blocked >= %90 hit (muhtemelen yanlış konfig, ya da koruma kuralı)
    """
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    params = {'hours': hours, 'compare_hours': compare_hours, 'device_id': device_id or ''}

    # Tek query'de iki pencere — short window (hours) ve long window (compare_hours)
    rows = client.query(f"""
        SELECT
            policy_name,
            policy_id,
            countIf(timestamp >= now() - INTERVAL {{hours:Int32}} HOUR)                       AS hits_short,
            countIf(timestamp >= now() - INTERVAL {{compare_hours:Int32}} HOUR)                AS hits_long,
            countIf(timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
                    AND action IN ('deny','drop','block','blocked','reset'))                   AS blocked_short,
            uniqIf(src_ip,  timestamp >= now() - INTERVAL {{compare_hours:Int32}} HOUR)       AS unique_src,
            uniqIf(dst_ip,  timestamp >= now() - INTERVAL {{compare_hours:Int32}} HOUR)       AS unique_dst,
            uniqIf(app,     timestamp >= now() - INTERVAL {{compare_hours:Int32}} HOUR
                            AND app != '')                                                     AS unique_apps,
            sumIf(sent_delta + rcvd_delta,
                  timestamp >= now() - INTERVAL {{hours:Int32}} HOUR)                          AS bytes_short
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{compare_hours:Int32}} HOUR
          AND log_subtype = 'forward'
          AND policy_name != ''
          {device_filter}
        GROUP BY policy_name, policy_id
        HAVING hits_long > 0
        ORDER BY hits_long DESC
    """, parameters=params).result_rows

    insights = []
    for r in rows:
        policy_name, policy_id, hits_s, hits_l, blocked_s, uniq_src, uniq_dst, uniq_apps, bytes_s = r
        flags: list[str] = []
        block_rate = (blocked_s / hits_s) if hits_s > 0 else 0

        # Dormant: uzun pencerede var, kısa pencerede 0 — gölgede kalmış
        if hits_l >= 50 and hits_s == 0:
            flags.append('dormant')
        # Low usage: kısa pencerede çok az
        elif hits_s > 0 and hits_s < 10 and hits_l >= 100:
            flags.append('low_usage')

        # Too broad: çok fazla farklı kaynak/hedef/uygulama
        if uniq_src >= 100 and uniq_dst >= 100 and uniq_apps >= 20:
            flags.append('too_broad')

        # No blocks: yoğun policy ama hiç engelleme yok
        if hits_s >= 100 and blocked_s == 0:
            flags.append('no_blocks')

        # High block rate: %90+ engel — yanlış konfig veya koruma kuralı
        if hits_s >= 50 and block_rate >= 0.90:
            flags.append('high_block_rate')

        if flags:
            insights.append({
                'policy_name': policy_name,
                'policy_id': policy_id,
                'hits_short': hits_s,
                'hits_long': hits_l,
                'blocked_short': blocked_s,
                'block_rate': round(block_rate * 100, 1),
                'unique_src': uniq_src,
                'unique_dst': uniq_dst,
                'unique_apps': uniq_apps,
                'bytes_short': bytes_s,
                'flags': flags,
            })

    # Özet sayım
    summary = {
        'total_with_issues': len(insights),
        'by_flag': {
            'dormant':         sum(1 for i in insights if 'dormant' in i['flags']),
            'low_usage':       sum(1 for i in insights if 'low_usage' in i['flags']),
            'too_broad':       sum(1 for i in insights if 'too_broad' in i['flags']),
            'no_blocks':       sum(1 for i in insights if 'no_blocks' in i['flags']),
            'high_block_rate': sum(1 for i in insights if 'high_block_rate' in i['flags']),
        },
        'compare_hours': compare_hours,
        'window_hours': hours,
    }

    return {'summary': summary, 'insights': insights}


def get_policy_stats(device_id: Optional[str], hours: int = 24, limit: int = 50, date: Optional[str] = None) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or '', 'limit': limit}
    rows = client.query(f"""
        SELECT policy_name,
               policy_id,
               count()                                                            AS hits,
               countIf(action NOT IN ('deny','drop','block','blocked','reset'))   AS allowed,
               countIf(action IN ('deny','drop','block','blocked','reset'))       AS blocked,
               uniq(src_ip)                                                       AS unique_src,
               uniq(dst_ip)                                                       AS unique_dst,
               sum(sent_delta + rcvd_delta)                                         AS bytes,
               groupUniqArray(3)(src_interface)                                   AS src_intfs,
               groupUniqArray(3)(dst_interface)                                   AS dst_intfs
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND log_subtype = 'forward'
          AND policy_name != ''
          {device_filter}
        GROUP BY policy_name, policy_id
        ORDER BY hits DESC
        LIMIT {{limit:Int32}}
    """, parameters=params).result_rows
    return [{
        'policy_name': r[0], 'policy_id': r[1],
        'hits': r[2], 'allowed': r[3], 'blocked': r[4],
        'unique_src': r[5], 'unique_dst': r[6], 'bytes': r[7],
        'src_intfs': list(r[8]), 'dst_intfs': list(r[9])
    } for r in rows]


# ─── Alert metrikleri ────────────────────────────────────────────────────────

def get_metric_value(device_id: Optional[str], metric: str, window_minutes: int) -> float:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()

    if metric == 'threat_count':
        row = client.query(f"""
            SELECT count() FROM {settings.clickhouse_database}.threats
            WHERE timestamp >= now() - INTERVAL {{w:Int32}} MINUTE {device_filter}
        """, parameters={'w': window_minutes, 'device_id': device_id or ''}).first_row
    elif metric == 'blocked_count':
        row = client.query(f"""
            SELECT count() FROM {settings.clickhouse_database}.logs
            WHERE timestamp >= now() - INTERVAL {{w:Int32}} MINUTE
              AND action IN ('deny','drop','block','blocked','reset') {device_filter}
        """, parameters={'w': window_minutes, 'device_id': device_id or ''}).first_row
    elif metric == 'bandwidth_gb':
        row = client.query(f"""
            SELECT sum(sent_delta + rcvd_delta) / 1073741824 FROM {settings.clickhouse_database}.logs
            WHERE timestamp >= now() - INTERVAL {{w:Int32}} MINUTE {device_filter}
        """, parameters={'w': window_minutes, 'device_id': device_id or ''}).first_row
    else:
        return 0.0

    return float(row[0]) if row and row[0] else 0.0


# ─── App Control & Web Filter ────────────────────────────────────────────────

def get_app_hits(device_id: Optional[str], hours: int = 24, limit: int = 50,
                 action_filter: Optional[str] = None, date: Optional[str] = None) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    action_f = "AND action IN ('deny','drop','block','blocked','reset')" if action_filter == 'blocked' else \
               "AND action NOT IN ('deny','drop','block','blocked','reset')" if action_filter == 'allowed' else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or '', 'limit': limit}
    # utm/app-ctrl loglarından al — traffic loglarındaki protokol tespitini dahil etme
    rows = client.query(f"""
        SELECT app,
               if(app_cat != '', app_cat, app_cat)  AS category,
               count()                               AS hits,
               countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked,
               countIf(action NOT IN ('deny','drop','block','blocked','reset')) AS allowed,
               sum(sent_delta + rcvd_delta)            AS bytes,
               uniq(src_ip)                          AS unique_ips
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND log_type = 'utm' AND log_subtype = 'app-ctrl'
          AND app != ''
          {device_filter} {action_f}
        GROUP BY app, category
        ORDER BY hits DESC
        LIMIT {{limit:Int32}}
    """, parameters=params).result_rows
    return [{'app': r[0], 'category': r[1], 'hits': r[2], 'blocked': r[3],
             'allowed': r[4], 'bytes': r[5], 'unique_ips': r[6]} for r in rows]


def get_web_hits(device_id: Optional[str], hours: int = 24, limit: int = 50,
                 action_filter: Optional[str] = None, date: Optional[str] = None) -> list[dict]:
    """Kategori bazlı web trafik istatistikleri.
    Webfilter UTM'de 3+ farklı kategori varsa onu kullan, yoksa traffic app_cat kullan."""
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    action_f = "AND action IN ('deny','drop','block','blocked','reset')" if action_filter == 'blocked' else \
               "AND action NOT IN ('deny','drop','block','blocked','reset')" if action_filter == 'allowed' else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    base_params = {**time_params, 'device_id': device_id or ''}

    # Webfilter UTM'de kaç farklı kategori var?
    wf_cats = client.query(f"""
        SELECT uniqExact(cat_desc) FROM {settings.clickhouse_database}.logs
        WHERE log_type = 'utm' AND log_subtype = 'webfilter'
          AND cat_desc != ''
          AND {time_sql}
          {device_filter}
    """, parameters=base_params).first_row[0]

    if wf_cats >= 10:
        # Yeterli çeşitlilikte webfilter UTM logu var (log-all-url=enable gerektirir)
        rows = client.query(f"""
            SELECT if(cat_desc != '', cat_desc, 'Uncategorized') AS category,
                   count()                         AS hits,
                   countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked,
                   countIf(action NOT IN ('deny','drop','block','blocked','reset')) AS allowed,
                   uniq(src_ip)                    AS unique_ips,
                   uniq(user)                      AS unique_users
            FROM {settings.clickhouse_database}.logs
            WHERE {time_sql}
              AND log_type = 'utm' AND log_subtype = 'webfilter'
              {device_filter} {action_f}
            GROUP BY category
            ORDER BY hits DESC
            LIMIT {{limit:Int32}}
        """, parameters={**base_params, 'limit': limit}).result_rows
    else:
        # Webfilter UTM kategori çeşitliliği yetersiz — traffic app_cat kullan
        rows = client.query(f"""
            SELECT if(app_cat != '' AND app_cat != 'unscanned', app_cat, 'Uncategorized') AS category,
                   count()                         AS hits,
                   countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked,
                   countIf(action NOT IN ('deny','drop','block','blocked','reset')) AS allowed,
                   uniq(src_ip)                    AS unique_ips,
                   uniq(user)                      AS unique_users
            FROM {settings.clickhouse_database}.logs
            WHERE {time_sql}
              AND log_type = 'traffic' AND log_subtype = 'forward'
              AND app_cat != '' AND app_cat != 'unscanned'
              {device_filter} {action_f}
            GROUP BY category
            ORDER BY hits DESC
            LIMIT {{limit:Int32}}
        """, parameters={**base_params, 'limit': limit}).result_rows

    return [{'category': r[0], 'hits': r[1], 'blocked': r[2], 'allowed': r[3],
             'unique_ips': r[4], 'unique_users': r[5]} for r in rows]


def get_web_category_detail(device_id: Optional[str], category: str,
                             hours: int, limit: int = 100) -> list[dict]:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()

    # Hangi kaynakta bu kategori var? (cat_desc mi, app_cat mi)
    wf_count = client.query(f"""
        SELECT count() FROM {settings.clickhouse_database}.logs
        WHERE log_type = 'utm' AND log_subtype = 'webfilter'
          AND cat_desc = {{cat:String}}
          AND timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          {device_filter}
    """, parameters={'hours': hours, 'device_id': device_id or '', 'cat': category}).first_row[0]

    if wf_count > 0:
        # webfilter UTM loglarından — hostname/URL detayı var
        rows = client.query(f"""
            SELECT src_ip,
                   coalesce(nullif(user, ''), '') AS user,
                   hostname, dst_ip, app,
                   action, count() AS hits,
                   sum(sent_delta + rcvd_delta) AS bytes,
                   max(timestamp) AS last_seen
            FROM {settings.clickhouse_database}.logs
            WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
              AND log_type = 'utm' AND log_subtype = 'webfilter'
              AND cat_desc = {{cat:String}}
              {device_filter}
            GROUP BY src_ip, user, hostname, dst_ip, app, action
            ORDER BY hits DESC
            LIMIT {{limit:Int32}}
        """, parameters={'hours': hours, 'device_id': device_id or '',
                         'cat': category, 'limit': limit}).result_rows
    else:
        # traffic loglarından app_cat kullan
        rows = client.query(f"""
            SELECT src_ip,
                   any(user) AS user,
                   any(hostname) AS hostname,
                   dst_ip, app,
                   action, count() AS hits,
                   sum(sent_delta + rcvd_delta) AS bytes,
                   max(timestamp) AS last_seen
            FROM {settings.clickhouse_database}.logs
            WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
              AND log_type = 'traffic' AND log_subtype = 'forward'
              AND if(app_cat != '' AND app_cat != 'unscanned', app_cat, 'Uncategorized') = {{cat:String}}
              {device_filter}
            GROUP BY src_ip, dst_ip, app, action
            ORDER BY hits DESC
            LIMIT {{limit:Int32}}
        """, parameters={'hours': hours, 'device_id': device_id or '',
                         'cat': category, 'limit': limit}).result_rows

    return [{'src_ip': r[0], 'user': r[1], 'hostname': r[2], 'dst_ip': r[3],
             'app': r[4], 'action': r[5], 'hits': r[6], 'bytes': r[7],
             'last_seen': str(r[8])} for r in rows]


def get_interface_traffic(device_id: Optional[str], hours: int = 24, date: Optional[str] = None) -> list[dict]:
    """Her arabirim çifti için trafik istatistikleri — WAN analizi için."""
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or ''}
    rows = client.query(f"""
        SELECT
            src_interface,
            dst_interface,
            count()                 AS sessions,
            sum(sent_delta + rcvd_delta) AS bytes,
            uniqExact(src_ip)       AS unique_src
        FROM {settings.clickhouse_database}.logs
        WHERE log_type = 'traffic' AND log_subtype = 'forward'
          AND src_interface != ''
          AND dst_interface != ''
          AND {time_sql}
          {device_filter}
        GROUP BY src_interface, dst_interface
        ORDER BY sessions DESC
        LIMIT 50
    """, parameters=params).result_rows
    return [
        {'src_interface': r[0], 'dst_interface': r[1],
         'sessions': r[2], 'bytes': r[3], 'unique_src': r[4]}
        for r in rows
    ]


def get_geo_stats(device_id: Optional[str], hours: int = 24, limit: int = 30, date: Optional[str] = None) -> dict:
    """Kaynak ve hedef ülke bazlı trafik istatistikleri — Coğrafi harita için."""
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    time_sql, time_params = _time_cond(hours, date)
    params = {**time_params, 'device_id': device_id or '', 'limit': limit}

    src_rows = client.query(f"""
        SELECT src_country,
               count()                                                          AS sessions,
               countIf(action IN ('deny','drop','block','blocked','reset'))     AS blocked,
               sum(sent_delta + rcvd_delta) AS bytes,
               uniqExact(src_ip)                                                AS unique_ips
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND src_country != ''
          AND src_country NOT LIKE 'Reserved%'
          AND log_subtype = 'forward'
          {device_filter}
        GROUP BY src_country
        ORDER BY sessions DESC
        LIMIT {{limit:Int32}}
    """, parameters=params).result_rows

    dst_rows = client.query(f"""
        SELECT dst_country,
               count()                                                          AS sessions,
               countIf(action IN ('deny','drop','block','blocked','reset'))     AS blocked,
               sum(sent_delta + rcvd_delta) AS bytes,
               uniqExact(dst_ip)                                                AS unique_ips
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND dst_country != ''
          AND dst_country NOT LIKE 'Reserved%'
          AND log_subtype = 'forward'
          {device_filter}
        GROUP BY dst_country
        ORDER BY sessions DESC
        LIMIT {{limit:Int32}}
    """, parameters=params).result_rows

    def to_dict(rows, key):
        return [{'country': r[0], 'sessions': r[1], 'blocked': r[2],
                 'bytes': r[3], 'unique_ips': r[4]} for r in rows]

    return {
        'src_countries': to_dict(src_rows, 'src_country'),
        'dst_countries': to_dict(dst_rows, 'dst_country'),
    }


def get_host_detail(device_id: Optional[str], ip: str,
                    hours: int, limit: int = 200) -> dict:
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()

    # Genel istatistik
    stat = client.query(f"""
        SELECT count() AS sessions,
               countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked,
               sum(sent_delta + rcvd_delta) AS bytes,
               uniq(dst_ip) AS unique_dst,
               uniq(app) AS unique_apps,
               any(user) AS last_user
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND src_ip = {{ip:String}}
          {device_filter}
    """, parameters={'hours': hours, 'ip': ip, 'device_id': device_id or ''}).first_row

    # Son loglar
    rows = client.query(f"""
        SELECT timestamp, device_id, log_type, action, dst_ip, dst_port,
               user, app, cat_desc, sent_byte, rcvd_byte, hostname
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND src_ip = {{ip:String}}
          {device_filter}
        ORDER BY timestamp DESC
        LIMIT {{limit:Int32}}
    """, parameters={'hours': hours, 'ip': ip, 'device_id': device_id or '',
                     'limit': limit}).result_rows

    return {
        'ip': ip,
        'stats': {
            'sessions': stat[0], 'blocked': stat[1], 'bytes': stat[2],
            'unique_dst': stat[3], 'unique_apps': stat[4], 'last_user': stat[5]
        } if stat else {},
        'logs': [
            {'timestamp': str(r[0]), 'device_id': r[1], 'log_type': r[2],
             'action': r[3], 'dst_ip': r[4], 'dst_port': r[5], 'user': r[6],
             'app': r[7], 'category': r[8], 'sent_byte': r[9],
             'rcvd_byte': r[10], 'hostname': r[11]}
            for r in rows
        ]
    }


# ─── Host inspect: risk score / timeline / peers ────────────────────────────

def get_host_risk_score(device_id: Optional[str], ip: str, hours: int = 24) -> dict:
    """0-100 risk skoru + skoru oluşturan faktörler.

    Formül (max katkıları):
      anomaly_count   × 10 → cap 30
      threat_events   × 8  → cap 20
      blocked_ratio   × 20 (oran 0-1)
      after_hours_pct × 10 (22:00-06:00 trafik yüzdesi 0-1)
      unique_dst > 100 → +10
      bytes > 5GB → +10
    """
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    params = {'hours': hours, 'ip': ip, 'device_id': device_id or ''}

    # Tek query'de tüm faktörler
    row = client.query(f"""
        SELECT
            count()                                                                AS sessions,
            countIf(action IN ('deny','drop','block','blocked','reset'))           AS blocked,
            sum(sent_delta + rcvd_delta)                                            AS bytes,
            uniq(dst_ip)                                                            AS unique_dst,
            countIf(severity IN ('high','critical') AND log_type = 'utm')           AS threat_events,
            countIf(toHour(timestamp) >= 22 OR toHour(timestamp) < 6)               AS after_hours_sessions,
            uniq(dst_port)                                                          AS unique_ports
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND src_ip = {{ip:String}}
          {device_filter}
    """, parameters=params).first_row

    if not row or row[0] == 0:
        return {
            'score': 0, 'level': 'unknown',
            'factors': [],
            'asset_class': 'unknown',
            'sessions': 0,
        }

    sessions, blocked, total_bytes, unique_dst, threat_events, after_hours, unique_ports = row

    # Anomali sayısı — anomalies tablosundan
    anom_row = client.query(f"""
        SELECT count() AS anom_count, max(severity) AS max_sev
        FROM {settings.clickhouse_database}.anomalies
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND src_ip = {{ip:String}}
    """, parameters={'hours': hours, 'ip': ip}).first_row
    anomaly_count = anom_row[0] if anom_row else 0

    # Faktör hesaplamaları
    blocked_ratio   = (blocked / sessions) if sessions > 0 else 0
    after_hours_pct = (after_hours / sessions) if sessions > 0 else 0

    factors = []
    score = 0.0

    if anomaly_count > 0:
        v = min(anomaly_count * 10, 30)
        score += v
        factors.append({'name': 'Anomali tespiti', 'value': anomaly_count, 'weight': round(v, 1)})

    if threat_events > 0:
        v = min(threat_events * 8, 20)
        score += v
        factors.append({'name': 'Yüksek/kritik tehdit', 'value': threat_events, 'weight': round(v, 1)})

    if blocked_ratio > 0.05:  # %5+ engel oranı kayda değer
        v = round(blocked_ratio * 20, 1)
        score += v
        factors.append({'name': 'Engel oranı', 'value': f'%{blocked_ratio*100:.1f}', 'weight': v})

    if after_hours_pct > 0.20:  # mesai dışı trafik anlamlı
        v = round(after_hours_pct * 10, 1)
        score += v
        factors.append({'name': 'Mesai dışı trafik', 'value': f'%{after_hours_pct*100:.1f}', 'weight': v})

    if unique_dst > 100:
        score += 10
        factors.append({'name': 'Çok fazla hedef IP', 'value': unique_dst, 'weight': 10})

    if total_bytes > 5 * 1024**3:  # > 5 GB
        score += 10
        factors.append({'name': 'Yüksek trafik hacmi', 'value': f'{total_bytes / 1024**3:.1f} GB', 'weight': 10})

    score = min(score, 100)

    # Seviye
    if score >= 70:   level = 'critical'
    elif score >= 40: level = 'high'
    elif score >= 20: level = 'medium'
    elif score > 0:   level = 'low'
    else:             level = 'safe'

    # Basit asset class (heuristic)
    if unique_ports >= 10 and sessions > 1000:
        asset_class = 'server'
    elif unique_ports >= 5:
        asset_class = 'workstation'
    elif unique_ports <= 2 and sessions > 100:
        asset_class = 'iot'
    else:
        asset_class = 'unknown'

    return {
        'score': round(score),
        'level': level,
        'asset_class': asset_class,
        'sessions': sessions,
        'factors': factors,
    }


def get_host_timeline(device_id: Optional[str], ip: str, hours: int = 24) -> list[dict]:
    """Host için birleşik olay zaman çizelgesi: anomali + yüksek tehdit + büyük transferler."""
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()

    events: list[dict] = []

    # Anomaliler
    try:
        rows = client.query(f"""
            SELECT timestamp, anomaly_type, severity, score, detail
            FROM {settings.clickhouse_database}.anomalies
            WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
              AND src_ip = {{ip:String}}
            ORDER BY timestamp DESC
            LIMIT 30
        """, parameters={'hours': hours, 'ip': ip}).result_rows
        for r in rows:
            events.append({
                'timestamp': str(r[0]),
                'type': 'anomaly',
                'subtype': r[1],
                'severity': r[2],
                'score': r[3],
                'title': f'Anomali: {r[1]}',
                'detail': r[4],
            })
    except Exception:
        pass  # anomalies tablosu yoksa atla

    # Yüksek/kritik tehditler
    rows = client.query(f"""
        SELECT timestamp, severity, threat, dst_ip, app, action
        FROM {settings.clickhouse_database}.threats
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND src_ip = {{ip:String}}
          AND severity IN ('high','critical')
          {device_filter}
        ORDER BY timestamp DESC
        LIMIT 30
    """, parameters={'hours': hours, 'ip': ip, 'device_id': device_id or ''}).result_rows
    for r in rows:
        events.append({
            'timestamp': str(r[0]),
            'type': 'threat',
            'subtype': r[2] or 'utm',
            'severity': r[1],
            'title': f'Tehdit: {r[2] or "UTM signature"}',
            'detail': f'{r[5]} · {r[4] or "—"} · → {r[3]}',
        })

    # Büyük transferler — tek session > 100 MB
    rows = client.query(f"""
        SELECT timestamp, sent_byte, rcvd_byte, dst_ip, app, dst_port
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND src_ip = {{ip:String}}
          AND log_subtype = 'forward'
          AND (sent_byte + rcvd_byte) > 100 * 1024 * 1024
          {device_filter}
        ORDER BY (sent_byte + rcvd_byte) DESC
        LIMIT 20
    """, parameters={'hours': hours, 'ip': ip, 'device_id': device_id or ''}).result_rows
    for r in rows:
        sent, rcvd = r[1] or 0, r[2] or 0
        total_mb = (sent + rcvd) / 1024 / 1024
        events.append({
            'timestamp': str(r[0]),
            'type': 'large_transfer',
            'subtype': r[4] or 'unknown',
            'severity': 'high' if total_mb > 1024 else 'medium',
            'title': f'Büyük transfer: {total_mb:.0f} MB',
            'detail': f'↗ {sent/1024/1024:.0f} MB / ↙ {rcvd/1024/1024:.0f} MB · {r[4] or "—"} · → {r[3]}:{r[5]}',
        })

    # En son ilk görülme
    events.sort(key=lambda e: e['timestamp'], reverse=True)
    return events[:60]


def get_host_top_peers(device_id: Optional[str], ip: str, hours: int = 24, limit: int = 10) -> list[dict]:
    """Bu host en çok hangi IP'lerle konuşmuş? Top dst_ip listesi."""
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    client = get_client()
    rows = client.query(f"""
        SELECT
            dst_ip,
            any(hostname) AS hostname,
            count()       AS sessions,
            sum(sent_delta + rcvd_delta) AS bytes,
            countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked,
            uniq(dst_port) AS unique_ports
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND src_ip = {{ip:String}}
          AND dst_ip != ''
          AND dst_ip != '0.0.0.0'
          {device_filter}
        GROUP BY dst_ip
        ORDER BY bytes DESC
        LIMIT {{limit:Int32}}
    """, parameters={'hours': hours, 'ip': ip, 'device_id': device_id or '', 'limit': limit}).result_rows
    return [
        {'dst_ip': r[0], 'hostname': r[1], 'sessions': r[2],
         'bytes': r[3], 'blocked': r[4], 'unique_ports': r[5]}
        for r in rows
    ]


def get_vpn_users(device_id: Optional[str], hours: int = 24, search: str = '', date: Optional[str] = None) -> list[dict]:
    """
    SSL VPN / IPsec VPN kullanıcılarını event/vpn loglarından çeker.
    Traffic loglarında user alanı boş olan VPN kullanıcılarını da kapsar.
    """
    client = get_client()
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    search_filter = "AND user ILIKE {search:String}" if search else ""
    time_sql, time_params = _time_cond(hours, date)

    rows = client.query(f"""
        SELECT
            user,
            countIf(action IN ('tunnel-up', 'ssl-login', 'login'))      AS logins,
            countIf(action IN ('tunnel-down', 'ssl-logout', 'logout'))   AS logouts,
            countIf(action LIKE '%fail%' OR action LIKE '%error%')       AS failed,
            min(timestamp)                                                AS first_seen,
            max(timestamp)                                                AS last_seen,
            argMax(src_ip, timestamp)                                     AS last_src_ip,
            uniqExact(src_ip)                                             AS unique_ips,
            count()                                                       AS total_events
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND log_type = 'event'
          AND log_subtype = 'vpn'
          AND user != ''
          {device_filter}
          {search_filter}
        GROUP BY user
        ORDER BY last_seen DESC
        LIMIT 500
    """, parameters={
        **time_params,
        'device_id': device_id or '',
        'search': f'%{search}%' if search else ''
    }).result_rows

    return [
        {
            'user':         r[0],
            'logins':       r[1],
            'logouts':      r[2],
            'failed':       r[3],
            'first_seen':   str(r[4]) if r[4] else None,
            'last_seen':    str(r[5]) if r[5] else None,
            'last_src_ip':  r[6],
            'unique_ips':   r[7],
            'total_events': r[8],
            'status':       'active' if r[1] > r[2] else 'inactive',
        }
        for r in rows
    ]


def get_compliance_data(device_id: Optional[str], hours: int) -> dict:
    """
    Compliance raporları için tek seferde tüm veriyi döndürür.
    ISO 27001 / KVKK / Yönetim Özeti.
    """
    client = get_client()
    device_filter = "AND device_id = {device_id:String}" if device_id else ""
    p = {'hours': hours, 'device_id': device_id or ''}

    # 1. Özet istatistikler
    s = client.query(f"""
        SELECT
            count()                                                          AS total,
            countIf(action IN ('deny','drop','block','blocked','reset'))     AS blocked,
            uniqExact(src_ip)                                                AS unique_devices,
            uniqExact(if(user != '', user, src_ip))                          AS unique_users,
            sum(sent_delta + rcvd_delta)                                       AS total_bytes,
            countIf(threat != '')                                            AS threat_events,
            uniqExact(dst_country)                                           AS countries_reached
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND log_subtype = 'forward'
          {device_filter}
    """, parameters=p).first_row
    summary = {
        'total': s[0], 'blocked': s[1], 'block_rate': round(s[1]/s[0]*100, 1) if s[0] else 0,
        'unique_devices': s[2], 'unique_users': s[3],
        'total_bytes': s[4], 'threat_events': s[5], 'countries_reached': s[6],
    } if s else {}

    # 2. Top tehditler
    threat_rows = client.query(f"""
        SELECT threat, severity, count() AS hits, uniqExact(src_ip) AS affected
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND threat != '' {device_filter}
        GROUP BY threat, severity
        ORDER BY hits DESC LIMIT 10
    """, parameters=p).result_rows
    top_threats = [{'threat': r[0], 'severity': r[1], 'hits': r[2], 'affected': r[3]} for r in threat_rows]

    # 3. Politika ihlalleri (engellenen bağlantılar)
    policy_rows = client.query(f"""
        SELECT policy_name, count() AS violations, uniqExact(src_ip) AS sources,
               uniqExact(dst_ip) AS destinations
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND action IN ('deny','drop','block','blocked','reset')
          AND policy_name != '' {device_filter}
        GROUP BY policy_name
        ORDER BY violations DESC LIMIT 10
    """, parameters=p).result_rows
    policy_violations = [{'policy': r[0], 'violations': r[1], 'sources': r[2], 'destinations': r[3]} for r in policy_rows]

    # 4. Top kullanıcılar (KVKK / erişim denetimi)
    user_rows = client.query(f"""
        SELECT user, count() AS sessions,
               sum(sent_delta + rcvd_delta) AS total_bytes,
               uniqExact(dst_ip) AS unique_dst,
               countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND user != '' AND log_subtype = 'forward' {device_filter}
        GROUP BY user ORDER BY total_bytes DESC LIMIT 15
    """, parameters=p).result_rows
    top_users = [{'user': r[0], 'sessions': r[1], 'total_bytes': r[2],
                  'unique_dst': r[3], 'blocked': r[4]} for r in user_rows]

    # 5. Dışarıya giden veri — ülke bazlı (KVKK: yurt dışı transferi)
    country_rows = client.query(f"""
        SELECT dst_country, count() AS sessions, sum(sent_delta) AS sent_bytes,
               uniqExact(src_ip) AS sources
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND log_subtype = 'forward'
          AND dst_country != '' AND dst_country NOT IN ('Reserved', 'Turkey', '')
          {device_filter}
        GROUP BY dst_country ORDER BY sent_bytes DESC LIMIT 15
    """, parameters=p).result_rows
    external_countries = [{'country': r[0], 'sessions': r[1], 'sent_bytes': r[2], 'sources': r[3]}
                          for r in country_rows]

    # 6. Günlük trend
    trend_rows = client.query(f"""
        SELECT toDate(timestamp) AS day,
               count() AS sessions,
               countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked,
               sum(sent_delta + rcvd_delta) AS bytes
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND log_subtype = 'forward' {device_filter}
        GROUP BY day ORDER BY day
    """, parameters=p).result_rows
    daily_trend = [{'day': str(r[0]), 'sessions': r[1], 'blocked': r[2], 'bytes': r[3]}
                   for r in trend_rows]

    # 7. Şüpheli kaynak IP'ler (çok sayıda blok)
    risk_rows = client.query(f"""
        SELECT src_ip, count() AS total,
               countIf(action IN ('deny','drop','block','blocked','reset')) AS blocked,
               uniqExact(dst_port) AS unique_ports,
               any(user) AS user
        FROM {settings.clickhouse_database}.logs
        WHERE timestamp >= now() - INTERVAL {{hours:Int32}} HOUR
          AND log_subtype = 'forward' {device_filter}
        GROUP BY src_ip
        HAVING blocked >= 10
        ORDER BY blocked DESC LIMIT 10
    """, parameters=p).result_rows
    risky_sources = [{'ip': r[0], 'total': r[1], 'blocked': r[2],
                      'unique_ports': r[3], 'user': r[4]} for r in risk_rows]

    return {
        'period_hours':      hours,
        'generated_at':      str(__import__('datetime').datetime.utcnow()),
        'summary':           summary,
        'top_threats':       top_threats,
        'policy_violations': policy_violations,
        'top_users':         top_users,
        'external_countries': external_countries,
        'daily_trend':       daily_trend,
        'risky_sources':     risky_sources,
    }


def get_top_domains(
    device_id: Optional[str], hours: int = 24,
    limit: int = 100, search: str = '',
    category: str = '', blocked_only: bool = False,
    date: Optional[str] = None
) -> dict:
    """
    En çok erişilen alan adları (hostname alanından).
    Kategori özeti + domain listesi döndürür.
    """
    client = get_client()
    device_filter  = "AND device_id = {device_id:String}" if device_id else ""
    search_filter  = "AND hostname ILIKE {search:String}" if search else ""
    cat_filter     = "AND cat_desc = {category:String}" if category else ""
    block_filter   = "AND action IN ('deny','drop','block','blocked','reset')" if blocked_only else ""
    time_sql, time_params = _time_cond(hours, date)
    p = {**time_params, 'device_id': device_id or '', 'limit': limit,
         'search': f'%{search}%' if search else '',
         'category': category}

    # Hostname verisi UTM loglarından gelir (app-ctrl, webfilter, ssl).
    # traffic/forward loglarında hostname boş olduğu için filtre kaldırıldı.

    # Kategori dağılımı
    cat_rows = client.query(f"""
        SELECT
            cat_desc,
            count()                                                         AS sessions,
            sum(sent_delta + rcvd_delta)                                      AS bytes,
            countIf(action IN ('deny','drop','block','blocked','reset'))    AS blocked
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND cat_desc != '' AND hostname != ''
          {device_filter}
        GROUP BY cat_desc
        ORDER BY sessions DESC
        LIMIT 20
    """, parameters=p).result_rows
    categories = [{'category': r[0], 'sessions': r[1], 'bytes': r[2], 'blocked': r[3]}
                  for r in cat_rows]

    # Top domain listesi
    rows = client.query(f"""
        SELECT
            hostname,
            count()                                                         AS sessions,
            countIf(action IN ('deny','drop','block','blocked','reset'))    AS blocked,
            sum(sent_delta + rcvd_delta)                                      AS bytes,
            sum(sent_delta)                                                 AS sent,
            uniqExact(src_ip)                                               AS unique_devices,
            uniqExact(if(user != '', user, src_ip))                         AS unique_users,
            any(cat_desc)                                                   AS category,
            any(dst_ip)                                                     AS sample_ip,
            max(timestamp)                                                  AS last_seen
        FROM {settings.clickhouse_database}.logs
        WHERE {time_sql}
          AND hostname != ''
          {device_filter} {search_filter} {cat_filter} {block_filter}
        GROUP BY hostname
        ORDER BY sessions DESC
        LIMIT {{limit:Int32}}
    """, parameters=p).result_rows

    domains = [
        {
            'hostname':       r[0],
            'sessions':       r[1],
            'blocked':        r[2],
            'block_rate':     round(r[2] / r[1] * 100, 1) if r[1] else 0,
            'bytes':          r[3],
            'sent':           r[4],
            'unique_devices': r[5],
            'unique_users':   r[6],
            'category':       r[7] or '',
            'sample_ip':      r[8] or '',
            'last_seen':      str(r[9]) if r[9] else None,
        }
        for r in rows
    ]

    return {'categories': categories, 'domains': domains}
