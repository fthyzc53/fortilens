import json
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select, delete
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import get_current_user
from ..core.database import get_db
from ..models.saved_query import SavedQuery
from ..models.user import User

router = APIRouter(prefix='/api/saved-queries', tags=['saved-queries'])


# Filter şemasını kısıtlı tut — XSS / data leak riskini azalt
ALLOWED_PARAM_KEYS = {
    'src_ip', 'dst_ip', 'hostname', 'user',
    'action', 'log_type', 'app', 'q', 'date', 'hours',
}
MAX_NAME_LEN = 128
MAX_PARAM_LEN = 4096


class SavedQueryIn(BaseModel):
    name: str = Field(min_length=1, max_length=MAX_NAME_LEN)
    params: dict[str, Any] = Field(default_factory=dict)


class SavedQueryPatch(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=MAX_NAME_LEN)
    params: Optional[dict[str, Any]] = None


class SavedQueryOut(BaseModel):
    id: int
    name: str
    params: dict[str, Any]
    created_at: str
    updated_at: str


def _sanitize_params(raw: dict[str, Any]) -> dict[str, Any]:
    """Sadece izin verilen anahtarları al, değerleri stringe çevir, uzunlukları sınırla."""
    out: dict[str, Any] = {}
    for k, v in raw.items():
        if k not in ALLOWED_PARAM_KEYS:
            continue
        if v is None or v == '':
            continue
        sv = str(v)[:256]  # tek alan max 256 karakter
        out[k] = sv
    return out


def _serialize(q: SavedQuery) -> SavedQueryOut:
    try:
        params = json.loads(q.params) if q.params else {}
    except json.JSONDecodeError:
        params = {}
    return SavedQueryOut(
        id=q.id,
        name=q.name,
        params=params,
        created_at=q.created_at.isoformat(),
        updated_at=q.updated_at.isoformat(),
    )


@router.get('', response_model=list[SavedQueryOut])
async def list_saved_queries(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(SavedQuery)
        .where(SavedQuery.user_id == user.id)
        .order_by(SavedQuery.updated_at.desc())
    )
    return [_serialize(q) for q in result.scalars().all()]


@router.post('', response_model=SavedQueryOut, status_code=201)
async def create_saved_query(
    payload: SavedQueryIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    clean_params = _sanitize_params(payload.params)
    params_json = json.dumps(clean_params, ensure_ascii=False)
    if len(params_json) > MAX_PARAM_LEN:
        raise HTTPException(status_code=400, detail='Sorgu parametreleri çok büyük')

    item = SavedQuery(
        user_id=user.id,
        name=payload.name.strip(),
        params=params_json,
    )
    db.add(item)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail='Bu isimde bir görünüm zaten kayıtlı')
    await db.refresh(item)
    return _serialize(item)


@router.patch('/{query_id}', response_model=SavedQueryOut)
async def update_saved_query(
    query_id: int,
    payload: SavedQueryPatch,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(SavedQuery).where(
            SavedQuery.id == query_id,
            SavedQuery.user_id == user.id,
        )
    )
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail='Görünüm bulunamadı')

    if payload.name is not None:
        item.name = payload.name.strip()
    if payload.params is not None:
        clean_params = _sanitize_params(payload.params)
        params_json = json.dumps(clean_params, ensure_ascii=False)
        if len(params_json) > MAX_PARAM_LEN:
            raise HTTPException(status_code=400, detail='Sorgu parametreleri çok büyük')
        item.params = params_json

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail='Bu isimde bir görünüm zaten kayıtlı')
    await db.refresh(item)
    return _serialize(item)


@router.delete('/{query_id}', status_code=204)
async def delete_saved_query(
    query_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        delete(SavedQuery).where(
            SavedQuery.id == query_id,
            SavedQuery.user_id == user.id,
        )
    )
    if result.rowcount == 0:
        raise HTTPException(status_code=404, detail='Görünüm bulunamadı')
    await db.commit()
    return None
