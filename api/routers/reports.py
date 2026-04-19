from typing import Optional
from fastapi import APIRouter, Depends, Query
from ..core.auth import get_current_user
from ..models.user import User
from ..services import clickhouse as ch

router = APIRouter(prefix='/api/reports', tags=['reports'])


@router.get('/top-users')
async def top_users(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=100),
    search: str = Query(''),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_top_users(device_id, hours, page, per_page, search, date)


@router.get('/compliance')
async def compliance_report(
    device_id: Optional[str] = Query(None),
    hours: int = Query(720, ge=24, le=720),
    _: User = Depends(get_current_user)
):
    return ch.get_compliance_data(device_id, hours)


@router.get('/vpn-users')
async def vpn_users(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    search: str = Query(''),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_vpn_users(device_id, hours, search, date)


@router.get('/user/{username}')
async def user_detail(
    username: str,
    device_id: Optional[str] = Query(None),
    hours: int = Query(168, ge=1, le=720),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_user_detail_full(device_id, username, hours, date)


@router.get('/user/{username}/interests')
async def user_interests(
    username: str,
    device_id: Optional[str] = Query(None),
    hours: int = Query(168, ge=1, le=720),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_user_interests(device_id, username, hours, date)


@router.get('/user/{username}/blocked-categories')
async def user_blocked_categories(
    username: str,
    device_id: Optional[str] = Query(None),
    hours: int = Query(168, ge=1, le=720),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_user_blocked_categories(device_id, username, hours, date)


@router.get('/top-domains')
async def top_domains(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    limit: int = Query(100, ge=10, le=500),
    search: str = Query(''),
    category: str = Query(''),
    blocked_only: bool = Query(False),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_top_domains(device_id, hours, limit, search, category, blocked_only, date)
