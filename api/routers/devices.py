from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
import redis.asyncio as aioredis

from ..core.auth import get_current_user, require_admin
from ..core.config import settings
from ..core.database import get_db
from ..models.device import Device
from ..models.user import User
from ..services import clickhouse as ch

router = APIRouter(prefix='/api/devices', tags=['devices'])

HEARTBEAT_PREFIX = 'fortilens:heartbeat:'


def get_redis():
    return aioredis.Redis(
        host=settings.redis_host, port=settings.redis_port,
        password=settings.redis_password or None, decode_responses=True
    )


class DeviceCreate(BaseModel):
    device_id: str
    display_name: str
    ip_address: Optional[str] = None
    location: Optional[str] = None


class DeviceUpdate(BaseModel):
    display_name: Optional[str] = None
    enabled: Optional[bool] = None
    location: Optional[str] = None


@router.post('', dependencies=[Depends(require_admin)])
async def create_device(body: DeviceCreate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Device).where(Device.device_id == body.device_id))
    if result.scalar_one_or_none():
        raise HTTPException(status_code=400, detail='Bu Cihaz ID zaten kayıtlı')
    device = Device(
        device_id=body.device_id,
        display_name=body.display_name,
        ip_address=body.ip_address,
        location=body.location,
    )
    db.add(device)
    await db.commit()
    return {'id': device.id, 'device_id': device.device_id, 'display_name': device.display_name}


@router.get('')
async def list_devices(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user)
):
    result = await db.execute(select(Device).order_by(Device.location, Device.device_id))
    devices = result.scalars().all()

    redis = get_redis()

    # ClickHouse: son 10 dk log sayısı (HA primary tespiti)
    try:
        log_counts = ch.get_recent_log_counts(minutes=10)
    except Exception:
        log_counts = {}

    # Heartbeat + ham liste
    raw = []
    for d in devices:
        hb = await redis.hgetall(f"{HEARTBEAT_PREFIX}{d.device_id}")
        raw.append({
            'id': d.id,
            'device_id': d.device_id,
            'display_name': d.display_name or d.device_id,
            'ip_address': d.ip_address,
            'location': d.location,
            'enabled': d.enabled,
            'last_seen': d.last_seen.isoformat() if d.last_seen else None,
            'has_heartbeat': bool(hb),
            'log_count': log_counts.get(d.device_id, 0),
        })
    await redis.aclose()

    # HA tespiti: aynı lokasyondaki cihazlarda log sayısına göre primary/secondary belirle
    from collections import defaultdict
    by_location: dict[str, list] = defaultdict(list)
    for item in raw:
        if item['location']:
            by_location[item['location']].append(item)

    ha_roles: dict[str, str] = {}
    for loc, group in by_location.items():
        if len(group) < 2:
            continue
        max_count = max(d['log_count'] for d in group)
        for d in group:
            # Eşik: max'ın %10'undan azı secondary (en az 5 log farkı)
            if max_count > 0 and d['log_count'] >= max_count * 0.1:
                ha_roles[d['device_id']] = 'primary'
            elif max_count > 0:
                ha_roles[d['device_id']] = 'secondary'
            else:
                # Hiç log yoksa heartbeat'e bak
                ha_roles[d['device_id']] = 'primary' if d['has_heartbeat'] else 'secondary'

    # Sonuç listesi
    out = []
    for d in raw:
        ha_role = ha_roles.get(d['device_id'])  # None = standalone
        if ha_role == 'primary':
            online = True
        elif ha_role == 'secondary':
            online = False
        else:
            online = d['has_heartbeat']

        out.append({
            'id': d['id'],
            'device_id': d['device_id'],
            'display_name': d['display_name'],
            'ip_address': d['ip_address'],
            'location': d['location'],
            'enabled': d['enabled'],
            'last_seen': d['last_seen'],
            'online': online,
            'ha_role': ha_role,
            'log_count_10m': d['log_count'],
        })
    return out


@router.put('/{device_id}', dependencies=[Depends(require_admin)])
async def update_device(
    device_id: int,
    body: DeviceUpdate,
    db: AsyncSession = Depends(get_db)
):
    device = await db.get(Device, device_id)
    if not device:
        raise HTTPException(status_code=404, detail='Cihaz bulunamadı')
    if body.display_name is not None:
        device.display_name = body.display_name
    if body.enabled is not None:
        device.enabled = body.enabled
    if body.location is not None:
        device.location = body.location
    await db.commit()
    return {'ok': True}


@router.delete('/{device_id}', dependencies=[Depends(require_admin)])
async def delete_device(device_id: int, db: AsyncSession = Depends(get_db)):
    device = await db.get(Device, device_id)
    if not device:
        raise HTTPException(status_code=404, detail='Cihaz bulunamadı')
    await db.delete(device)
    await db.commit()
    return {'ok': True}


@router.post('/sync', dependencies=[Depends(require_admin)])
async def sync_devices_from_heartbeats(db: AsyncSession = Depends(get_db)):
    """Redis heartbeat'lerinden yeni cihazları SQLite'a kaydet."""
    redis = get_redis()
    keys = await redis.keys(f"{HEARTBEAT_PREFIX}*")
    added = []
    updated = []
    for key in keys:
        hb = await redis.hgetall(key)
        if not hb:
            continue
        dev_id = key.removeprefix(HEARTBEAT_PREFIX)
        dev_name = hb.get('device_name', dev_id)
        ip = hb.get('ip', '')
        result = await db.execute(select(Device).where(Device.device_id == dev_id))
        device = result.scalar_one_or_none()
        if not device:
            device = Device(device_id=dev_id, display_name=dev_name, ip_address=ip)
            db.add(device)
            added.append(dev_id)
        else:
            updated.append(dev_id)
        device.last_seen = datetime.utcnow()
        device.ip_address = ip
    await db.commit()
    await redis.aclose()
    return {'added': added, 'updated': updated}


async def register_device_if_new(db: AsyncSession, device_id: str, device_name: str, ip: str):
    """Collector tarafından çağrılır (heartbeat webhook)."""
    result = await db.execute(select(Device).where(Device.device_id == device_id))
    device = result.scalar_one_or_none()
    if not device:
        device = Device(device_id=device_id, display_name=device_name, ip_address=ip)
        db.add(device)
    device.last_seen = datetime.utcnow()
    device.ip_address = ip
    await db.commit()
