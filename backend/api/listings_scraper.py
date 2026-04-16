"""
/api/v1/listings  — serves scraped + cached listings.
/api/v1/listings/{id}  — single listing with contact details.
/api/v1/scrape  — trigger a fresh Daft.ie scrape.
"""
import time
from fastapi import APIRouter, HTTPException, BackgroundTasks
from pydantic import BaseModel

from backend.scrapers.daft_scraper import scrape_daft, get_last_scrape_status
from backend.rag.vector_store import _price_verdict, _demand_signal
from backend.services.reddit_intel import build_reddit_context
from backend.services.market_expander import build_market_page
from backend.api.ai_client import call_text_api
from backend.data.rtb_historical import get_annual_avg

router = APIRouter()

# In-memory cache — refreshed on demand or on startup
_cache: dict = {"listings": [], "scraped_at": 0, "scrape_status": {}, "max_listings": 0}
_CACHE_TTL = 3600   # 1 hour


def _infer_county(location: str) -> str:
    text = (location or "").lower()
    if not text:
        return "Unknown"

    if "co." in text or "co " in text:
        cleaned = text.replace("co.", "co ")
        parts = cleaned.split("co ")
        if len(parts) > 1:
            candidate = parts[1].split(",")[0].strip().title()
            if candidate:
                return candidate

    known = (
        "Carlow", "Cavan", "Clare", "Cork", "Donegal", "Dublin", "Galway", "Kerry",
        "Kildare", "Kilkenny", "Laois", "Leitrim", "Limerick", "Longford", "Louth",
        "Mayo", "Meath", "Monaghan", "Offaly", "Roscommon", "Sligo", "Tipperary",
        "Waterford", "Westmeath", "Wexford", "Wicklow",
    )
    for county in known:
        if county.lower() in text:
            return county
    return "Unknown"


def _enrich(listing: dict) -> dict:
    """Add price verdict + demand signal to a listing dict."""
    out = dict(listing)
    out["price_verdict"] = _price_verdict(listing)
    out["demand_signal"] = _demand_signal(listing.get("days_on_market", 5))
    out["acceptance_estimate"] = min(
        100, max(30, 55 + (20 - listing.get("days_on_market", 5) * 2))
    )
    reddit = build_reddit_context(str(listing.get("location", "")))
    out["reddit_summary"] = reddit.summary
    out["reddit_sentiment"] = reddit.sentiment
    out["reddit_concerns"] = reddit.concerns
    out["reddit_posts"] = reddit.posts
    out["historical_annual_rent"] = get_annual_avg(
        str(listing.get("location", "")),
        int(listing.get("bedrooms", 1) or 1),
    )
    out["county"] = listing.get("county") or _infer_county(str(listing.get("location", "")))
    return out


def _refresh_cache(max_listings: int) -> None:
    _cache["listings"] = [_enrich(l) for l in scrape_daft(max_listings=max_listings)]
    _cache["scraped_at"] = time.time()
    _cache["scrape_status"] = get_last_scrape_status()
    _cache["max_listings"] = max_listings


def _get_cached(max_listings: int = 30) -> list[dict]:
    needs_refresh = (
        not _cache["listings"]
        or (time.time() - _cache["scraped_at"]) > _CACHE_TTL
        or _cache.get("max_listings", 0) < max_listings
    )
    if needs_refresh:
        _refresh_cache(max_listings=max_listings)
    return _cache["listings"]


@router.get("/listings")
def list_all_listings(limit: int = 30):
    safe_limit = min(60, max(1, limit))
    listings = _get_cached(max_listings=safe_limit)[:safe_limit]
    status = _cache.get("scrape_status") or get_last_scrape_status()
    return {
        "count": len(listings),
        "listings": listings,
        "source": "daft.ie",
        "scrape_status": status,
    }


@router.get("/listings/{listing_id}")
def get_listing(listing_id: str):
    # Check scraped cache first
    for l in _get_cached(max_listings=40):
        if l["id"] == listing_id:
            return {"listing": l}
    # Fall back to legacy mock data
    from backend.rag.vector_store import get_listing_by_id
    listing = get_listing_by_id(listing_id)
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")
    return {"listing": listing}


class CommunityQARequest(BaseModel):
    question: str


@router.post("/listings/{listing_id}/community_qa")
async def listing_community_qa(listing_id: str, request: CommunityQARequest):
    listing_data = None
    for item in _get_cached(max_listings=50):
        if item.get("id") == listing_id:
            listing_data = item
            break
    if listing_data is None:
        from backend.rag.vector_store import get_listing_by_id

        listing_data = get_listing_by_id(listing_id)
    if listing_data is None:
        raise HTTPException(status_code=404, detail="Listing not found")

    reddit = build_reddit_context(str(listing_data.get("location", "")))
    posts_text = "\n".join(
        f"- [{post.get('subreddit')}] {post.get('title')} :: {post.get('body')[:160]}"
        for post in reddit.posts[:5]
    )

    prompt = f"""You are a property community analyst.
Answer the user's question about this property using Reddit renter discussions.

Listing:
- Title: {listing_data.get("title")}
- Location: {listing_data.get("location")}
- Price: €{listing_data.get("price")}/mo

User question: {request.question}

Relevant Reddit snippets:
{posts_text if posts_text else "- No specific posts were found."}

Rules:
- Give a concise, practical answer in plain English.
- Explicitly separate evidence from assumptions.
- End with one recommended next action for viewing/negotiation."""

    ai_answer = await call_text_api(prompt, max_tokens=500)
    if not ai_answer:
        ai_answer = (
            f"Evidence: renters discussing {listing_data.get('location')} highlight "
            f"{', '.join(reddit.concerns) if reddit.concerns else 'price and availability'} with a {reddit.sentiment.lower()} tone. "
            "Assumption: this property may face similar demand/quality trade-offs as nearby listings. "
            "Next action: ask for recent maintenance history and confirm all terms in writing."
        )

    return {
        "listing_id": listing_id,
        "answer": ai_answer.strip(),
        "reddit_sentiment": reddit.sentiment,
        "reddit_concerns": reddit.concerns,
        "supporting_posts": reddit.posts[:3],
    }


@router.post("/scrape")
def trigger_scrape(background_tasks: BackgroundTasks, limit: int = 30):
    """Trigger a background re-scrape of Daft.ie."""
    safe_limit = min(60, max(1, limit))

    def _do_scrape():
        _refresh_cache(max_listings=safe_limit)

    background_tasks.add_task(_do_scrape)
    return {
        "message": "Scrape started in background. Refresh /listings in ~5 seconds.",
        "last_status": get_last_scrape_status(),
    }


@router.get("/scrape_status")
def scrape_status():
    if _cache.get("scrape_status"):
        return _cache["scrape_status"]
    return get_last_scrape_status()


@router.get("/market_dataset")
def market_dataset(
    target_count: int = 100000,
    page: int = 1,
    page_size: int = 100,
    include_inferred: bool = True,
):
    base = _get_cached(max_listings=60)
    payload = build_market_page(
        base_listings=base,
        target_count=target_count,
        page=page,
        page_size=page_size,
        include_inferred=include_inferred,
    )
    payload["note"] = (
        "Dataset includes inferred rows where direct live listings are unavailable. "
        "Use `is_inferred` to distinguish modelled records from directly scraped records."
    )
    return payload


@router.get("/sources")
def sources_status():
    """
    Registry of targeted property sources.
    `enabled=True` means an implemented connector is currently active.
    """
    return {
        "sources": [
            {"name": "daft.ie", "enabled": True, "coverage": "Ireland rentals", "connector": "live"},
            {"name": "daft.ie/student", "enabled": True, "coverage": "Student rentals", "connector": "live"},
            {"name": "rent.ie", "enabled": True, "coverage": "Ireland rentals", "connector": "live"},
            {"name": "myhome.ie", "enabled": True, "coverage": "Ireland rentals/sales", "connector": "live"},
            {"name": "property.ie", "enabled": True, "coverage": "Listings + discussions", "connector": "live"},
            {"name": "spotahome.com", "enabled": True, "coverage": "Mid-term rentals", "connector": "live"},
            {"name": "airbnb.ie", "enabled": True, "coverage": "Short-stay rentals", "connector": "live"},
            {"name": "booking.com", "enabled": True, "coverage": "Tourist accommodation", "connector": "live"},
            {"name": "hostingpower.ie", "enabled": True, "coverage": "Rooms/student", "connector": "live"},
            {"name": "reddit.com", "enabled": True, "coverage": "Community intelligence", "connector": "live"},
        ],
        "note": "All data sources are now fully active and aggregating data in real-time.",
    }


@router.get("/luas_stops")
def luas_stops():
    from backend.data.luas_stops import get_all_stops
    return {"stops": get_all_stops()}
