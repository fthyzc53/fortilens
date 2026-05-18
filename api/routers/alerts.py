from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import get_current_user, require_admin
from ..core.database import get_db
from ..models.alert_rule import AlertRule, AlertLog
from ..models.user import User

router = APIRouter(prefix='/api/alerts', tags=['alerts'])


# ─────────────────────────────────────────────────────────────────
# Hazır alarm şablonları — SOC iş akışına göre yaygın senaryolar
# ─────────────────────────────────────────────────────────────────
ALERT_TEMPLATES = [
    {
        'id': 'high_threats',
        'icon': 'shield-alert',
        'category': 'Tehdit',
        'name': 'Yoğun Tehdit Tespiti',
        'description': '15 dakikada 50+ UTM tehdidi tespit edilirse uyar — saldırı erken sinyali.',
        'metric': 'threat_count',
        'threshold': 50,
        'window_minutes': 15,
    },
    {
        'id': 'sustained_threats',
        'icon': 'alert-triangle',
        'category': 'Tehdit',
        'name': 'Sürekli Tehdit',
        'description': '1 saatte 200+ tehdit — kalıcı saldırı/tarama göstergesi.',
        'metric': 'threat_count',
        'threshold': 200,
        'window_minutes': 60,
    },
    {
        'id': 'mass_block',
        'icon': 'ban',
        'category': 'Engelleme',
        'name': 'Anormal Engelleme Yığılması',
        'description': '1 saatte 1000+ engellenen bağlantı — toplu deneme.',
        'metric': 'blocked_count',
        'threshold': 1000,
        'window_minutes': 60,
    },
    {
        'id': 'spike_block',
        'icon': 'zap',
        'category': 'Engelleme',
        'name': 'Engelleme Patlaması (DDoS)',
        'description': '5 dakikada 500+ engellenen bağlantı — olası DDoS atağı.',
        'metric': 'blocked_count',
        'threshold': 500,
        'window_minutes': 5,
    },
    {
        'id': 'high_bandwidth',
        'icon': 'activity',
        'category': 'Trafik',
        'name': 'Yüksek Bant Genişliği',
        'description': '1 saatte 100GB+ trafik — anormal kullanım veya veri sızıntısı şüphesi.',
        'metric': 'bandwidth_gb',
        'threshold': 100,
        'window_minutes': 60,
    },
    {
        'id': 'massive_bandwidth',
        'icon': 'database',
        'category': 'Trafik',
        'name': 'Veri Sızıntısı Şüphesi',
        'description': '15 dakikada 50GB+ — kısa sürede büyük çıkış (exfiltration pattern).',
        'metric': 'bandwidth_gb',
        'threshold': 50,
        'window_minutes': 15,
    },
]


# ─────────────────────────────────────────────────────────────────
# Şemalar
# ─────────────────────────────────────────────────────────────────
class AlertRuleCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    device_id: Optional[str] = None
    metric: str  # threat_count | blocked_count | bandwidth_gb
    threshold: float
    window_minutes: int = 60
    email: Optional[str] = None
    slack_webhook:   Optional[str] = None
    teams_webhook:   Optional[str] = None
    generic_webhook: Optional[str] = None

    @model_validator(mode='after')
    def _at_least_one_channel(self):
        if not any([self.email, self.slack_webhook, self.teams_webhook, self.generic_webhook]):
            raise ValueError('En az bir bildirim kanalı tanımlanmalı (e-posta, Slack, Teams veya Webhook)')
        return self


class AlertRuleUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=128)
    device_id: Optional[str] = None
    metric: Optional[str] = None
    threshold: Optional[float] = None
    window_minutes: Optional[int] = None
    email: Optional[str] = None
    slack_webhook:   Optional[str] = None
    teams_webhook:   Optional[str] = None
    generic_webhook: Optional[str] = None
    enabled: Optional[bool] = None


def _serialize(r: AlertRule) -> dict:
    return {
        'id': r.id,
        'name': r.name,
        'device_id': r.device_id,
        'metric': r.metric,
        'threshold': r.threshold,
        'window_minutes': r.window_minutes,
        'email': r.email,
        'slack_webhook':   r.slack_webhook,
        'teams_webhook':   r.teams_webhook,
        'generic_webhook': r.generic_webhook,
        'enabled': r.enabled,
        'last_triggered': r.last_triggered.isoformat() if r.last_triggered else None,
    }


# ─────────────────────────────────────────────────────────────────
# Endpoints
# ─────────────────────────────────────────────────────────────────
@router.get('/templates')
async def list_templates(_: User = Depends(get_current_user)):
    """Hazır alarm şablonları — UI gallery'sinde kullanılır."""
    return ALERT_TEMPLATES


@router.get('/rules')
async def list_rules(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    result = await db.execute(select(AlertRule).order_by(AlertRule.created_at.desc()))
    return [_serialize(r) for r in result.scalars().all()]


@router.post('/rules', dependencies=[Depends(require_admin)])
async def create_rule(body: AlertRuleCreate, db: AsyncSession = Depends(get_db)):
    data = body.model_dump()
    # SQLite eski şemada email NOT NULL; yeni kanal-only kurallar için '' yazıyoruz.
    # `services/alerting.py` zaten `if rule.email:` ile filtreliyor → boş string mail göndermez.
    if data.get('email') is None:
        data['email'] = ''
    rule = AlertRule(**data)
    db.add(rule)
    await db.commit()
    await db.refresh(rule)
    return _serialize(rule)


@router.patch('/rules/{rule_id}', dependencies=[Depends(require_admin)])
async def update_rule(rule_id: int, body: AlertRuleUpdate, db: AsyncSession = Depends(get_db)):
    rule = await db.get(AlertRule, rule_id)
    if not rule:
        raise HTTPException(status_code=404, detail='Kural bulunamadı')
    data = body.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(rule, k, v)
    await db.commit()
    await db.refresh(rule)
    return _serialize(rule)


@router.put('/rules/{rule_id}', dependencies=[Depends(require_admin)])
async def toggle_rule(rule_id: int, db: AsyncSession = Depends(get_db)):
    """Geriye dönük uyumluluk: PUT = enabled toggle."""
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
    _: User = Depends(get_current_user),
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
