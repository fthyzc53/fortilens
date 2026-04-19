from typing import Optional
from fastapi import APIRouter, Depends, Query
from ..core.auth import get_current_user
from ..models.user import User
from ..services import clickhouse as ch

router = APIRouter(prefix='/api/logs', tags=['logs'])


@router.get('/options')
async def log_options(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=168),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_log_options(device_id, hours, date)


@router.get('/')
async def search_logs(
    device_id: Optional[str] = Query(None),
    src_ip: Optional[str] = Query(None),
    dst_ip: Optional[str] = Query(None),
    hostname: Optional[str] = Query(None),
    user: Optional[str] = Query(None),
    action: Optional[str] = Query(None),
    log_type: Optional[str] = Query(None),
    log_subtype: Optional[str] = Query(None),
    app: Optional[str] = Query(None),
    q: Optional[str] = Query(None, description='Serbest metin: IP, hostname, kullanıcı, uygulama'),
    hours: int = Query(24, ge=1, le=168),
    date: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    _: User = Depends(get_current_user)
):
    filters = {
        'hours': hours,
        'date': date,
        'device_id': device_id,
        'src_ip': src_ip,
        'dst_ip': dst_ip,
        'hostname': hostname,
        'user': user,
        'action': action,
        'log_type': log_type,
        'log_subtype': log_subtype,
        'app': app,
        'q': q,
    }
    return ch.search_logs(filters, limit, offset)
