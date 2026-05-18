"""Webhook bildirim katmanı — Slack, MS Teams, ve generic JSON POST.

VM'de internet ve `httpx` yok; stdlib `urllib` + `asyncio.to_thread` ile asenkron.
Bildirim hatalarını yutarız (logla), tek kanal başarısız diğerleri tetiklenmeye devam etsin.
"""
import asyncio
import json
import logging
import ssl
import urllib.error
import urllib.request
from typing import Any

logger = logging.getLogger(__name__)

_TIMEOUT = 10.0  # saniye


def _post_sync(url: str, payload: dict[str, Any], channel: str) -> bool:
    data = json.dumps(payload).encode('utf-8')
    req = urllib.request.Request(
        url,
        data=data,
        headers={'Content-Type': 'application/json', 'User-Agent': 'FortiLens/1.7.5'},
        method='POST',
    )
    # HTTPS doğrulamasını standart yap (kurum içi self-signed varsa env ile gevşetilebilir)
    ctx = ssl.create_default_context()
    try:
        with urllib.request.urlopen(req, timeout=_TIMEOUT, context=ctx) as resp:
            status = resp.status
            body = resp.read(200).decode('utf-8', errors='replace')
            if 200 <= status < 300:
                logger.info("Webhook gönderildi (%s): %s → %d", channel, url[:60], status)
                return True
            logger.warning("Webhook %s başarısız: HTTP %d body=%s", channel, status, body)
            return False
    except urllib.error.HTTPError as e:
        logger.warning("Webhook %s HTTP hatası %s: %s", channel, e.code, e.reason)
        return False
    except Exception as e:
        logger.error("Webhook %s hatası (%s): %s", channel, url[:60], e)
        return False


async def _post(url: str, payload: dict[str, Any], channel: str) -> bool:
    """Senkron urllib çağrısını thread pool'a alıp event loop'u bloklamadan çalıştır."""
    return await asyncio.to_thread(_post_sync, url, payload, channel)


async def send_slack(webhook_url: str, title: str, body: str, color: str = '#DC2626') -> bool:
    if not webhook_url:
        return False
    payload = {
        'attachments': [{
            'color': color,
            'title': title,
            'text': body,
            'mrkdwn_in': ['text'],
        }]
    }
    return await _post(webhook_url, payload, 'slack')


async def send_teams(webhook_url: str, title: str, body: str, color: str = 'DC2626') -> bool:
    if not webhook_url:
        return False
    color_clean = color.lstrip('#')
    payload = {
        '@type': 'MessageCard',
        '@context': 'https://schema.org/extensions',
        'themeColor': color_clean,
        'summary': title,
        'title': title,
        'text': body.replace('\n', '  \n'),  # Teams markdown line break
    }
    return await _post(webhook_url, payload, 'teams')


async def send_generic_webhook(webhook_url: str, payload: dict[str, Any]) -> bool:
    if not webhook_url:
        return False
    return await _post(webhook_url, payload, 'webhook')
