from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import get_current_user, require_admin
from ..core.database import get_db
from ..models.alert_rule import AlertRule, AlertLog
from ..models.user import User

router = APIRouter(prefix='/api/alerts', tags=['alerts'])


class AlertRuleCreate(BaseModel):
    name: str
    device_id: Optional[str] = None
    metric: str  # threat_count | blocked_count | bandwidth_gb
    threshold: float
    window_minutes: int = 60
    email: str


@router.get('/rules')
async def list_rules(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user)
):
    result = await db.execute(select(AlertRule).order_by(AlertRule.created_at.desc()))
    rules = result.scalars().all()
    return [
        {'id': r.id, 'name': r.name, 'device_id': r.device_id, 'metric': r.metric,
         'threshold': r.threshold, 'window_minutes': r.window_minutes,
         'email': r.email, 'enabled': r.enabled,
         'last_triggered': r.last_triggered.isoformat() if r.last_triggered else None}
        for r in rules
    ]


@router.post('/rules', dependencies=[Depends(require_admin)])
async def create_rule(body: AlertRuleCreate, db: AsyncSession = Depends(get_db)):
    rule = AlertRule(**body.model_dump())
    db.add(rule)
    await db.commit()
    return {'id': rule.id}


@router.put('/rules/{rule_id}', dependencies=[Depends(require_admin)])
async def toggle_rule(rule_id: int, db: AsyncSession = Depends(get_db)):
    rule = await db.get(AlertRule, rule_id)
    if not rule:
        raise HTTPException(status_code=404, detail='Kural bulunamadı')
    rule.enabled = not rule.enabled
    await db.commit()
    return {'enabled': rule.enabled}


@router.delete('/rules/{rule_id}', dependencies=[Depends(require_admin)])
async def delete_rule(rule_id: int, db: AsyncSession = Depends(get_db)):
    rule = await db.get(AlertRule, rule_id)
    if not rule:
        raise HTTPException(status_code=404, detail='Kural bulunamadı')
    await db.delete(rule)
    await db.commit()
    return {'ok': True}


@router.get('/logs')
async def alert_history(
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user)
):
    result = await db.execute(
        select(AlertLog).order_by(AlertLog.triggered_at.desc()).limit(limit)
    )
    logs = result.scalars().all()
    return [
        {'id': l.id, 'rule_id': l.rule_id, 'device_id': l.device_id,
         'metric': l.metric, 'value': l.value, 'threshold': l.threshold,
         'triggered_at': l.triggered_at.isoformat()}
        for l in logs
    ]
