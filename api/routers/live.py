"""
Gerçek zamanlı SSE endpoint + anomali sorgu endpoint'leri.
"""
import asyncio
import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse

from ..core.auth import get_current_user, get_current_user_from_token
from ..models.user import User
from ..services import anomaly as anom_svc

logger = logging.getLogger(__name__)
router = APIRouter(prefix='/api/live', tags=['live'])


# ─── SSE stream ──────────────────────────────────────────────────────────────

async def _event_stream(request: Request, device_id: Optional[str]):
    """Her 5 sn'de bir anlık stats + yeni anomaliler gönderir."""
    last_sent_ts: str = ''
    while True:
        if await request.is_disconnected():
            break
        try:
            # Canlı istatistikler
            stats = anom_svc.get_live_stats(device_id)
            yield f"event: stats\ndata: {json.dumps(stats)}\n\n"

            # Yeni anomaliler (son 2 dakika, sadece yeni olanlar)
            recent = anom_svc.get_recent_anomalies(device_id, hours=1, limit=5)
            new_events = [a for a in recent if a['timestamp'] > last_sent_ts] if last_sent_ts else recent[:3]
            if new_events:
                last_sent_ts = new_events[0]['timestamp']
                for ev in new_events:
                    yield f"event: anomaly\ndata: {json.dumps(ev)}\n\n"

        except Exception as e:
            logger.debug("SSE stream hatası: %s", e)
            yield f"event: error\ndata: {{}}\n\n"

        await asyncio.sleep(5)


@router.get('/stream')
async def live_stream(
    request: Request,
    device_id: Optional[str] = Query(None),
    token: str = Query(..., description='JWT access token'),
):
    """SSE endpoint — tarayıcı EventSource ile bağlanır."""
    # Token doğrulama (EventSource header desteklemediği için query param)
    await get_current_user_from_token(token)

    return StreamingResponse(
        _event_stream(request, device_id),
        media_type='text/event-stream',
        headers={
            'Cache-Control':    'no-cache',
            'X-Accel-Buffering': 'no',   # nginx buffer'ı devre dışı
            'Connection':       'keep-alive',
        }
    )


# ─── REST endpoint'ler ───────────────────────────────────────────────────────

@router.get('/anomalies')
async def list_anomalies(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=168),
    limit: int = Query(100, ge=1, le=500),
    _: User = Depends(get_current_user),
):
    return anom_svc.get_recent_anomalies(device_id, hours, limit)


@router.get('/stats')
async def live_stats(
    device_id: Optional[str] = Query(None),
    _: User = Depends(get_current_user),
):
    return anom_svc.get_live_stats(device_id)
