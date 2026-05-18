"""
Alert worker: APScheduler ile her N saniyede bir kural kontrolü.
"""
import logging
from datetime import datetime, timedelta

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import settings
from ..core.database import AsyncSessionLocal
from ..models.alert_rule import AlertRule, AlertLog
from .clickhouse import get_metric_value
from .email import send_alert_email
from .webhook import send_slack, send_teams, send_generic_webhook

logger = logging.getLogger(__name__)
scheduler = AsyncIOScheduler()


async def check_alert_rules():
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(AlertRule).where(AlertRule.enabled == True))
        rules: list[AlertRule] = result.scalars().all()

    for rule in rules:
        try:
            value = get_metric_value(rule.device_id, rule.metric, rule.window_minutes)
            if value >= rule.threshold:
                # Son tetiklemeden bu yana en az window_minutes geçmeli (spam önleme)
                if rule.last_triggered and \
                   datetime.utcnow() - rule.last_triggered < timedelta(minutes=rule.window_minutes):
                    continue

                device_label = rule.device_id or 'Tüm cihazlar'
                subject = f"[FortiLens] {rule.name} — {device_label}"
                body = (
                    f"Alarm: {rule.name}\n"
                    f"Cihaz: {device_label}\n"
                    f"Metrik: {rule.metric}\n"
                    f"Değer: {value:.2f} (Eşik: {rule.threshold})\n"
                    f"Pencere: son {rule.window_minutes} dakika\n"
                    f"Zaman: {datetime.utcnow().isoformat()}\n"
                )

                # Tüm aktif kanallar paralel — biri başarısız olsa diğerleri devam etsin
                if rule.email:
                    await send_alert_email(rule.email, subject, body)
                if getattr(rule, 'slack_webhook', None):
                    await send_slack(rule.slack_webhook, subject, body)
                if getattr(rule, 'teams_webhook', None):
                    await send_teams(rule.teams_webhook, subject, body)
                if getattr(rule, 'generic_webhook', None):
                    await send_generic_webhook(rule.generic_webhook, {
                        'rule_id':        rule.id,
                        'rule_name':      rule.name,
                        'device_id':      rule.device_id,
                        'metric':         rule.metric,
                        'value':          value,
                        'threshold':      rule.threshold,
                        'window_minutes': rule.window_minutes,
                        'triggered_at':   datetime.utcnow().isoformat(),
                    })

                async with AsyncSessionLocal() as db:
                    # last_triggered güncelle
                    db_rule = await db.get(AlertRule, rule.id)
                    if db_rule:
                        db_rule.last_triggered = datetime.utcnow()
                    # Log yaz
                    db.add(AlertLog(
                        rule_id=rule.id,
                        device_id=rule.device_id,
                        metric=rule.metric,
                        value=value,
                        threshold=rule.threshold,
                    ))
                    await db.commit()

                logger.info("Alarm tetiklendi: %s | değer=%.2f eşik=%.2f", rule.name, value, rule.threshold)
        except Exception as e:
            logger.error("Kural kontrol hatası [%s]: %s", rule.name, e)


def start_scheduler():
    scheduler.add_job(
        check_alert_rules,
        'interval',
        seconds=settings.alert_check_interval,
        id='alert_check',
        replace_existing=True,
    )
    scheduler.start()
    logger.info("Alert scheduler başlatıldı (%ds aralık)", settings.alert_check_interval)


def stop_scheduler():
    if scheduler.running:
        scheduler.shutdown()
