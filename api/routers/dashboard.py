from typing import Optional
from fastapi import APIRouter, Depends, Query
from ..core.auth import get_current_user
from ..models.user import User
from ..services import clickhouse as ch

router = APIRouter(prefix='/api/dashboard', tags=['dashboard'])


@router.get('/stats')
async def stats(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_dashboard_stats(device_id, hours, date)


@router.get('/trend')
async def trend(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_traffic_trend(device_id, hours, date)


@router.get('/top-apps')
async def top_apps(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    limit: int = Query(10, ge=1, le=50),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_top_apps(device_id, hours, limit, date)


@router.get('/top-sources')
async def top_sources(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    limit: int = Query(10, ge=1, le=50),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_top_sources(device_id, hours, limit, date)


@router.get('/top-countries')
async def top_countries(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    limit: int = Query(10, ge=1, le=50),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_top_countries(device_id, hours, limit, date)


@router.get('/categories')
async def categories(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    limit: int = Query(10, ge=1, le=50),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_top_categories(device_id, hours, limit, date)


@router.get('/device-traffic')
async def device_traffic(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_device_traffic(device_id, hours, date)


@router.get('/action-trend')
async def action_trend(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_action_trend(device_id, hours, date)


@router.get('/recent-threats')
async def recent_threats(
    device_id: Optional[str] = Query(None),
    limit: int = Query(8, ge=1, le=20),
    _: User = Depends(get_current_user)
):
    return ch.get_recent_threats(device_id, limit)


@router.get('/interface-traffic')
async def interface_traffic(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_interface_traffic(device_id, hours, date)


@router.get('/geo-stats')
async def geo_stats(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    limit: int = Query(30, ge=5, le=100),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_geo_stats(device_id, hours, limit, date)


@router.get('/policy-stats')
async def policy_stats(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=168),
    limit: int = Query(50, ge=1, le=200),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_policy_stats(device_id, hours, limit, date)


@router.get('/policy-insights')
async def policy_insights(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=168, description='Kısa pencere (varsayılan 24h)'),
    compare_hours: int = Query(168, ge=24, le=720, description='Uzun pencere (varsayılan 7g)'),
    _: User = Depends(get_current_user)
):
    """Shadow rule / dormant / too-broad / no-blocks policy tespiti."""
    return ch.get_policy_insights(device_id, hours, compare_hours)
