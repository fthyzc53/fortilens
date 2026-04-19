import logging
import aiosmtplib
from email.message import EmailMessage
from ..core.config import settings

logger = logging.getLogger(__name__)


async def send_alert_email(to: str, subject: str, body: str):
    if not settings.smtp_host:
        logger.warning("SMTP yapılandırılmamış, e-posta atlandı: %s", subject)
        return

    msg = EmailMessage()
    msg['From'] = settings.smtp_from
    msg['To'] = to
    msg['Subject'] = subject
    msg.set_content(body)

    try:
        await aiosmtplib.send(
            msg,
            hostname=settings.smtp_host,
            port=settings.smtp_port,
            username=settings.smtp_user or None,
            password=settings.smtp_password or None,
            start_tls=True,
        )
        logger.info("E-posta gönderildi: %s → %s", subject, to)
    except Exception as e:
        logger.error("E-posta hatası: %s", e)
