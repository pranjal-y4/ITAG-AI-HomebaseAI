from contextlib import asynccontextmanager

from dotenv import load_dotenv
load_dotenv()  # loads backend/.env (or .env in cwd) before any other import reads env vars

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# Internal modules
from backend.jobs.worker import start_background_jobs
from backend.api.stream import router as stream_router
from backend.api.photo_analyzer import router as photo_router
from backend.api.lease_review import router as lease_router
from backend.api.rehearsal_chat import router as rehearsal_router
from backend.api.search import router as search_router
from backend.api.application import router as application_router
from backend.api.viewing_preparation import router as viewing_router
from backend.api.listings_scraper import router as listings_router
from backend.api.market_research import router as research_router
from backend.api.student_listings import router as student_router
from backend.data.rtb_mock import get_rtb_baseline

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Start background jobs
    start_background_jobs()
    yield
    # Shutdown: Clean up jobs here if needed

app = FastAPI(
    title="HomeBase AI Backend",
    description="AI powered leasing pipeline APIs",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Connect WebSockets/SSE & AI Routers
app.include_router(stream_router, prefix="/api/v1")
app.include_router(photo_router, prefix="/api/v1/ai")
app.include_router(lease_router, prefix="/api/v1/ai")
app.include_router(rehearsal_router, prefix="/api/v1/ai")
app.include_router(search_router, prefix="/api/v1")
app.include_router(application_router, prefix="/api/v1")
app.include_router(viewing_router, prefix="/api/v1")
app.include_router(listings_router, prefix="/api/v1")
app.include_router(research_router, prefix="/api/v1/ai")
app.include_router(student_router, prefix="/api/v1")

class HealthCheckResponse(BaseModel):
    status: str
    message: str
    neon: str
    supabase: str


@app.get("/health", response_model=HealthCheckResponse)
def health_check():
    from backend.db.neon_client import run_query as neon_query
    from backend.db.supabase_client import get_supabase

    # Check Neon
    try:
        rows = neon_query("SELECT 1 AS ping")
        neon_status = "ok" if rows is not None else "not_configured"
    except Exception as exc:
        neon_status = f"error: {exc}"

    # Check Supabase
    try:
        sb = get_supabase()
        if sb is None:
            supabase_status = "not_configured"
        else:
            sb.table("listings").select("id").limit(1).execute()
            supabase_status = "ok"
    except Exception as exc:
        supabase_status = f"error: {exc}"

    overall = "ok" if neon_status == "ok" and supabase_status == "ok" else "degraded"
    return {
        "status": overall,
        "message": "HomeBase AI is running!",
        "neon": neon_status,
        "supabase": supabase_status,
    }

@app.get("/api/v1/rtb_baseline")
def rtb_baseline(location: str):
    """
    Get RTB baseline data for grounding
    """
    data = get_rtb_baseline(location)
    return {"location": location, "data": data}
