from datetime import datetime
from typing import Optional
from sqlalchemy import String, Integer, Float, Boolean, DateTime
from sqlalchemy.orm import Mapped, mapped_column
from ..core.database import Base


class AlertRule(Base):
    __tablename__ = 'alert_rules'

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    device_id: Mapped[Optional[str]] = mapped_column(String(128))  # None = tüm cihazlar
    metric: Mapped[str] = mapped_column(String(64), nullable=False)
    # Metrik örnekleri: threat_count, blocked_count, bandwidth_gb
    threshold: Mapped[float] = mapped_column(Float, nullable=False)
    window_minutes: Mapped[int] = mapped_column(Integer, default=60)
    email: Mapped[Optional[str]] = mapped_column(String(256))  # v1.7.5: opsiyonel — çoklu kanal
    slack_webhook:   Mapped[Optional[str]] = mapped_column(String(512))  # https://hooks.slack.com/...
    teams_webhook:   Mapped[Optional[str]] = mapped_column(String(512))  # MS Teams Incoming Webhook
    generic_webhook: Mapped[Optional[str]] = mapped_column(String(512))  # POST {payload} JSON
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    last_triggered: Mapped[Optional[datetime]] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class AlertLog(Base):
    __tablename__ = 'alert_logs'

    id: Mapped[int] = mapped_column(primary_key=True)
    rule_id: Mapped[int] = mapped_column(Integer, nullable=False)
    device_id: Mapped[Optional[str]] = mapped_column(String(128))
    metric: Mapped[str] = mapped_column(String(64))
    value: Mapped[float] = mapped_column(Float)
    threshold: Mapped[float] = mapped_column(Float)
    triggered_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
