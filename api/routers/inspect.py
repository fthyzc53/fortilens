from typing import Optional
from fastapi import APIRouter, Depends, Query
from ..core.auth import get_current_user
from ..models.user import User
from ..services import clickhouse as ch

router = APIRouter(prefix='/api/inspect', tags=['inspect'])


@router.get('/app-hits')
async def app_hits(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    limit: int = Query(50, ge=1, le=200),
    action: Optional[str] = Query(None, description='blocked | allowed | None'),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_app_hits(device_id, hours, limit, action, date)


@router.get('/web-hits')
async def web_hits(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    limit: int = Query(50, ge=1, le=200),
    action: Optional[str] = Query(None),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_web_hits(device_id, hours, limit, action, date)


@router.get('/web-hits/{category:path}')
async def web_category_detail(
    category: str,
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    limit: int = Query(100, ge=1, le=500),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_web_category_detail(device_id, category, hours, limit)


@router.get('/host/{ip}')
async def host_detail(
    ip: str,
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    _: User = Depends(get_current_user)
):
    return ch.get_host_detail(device_id, ip, hours)


@router.get('/host/{ip}/risk-score')
async def host_risk_score(
    ip: str,
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    _: User = Depends(get_current_user)
):
    return ch.get_host_risk_score(device_id, ip, hours)


@router.get('/host/{ip}/timeline')
async def host_timeline(
    ip: str,
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    _: User = Depends(get_current_user)
):
    return ch.get_host_timeline(device_id, ip, hours)


@router.get('/host/{ip}/peers')
async def host_peers(
    ip: str,
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    limit: int = Query(10, ge=1, le=50),
    _: User = Depends(get_current_user)
):
    return ch.get_host_top_peers(device_id, ip, hours, limit)
