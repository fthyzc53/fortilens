import logging
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import DeclarativeBase

from .config import settings

logger = logging.getLogger(__name__)

engine = create_async_engine(settings.database_url, echo=False)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        yield session


# Mevcut tabloya eklenecek yeni kolonlar (SQLAlchemy create_all sadece yeni tablolar oluşturur,
# var olan tabloya kolon EKLEMEZ). Burada raw ALTER TABLE çalıştırılır; kolon zaten varsa atlanır.
_MIGRATIONS: list[tuple[str, str, str]] = [
    # (table, column, ddl)
    ('alert_rules', 'slack_webhook',   "ALTER TABLE alert_rules ADD COLUMN slack_webhook VARCHAR(512)"),
    ('alert_rules', 'teams_webhook',   "ALTER TABLE alert_rules ADD COLUMN teams_webhook VARCHAR(512)"),
    ('alert_rules', 'generic_webhook', "ALTER TABLE alert_rules ADD COLUMN generic_webhook VARCHAR(512)"),
]


async def _run_lightweight_migrations(conn):
    """SQLite raw ALTER TABLE — kolon yoksa ekler."""
    for table, column, ddl in _MIGRATIONS:
        try:
            res = await conn.execute(text(f"PRAGMA table_info({table})"))
            existing = {row[1] for row in res.fetchall()}
            if column not in existing:
                await conn.execute(text(ddl))
                logger.info("Migration: %s.%s eklendi", table, column)
        except OperationalError as e:
            # Tablo henüz yoksa migration atlanır (create_all sırasında oluşur, zaten kolonlar dahil olur)
            logger.debug("Migration atlandı (%s.%s): %s", table, column, e)


async def init_db():
    """Tabloları oluştur ve admin kullanıcıyı ekle. Çoklu worker'a karşı dirençli."""
    from ..models.user import User
    from ..models.device import Device
    from ..models.alert_rule import AlertRule
    from ..models.saved_query import SavedQuery  # noqa: F401 — create_all için import gerekli
    from passlib.context import CryptContext

    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            await _run_lightweight_migrations(conn)
    except OperationalError as e:
        # Çoklu uvicorn worker yarış durumu: başka bir worker tabloyu az önce oluşturdu.
        # "table already exists" hatasını yutuyoruz; tablolar zaten yerinde.
        msg = str(e).lower()
        if 'already exists' in msg or 'duplicate column' in msg:
            logger.warning("init_db race detected, geçiyoruz: %s", e)
        else:
            raise

    # Admin yoksa oluştur
    pwd_ctx = CryptContext(schemes=['bcrypt'], deprecated='auto')
    async with AsyncSessionLocal() as session:
        from sqlalchemy import select
        result = await session.execute(
            select(User).where(User.username == settings.admin_username)
        )
        if not result.scalar_one_or_none():
            admin = User(
                username=settings.admin_username,
                hashed_password=pwd_ctx.hash(settings.admin_password),
                role='admin',
                is_active=True,
            )
            session.add(admin)
            await session.commit()
