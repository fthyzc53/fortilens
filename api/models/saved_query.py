from datetime import datetime
from sqlalchemy import String, Integer, DateTime, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from ..core.database import Base


class SavedQuery(Base):
    """Logs Explorer için kullanıcı bazlı kayıtlı sorgular (saved views).

    `params` JSON-encoded filter state'tir (frontend Logs.tsx ile aynı şema):
      { src_ip?, dst_ip?, hostname?, user?, action?, log_type?, app?, q?, date?, hours? }
    """
    __tablename__ = 'saved_queries'
    __table_args__ = (
        UniqueConstraint('user_id', 'name', name='uq_savedquery_user_name'),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    params: Mapped[str] = mapped_column(Text, nullable=False)  # JSON string
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
