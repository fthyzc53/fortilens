import random
import secrets
from typing import Optional

import redis.asyncio as aioredis
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import (
    verify_password, create_access_token, create_refresh_token,
    get_current_user, hash_password, require_admin
)
from ..core.config import settings
from ..core.database import get_db
from ..models.user import User
from jose import JWTError, jwt

router = APIRouter(prefix='/api/auth', tags=['auth'])

MAX_FAILS    = 5
LOCKOUT_SECS = 15 * 60   # 15 dakika
CAPTCHA_SECS = 5  * 60   # 5 dakika


def get_redis():
    return aioredis.Redis(
        host=settings.redis_host, port=settings.redis_port,
        password=settings.redis_password or None, decode_responses=True
    )


# ─── CAPTCHA ─────────────────────────────────────────────────────────────────

@router.get('/captcha')
async def get_captcha():
    """Matematik CAPTCHA üret — tek kullanımlık, 5 dk geçerli."""
    a = random.randint(2, 9)
    b = random.randint(1, a)           # b ≤ a → sonuç her zaman pozitif
    op = random.choice(['+', '-'])
    answer = a + b if op == '+' else a - b
    token = secrets.token_urlsafe(20)
    redis = get_redis()
    await redis.setex(f'fortilens:captcha:{token}', CAPTCHA_SECS, str(answer))
    await redis.aclose()
    return {'token': token, 'question': f'{a} {op} {b} = ?'}


# ─── LOGIN ────────────────────────────────────────────────────────────────────

class LoginRequest(BaseModel):
    username:       str
    password:       str
    captcha_token:  str
    captcha_answer: str


class TokenResponse(BaseModel):
    access_token:  str
    refresh_token: str
    token_type:    str = 'bearer'
    role:          str


@router.post('/login', response_model=TokenResponse)
async def login(body: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    client_ip  = request.client.host if request.client else 'unknown'
    redis      = get_redis()
    lock_key   = f'fortilens:lock:{body.username}:{client_ip}'
    fails_key  = f'fortilens:fails:{body.username}:{client_ip}'

    # ── 1. Kilitli mi? ───────────────────────────────────────────────────────
    if await redis.exists(lock_key):
        ttl = await redis.ttl(lock_key)
        await redis.aclose()
        mins = max(1, (ttl + 59) // 60)
        raise HTTPException(status_code=429,
            detail=f'Hesap kilitlendi. {mins} dakika sonra tekrar deneyin.')

    # ── 2. CAPTCHA doğrula ───────────────────────────────────────────────────
    captcha_key = f'fortilens:captcha:{body.captcha_token}'
    expected    = await redis.get(captcha_key)
    if not expected or expected != body.captcha_answer.strip():
        await redis.aclose()
        raise HTTPException(status_code=400, detail='Güvenlik kodu hatalı')
    await redis.delete(captcha_key)   # tek kullanım

    # ── 3. Kullanıcı / şifre doğrula ────────────────────────────────────────
    result = await db.execute(select(User).where(User.username == body.username))
    user   = result.scalar_one_or_none()

    if not user or not verify_password(body.password, user.hashed_password):
        fails = int(await redis.incr(fails_key))
        await redis.expire(fails_key, LOCKOUT_SECS)
        if fails >= MAX_FAILS:
            await redis.setex(lock_key, LOCKOUT_SECS, '1')
            await redis.delete(fails_key)
            await redis.aclose()
            raise HTTPException(status_code=429,
                detail=f'{MAX_FAILS} hatalı giriş — hesap 15 dakika kilitlendi.')
        await redis.aclose()
        remaining = MAX_FAILS - fails
        raise HTTPException(status_code=401,
            detail=f'Kullanıcı adı veya şifre hatalı ({remaining} deneme hakkı kaldı)')

    # ── 4. Başarılı — sayacı sıfırla ────────────────────────────────────────
    await redis.delete(fails_key)
    await redis.aclose()

    if not user.is_active:
        raise HTTPException(status_code=403, detail='Hesap devre dışı')

    return TokenResponse(
        access_token=create_access_token(user.id, user.role),
        refresh_token=create_refresh_token(user.id),
        role=user.role,
    )


# ─── REFRESH / ME / KULLANICI YÖNETİMİ ───────────────────────────────────────

class RefreshRequest(BaseModel):
    refresh_token: str


@router.post('/refresh', response_model=TokenResponse)
async def refresh(body: RefreshRequest, db: AsyncSession = Depends(get_db)):
    try:
        payload = jwt.decode(body.refresh_token, settings.secret_key, algorithms=[settings.algorithm])
        if payload.get('type') != 'refresh':
            raise ValueError
        user_id = int(payload['sub'])
    except (JWTError, ValueError, KeyError):
        raise HTTPException(status_code=401, detail='Geçersiz refresh token')

    result = await db.execute(select(User).where(User.id == user_id, User.is_active == True))
    user   = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail='Kullanıcı bulunamadı')

    return TokenResponse(
        access_token=create_access_token(user.id, user.role),
        refresh_token=create_refresh_token(user.id),
        role=user.role,
    )


@router.get('/me')
async def me(current_user: User = Depends(get_current_user)):
    return {'id': current_user.id, 'username': current_user.username, 'role': current_user.role}


class UserCreate(BaseModel):
    username: str
    password: str
    role: str = 'viewer'


@router.get('/users', dependencies=[Depends(require_admin)])
async def list_users(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).order_by(User.created_at))
    users  = result.scalars().all()
    return [
        {'id': u.id, 'username': u.username, 'role': u.role,
         'is_active': u.is_active, 'created_at': u.created_at.isoformat()}
        for u in users
    ]


@router.post('/users', dependencies=[Depends(require_admin)])
async def create_user(body: UserCreate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.username == body.username))
    if result.scalar_one_or_none():
        raise HTTPException(status_code=400, detail='Kullanıcı adı zaten mevcut')
    user = User(username=body.username, hashed_password=hash_password(body.password), role=body.role)
    db.add(user)
    await db.commit()
    return {'id': user.id, 'username': user.username, 'role': user.role}


class UserUpdate(BaseModel):
    is_active: Optional[bool] = None
    role:      Optional[str]  = None
    password:  Optional[str]  = None


@router.put('/users/{user_id}', dependencies=[Depends(require_admin)])
async def update_user(user_id: int, body: UserUpdate, db: AsyncSession = Depends(get_db)):
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail='Kullanıcı bulunamadı')
    if body.is_active is not None:
        user.is_active = body.is_active
    if body.role is not None:
        user.role = body.role
    if body.password:
        user.hashed_password = hash_password(body.password)
    await db.commit()
    return {'ok': True}


@router.delete('/users/{user_id}', dependencies=[Depends(require_admin)])
async def delete_user(user_id: int, db: AsyncSession = Depends(get_db),
                      current_user: User = Depends(get_current_user)):
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail='Kendinizi silemezsiniz')
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail='Kullanıcı bulunamadı')
    await db.delete(user)
    await db.commit()
    return {'ok': True}
