from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase

from .config import settings

engine = create_async_engine(settings.database_url, echo=False)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        yield session


async def init_db():
    """Tabloları oluştur ve admin kullanıcıyı ekle."""
    from ..models.user import User
    from ..models.device import Device
    from ..models.alert_rule import AlertRule
    from passlib.context import CryptContext

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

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
