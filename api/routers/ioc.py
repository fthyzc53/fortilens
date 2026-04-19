from typing import Optional
from fastapi import APIRouter, Depends, Query
from ..core.auth import get_current_user
from ..models.user import User
from ..services import ioc as ioc_svc

router = APIRouter(prefix='/api/ioc', tags=['ioc'])


@router.get('/analyze')
async def analyze_ip(
    ip: str = Query(..., description='Analiz edilecek IP adresi'),
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=168),
    _: User = Depends(get_current_user)
):
    return ioc_svc.analyze_ip(device_id, ip, hours)


@router.get('/scan')
async def scan(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=168),
    limit: int = Query(50, ge=5, le=100),
    _: User = Depends(get_current_user)
):
    return ioc_svc.scan_top_ips(device_id, hours, limit)
