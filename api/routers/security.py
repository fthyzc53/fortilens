from typing import Optional
from fastapi import APIRouter, Depends, Query
from ..core.auth import get_current_user
from ..models.user import User
from ..services import clickhouse as ch

router = APIRouter(prefix='/api/security', tags=['security'])


@router.get('/threats')
async def threats(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    severity: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_threats(device_id, hours, severity, limit, offset, date)


@router.get('/severity')
async def severity_dist(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_severity_distribution(device_id, hours, date)
