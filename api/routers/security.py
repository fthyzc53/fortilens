from typing import Optional
from fastapi import APIRouter, Depends, Query
from ..core.auth import get_current_user
from ..models.user import User
from ..services import clickhouse as ch
from ..services.mitre import list_all_techniques

router = APIRouter(prefix='/api/security', tags=['security'])


@router.get('/threats')
async def threats(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    severity: Optional[str] = Query(None),
    mitre: Optional[str] = Query(None, description='MITRE technique ID — T1110 gibi'),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    result = ch.get_threats(device_id, hours, severity, limit, offset, date)

    # MITRE post-filter (pattern matching backend'de — DB sorgusunda değil)
    if mitre:
        mitre_up = mitre.upper().strip()
        filtered = [t for t in result['data'] if any(m['id'] == mitre_up for m in t.get('mitre', []))]
        result['data']  = filtered
        # NOT: total değişmez — sayfalama tutarsız olabilir, UI buna göre uyarı verir.
        result['mitre_filtered'] = True
        result['filtered_count'] = len(filtered)
    return result


@router.get('/severity')
async def severity_dist(
    device_id: Optional[str] = Query(None),
    hours: int = Query(24, ge=1, le=720),
    date: Optional[str] = Query(None),
    _: User = Depends(get_current_user)
):
    return ch.get_severity_distribution(device_id, hours, date)


@router.get('/mitre-techniques')
async def mitre_techniques(_: User = Depends(get_current_user)):
    """UI filter için desteklenen MITRE technique listesi."""
    return list_all_techniques()
