from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # ClickHouse
    clickhouse_host: str = 'clickhouse'
    clickhouse_port: int = 8123
    clickhouse_database: str = 'fortilens'
    clickhouse_user: str = 'default'
    clickhouse_password: str = ''

    # Redis
    redis_host: str = 'redis'
    redis_port: int = 6379
    redis_password: str = ''

    # SQLite
    database_url: str = 'sqlite+aiosqlite:////data/fortilens.db'

    # JWT
    secret_key: str = 'change_me'
    algorithm: str = 'HS256'
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 7

    # Admin (ilk başlatma)
    admin_username: str = 'admin'
    admin_password: str = 'admin'

    # SMTP
    smtp_host: str = ''
    smtp_port: int = 587
    smtp_user: str = ''
    smtp_password: str = ''
    smtp_from: str = 'FortiLens <noreply@localhost>'

    # AbuseIPDB (Tehdit İstihbaratı)
    abuseipdb_api_key: str = ''

    # Alert worker
    alert_check_interval: int = 60

    # CORS
    cors_allowed_origins: str = 'http://localhost,http://localhost:80'

    log_level: str = 'INFO'

    class Config:
        env_file = '.env'
        case_sensitive = False


settings = Settings()

# Fail-fast: varsayılan secret ve admin şifre production'da KULLANILMAMALI.
_INSECURE_SECRETS = {'change_me', 'CHANGE_ME', 'default', 'secret'}
_INSECURE_ADMIN_PWS = {'admin', 'password', 'admin123', 'changeme'}
if settings.secret_key in _INSECURE_SECRETS:
    raise RuntimeError(
        "SECRET_KEY güvensiz varsayılan değerde. Benzersiz bir değer ata (örn. openssl rand -hex 32)."
    )
if settings.admin_password in _INSECURE_ADMIN_PWS:
    raise RuntimeError(
        "ADMIN_PASSWORD güvensiz varsayılan değerde. Güçlü bir şifre ata."
    )
