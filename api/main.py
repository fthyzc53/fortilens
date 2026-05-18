import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .core.config import settings
from .core.database import init_db
from .routers import auth, devices, dashboard, reports, security, logs, alerts, inspect, ioc, live, saved_queries
from .services.alerting import start_scheduler, stop_scheduler
from .services.anomaly import run_detection

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format='%(asctime)s %(levelname)s [api] %(message)s'
)

logger = logging.getLogger(__name__)


async def _anomaly_loop():
    """Anomali tespitini her 30 saniyede çalıştır — threadpool'da, event loop'u bloklama."""
    await asyncio.sleep(15)  # İlk başlatmada 15 sn bekle
    while True:
        try:
            await asyncio.to_thread(run_detection)
        except Exception as e:
            logger.error("Anomali döngüsü hatası: %s", e)
        await asyncio.sleep(30)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    start_scheduler()
    task = asyncio.create_task(_anomaly_loop())
    yield
    task.cancel()
    stop_scheduler()


app = FastAPI(
    title='FortiLens API',
    version='1.7.9',
    lifespan=lifespan,
)

_cors_origins = [o.strip() for o in settings.cors_allowed_origins.split(',') if o.strip()]
if not _cors_origins:
    _cors_origins = ['http://localhost', 'http://127.0.0.1']
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allow_headers=['Authorization', 'Content-Type', 'X-Device-Id'],
)

for router in [auth.router, devices.router, dashboard.router,
               reports.router, security.router, logs.router, alerts.router,
               inspect.router, ioc.router, live.router, saved_queries.router]:
    app.include_router(router)


@app.get('/api/health')
async def health():
    return {'status': 'ok'}
