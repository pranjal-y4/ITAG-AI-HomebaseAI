"""
/api/v1/student/listings  — student accommodation listings
/api/v1/student/predict   — price prediction for a location + month
/api/v1/student/universities — list of universities with coordinates
"""
import time
from datetime import datetime
from fastapi import APIRouter, BackgroundTasks
from pydantic import BaseModel

from backend.scrapers.student_scraper import scrape_student_accommodation, UNIVERSITIES
from backend.services.reddit_intel import build_reddit_context
from backend.data.rtb_historical import get_annual_avg

router = APIRouter()

_student_cache: dict = {"listings": [], "scraped_at": 0, "source_mode": "unknown", "max_listings": 0}
_CACHE_TTL = 3600


def _enrich_student_listing(item: dict) -> dict:
    listing = dict(item)
    reddit = build_reddit_context(str(item.get("location", "")))
    listing["reddit_summary"] = reddit.summary
    listing["reddit_sentiment"] = reddit.sentiment
    listing["reddit_concerns"] = reddit.concerns
    listing["reddit_posts"] = reddit.posts
    listing["historical_annual_rent"] = get_annual_avg(
        str(item.get("location", "")),
        int(item.get("bedrooms", 1) or 1),
    )
    return listing


def _refresh_student_cache(max_listings: int) -> None:
    scraped = [_enrich_student_listing(row) for row in scrape_student_accommodation(max_listings=max_listings)]
    _student_cache["listings"] = scraped
    _student_cache["scraped_at"] = time.time()
    _student_cache["max_listings"] = max_listings
    first_mode = scraped[0].get("scrape_mode") if scraped else "unknown"
    _student_cache["source_mode"] = first_mode


def _get_cached(max_listings: int = 30) -> list[dict]:
    needs_refresh = (
        not _student_cache["listings"]
        or (time.time() - _student_cache["scraped_at"]) > _CACHE_TTL
        or _student_cache.get("max_listings", 0) < max_listings
    )
    if needs_refresh:
        _refresh_student_cache(max_listings=max_listings)
    return _student_cache["listings"]


@router.get("/student/listings")
def list_student_listings(city: str = "", university: str = "", limit: int = 30):
    safe_limit = min(60, max(1, limit))
    listings = _get_cached(max_listings=safe_limit)[:safe_limit]
    if city:
        listings = [l for l in listings if city.lower() in l["location"].lower()]
    if university:
        listings = [l for l in listings if any(university.lower() in u.lower() for u in l.get("nearby_universities", []))]
    return {
        "count": len(listings),
        "listings": listings,
        "scraped_at": _student_cache["scraped_at"],
        "source": "daft.ie/student-accommodation",
        "source_mode": _student_cache.get("source_mode", "unknown"),
    }


@router.get("/student/universities")
def list_universities():
    return {
        "universities": [
            {"name": name, **coords}
            for name, coords in UNIVERSITIES.items()
        ]
    }


class PredictRequest(BaseModel):
    area: str
    beds: int = 1
    month: int = 0     # 0 = current month
    year: int = 0      # 0 = current year
    is_student: bool = False


@router.post("/student/predict")
def predict_price(req: PredictRequest):
    from backend.data.rtb_historical import predict_price as _predict, get_annual_avg, EVENT_UPLIFT
    now = datetime.now()
    month = req.month or now.month
    year = req.year or now.year
    result = _predict(req.area, req.beds, month, year)

    # Also get student-specific context
    student_avg = None
    if req.is_student:
        cached = _get_cached(max_listings=30)
        area_listings = [l for l in cached if req.area.lower() in l["location"].lower()]
        if area_listings:
            student_avg = round(sum(l["price"] for l in area_listings) / len(area_listings))

    # Upcoming events
    upcoming_events = [
        e for e in EVENT_UPLIFT
        if e["month"] >= month and any(req.area.lower() in c.lower() or c.lower() in req.area.lower() for c in e["cities"])
    ][:3]

    return {
        **result,
        "area": req.area,
        "beds": req.beds,
        "target_month": month,
        "target_year": year,
        "student_market_avg": student_avg,
        "upcoming_events": upcoming_events,
    }


@router.post("/student/scrape")
def trigger_student_scrape(background_tasks: BackgroundTasks, limit: int = 30):
    safe_limit = min(60, max(1, limit))

    def _do():
        _refresh_student_cache(max_listings=safe_limit)

    background_tasks.add_task(_do)
    return {"message": "Student accommodation scrape started. Refresh in ~5 seconds."}
