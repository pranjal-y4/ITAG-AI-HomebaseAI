"""
Search and ranking engine.
Reads from the scraped Daft.ie cache (via listings_scraper) so that
search results and listing detail pages always use the same IDs.
Falls back to the hardcoded mock data if the cache is empty.
"""
import re
from typing import List

from backend.data.hotels import get_all_hotels
from backend.data.rtb_mock import get_rtb_baseline


def _normalize(text: str) -> str:
    return re.sub(r"[^a-z0-9 ]", "", text.lower())


def _parse_query(query_text: str) -> dict:
    query = query_text.lower()
    budget = None
    beds = None

    budget_match = re.search(r"under\s*[€$]?\s*(\d{3,5})", query)
    if budget_match:
        budget = int(budget_match.group(1))

    bed_match = re.search(r"(\d+)\s*-?\s*bed", query)
    if bed_match:
        beds = int(bed_match.group(1))

    return {
        "query": query_text,
        "budget": budget,
        "beds": beds,
        "pets": "pet" in query or "pets" in query,
        "quiet": "quiet" in query,
        "not_ground_floor": "not ground floor" in query or "not ground-floor" in query,
        "city_centre": "city centre" in query or "city center" in query,
        "near_tram": "luas" in query or "tram" in query,
        "tokens": _normalize(query_text).split(),
    }


def _price_verdict(listing: dict) -> dict:
    listing_type = str(listing.get("type", "")).lower()
    if listing.get("price_unit") == "night" or "hotel" in listing_type:
        stars = int(listing.get("stars", 0) or 0)
        review_score = float(listing.get("review_score", 0) or 0)
        if review_score >= 9.0 or stars >= 5:
            return {
                "verdict": "Top Rated",
                "explanation": f"Strong hotel quality signal ({stars}-star, guest rating {review_score:.1f}/10).",
            }
        if review_score >= 8.0:
            return {
                "verdict": "Great Stay",
                "explanation": f"Consistently positive hotel guest feedback ({review_score:.1f}/10).",
            }
        return {
            "verdict": "Solid Option",
            "explanation": "Hotel quality is acceptable, but compare amenities and location before booking.",
        }

    baseline = get_rtb_baseline(listing.get("location", ""))
    beds = listing.get("bedrooms", 1)
    avg = baseline.get("avg_rent_1_bed") if beds == 1 else baseline.get("avg_rent_2_bed")

    if not avg:
        return {"verdict": "Fair", "explanation": "No RTB benchmark available for this area yet."}

    diff = listing["price"] - avg
    shift = diff / avg
    if shift > 0.08:
        return {"verdict": "Overpriced", "explanation": f"~{shift*100:.0f}% above the RTB benchmark for similar units."}
    if shift < -0.08:
        return {"verdict": "Good Deal", "explanation": f"~{abs(shift)*100:.0f}% below the RTB benchmark for similar units."}
    return {"verdict": "Fair", "explanation": "Within ±8% of the RTB benchmark for comparable properties."}


def _demand_signal(days_on_market: int) -> str:
    if days_on_market <= 2:  return "Very High"
    if days_on_market <= 5:  return "High"
    if days_on_market <= 10: return "Medium"
    return "Low"


def _ai_match_explanation(listing: dict, parsed: dict, score: int, verdict: str, demand: str) -> str:
    reasons: list[str] = []

    if parsed.get("budget") is not None:
        if listing["price"] <= parsed["budget"]:
            reasons.append(f"fits your budget cap of €{parsed['budget']}")
        else:
            reasons.append(f"exceeds your budget cap of €{parsed['budget']}")

    if parsed.get("beds") is not None:
        if listing.get("bedrooms", 1) == parsed["beds"]:
            reasons.append(f"matches your {parsed['beds']}-bed preference")
        else:
            reasons.append(f"is {listing.get('bedrooms', 1)}-bed (not exact requested size)")

    features = listing.get("features", []) or []
    if parsed.get("pets"):
        reasons.append("pet-friendly" if "pet friendly" in features else "pet policy unclear")
    if parsed.get("quiet"):
        reasons.append("quiet-street signal" if "quiet street" in features else "no clear quiet-street signal")
    if parsed.get("near_tram"):
        reasons.append("near Luas/tram" if any(t in features for t in ["near luas", "near tram"]) else "no explicit Luas tag")

    price_context = f"price verdict: {verdict.lower()}"
    demand_context = f"demand signal: {demand.lower()}"

    summary = ", ".join(reasons[:3]) if reasons else "keyword and location relevance"
    return f"AI rank score {score}: {summary}; {price_context}; {demand_context}."


def _score_listing(listing: dict, parsed: dict, persona: str = "professional") -> dict:
    score = 0
    content = _normalize(
        f"{listing.get('title','')} {listing.get('description','')} "
        f"{' '.join(listing.get('features', []))} {listing.get('location','')}"
    )

    for token in parsed["tokens"]:
        if token and token in content:
            score += 8

    beds = listing.get("bedrooms", 1)
    if parsed["beds"] is not None:
        score += 20 if beds == parsed["beds"] else -10

    if parsed["budget"] is not None:
        score += 18 if listing["price"] <= parsed["budget"] else -20

    if parsed["pets"]:
        score += 15 if "pet friendly" in listing.get("features", []) else -7

    if parsed["quiet"] and "quiet street" in listing.get("features", []):
        score += 12

    if parsed["near_tram"] and any(t in listing.get("features", []) for t in ["near luas", "near tram"]):
        score += 12

    dist_raw = listing.get("distance_to_city_centre", "") or listing.get("distance_to_city_km", "")
    if parsed["city_centre"] and dist_raw:
        try:
            dist = float(str(dist_raw).split()[0])
            if dist <= 2.0:
                score += 10
        except (ValueError, IndexError):
            pass

    floor = listing.get("floor", 0) or 0
    if parsed["not_ground_floor"]:
        score += 10 if floor > 0 else -15

    persona_key = (persona or "professional").lower().strip()
    features = listing.get("features", []) or []
    location_text = str(listing.get("location", "")).lower()
    title_text = str(listing.get("title", "")).lower()

    if persona_key == "student":
        if listing.get("is_student"):
            score += 24
        if any(token in location_text for token in ["dublin 7", "glasnevin", "grangegorman", "maynooth"]):
            score += 8
        if any(tag in features for tag in ["student friendly", "bills included", "near luas"]):
            score += 10

    if persona_key == "tourist":
        listing_type = str(listing.get("type", "")).lower()
        if "hotel" in listing_type:
            score += 30
        if any(token in location_text for token in ["dublin 1", "dublin 2", "temple bar", "smithfield", "dock", "galway city", "cork city"]):
            score += 16
        if any(tag in features for tag in ["city centre", "near dart", "close to transport"]):
            score += 10
        stars = int(listing.get("stars", 0) or 0)
        review_score = float(listing.get("review_score", 0) or 0)
        score += stars * 4
        score += int(review_score * 2)

    dom = listing.get("days_on_market", 5)
    score += max(0, 20 - dom)
    score += 5 if listing["price"] <= 2000 else 0
    verdict_data = _price_verdict(listing)
    demand = _demand_signal(dom)
    explanation = _ai_match_explanation(
        listing=listing,
        parsed=parsed,
        score=score,
        verdict=verdict_data["verdict"],
        demand=demand,
    )

    return {
        "id": listing["id"],
        "title": listing["title"],
        "description": listing.get("description", ""),
        "location": listing.get("location", ""),
        "price": listing["price"],
        "bedrooms": listing.get("bedrooms", 1),
        "bathrooms": listing.get("bathrooms", 1),
        "distance_to_city_centre": str(dist_raw) if dist_raw else "Unknown",
        "features": listing.get("features", []),
        "type": listing.get("type"),
        "price_unit": listing.get("price_unit", "month"),
        "image": listing.get("image") or listing.get("image_url"),
        "stars": listing.get("stars"),
        "review_score": listing.get("review_score"),
        "score": score,
        "price_verdict": verdict_data,
        "demand_signal": demand,
        "acceptance_estimate": min(100, max(30, 55 + (20 - dom * 2))),
        "explanation": explanation,
        "days_on_market": dom,
        "source": listing.get("source", "homebase"),
        "source_url": listing.get("source_url"),
        "contact": listing.get("contact"),
        "reddit_summary": listing.get("reddit_summary"),
        "reddit_sentiment": listing.get("reddit_sentiment"),
        "reddit_concerns": listing.get("reddit_concerns", []),
        "reddit_posts": listing.get("reddit_posts", []),
    }


_mega_cache = []

_PERSONA_REASON = {
    "student": "Showing student accommodation first so you get campus-friendly options with student-focused amenities.",
    "tourist": "Showing hotels and top-rated stays first so short-term visitors see the best travel-ready options.",
    "professional": "Showing apartment-focused listings first so working renters get practical long-term housing choices.",
}


def get_persona_reason(persona: str) -> str:
    persona_key = (persona or "professional").lower().strip()
    return _PERSONA_REASON.get(persona_key, _PERSONA_REASON["professional"])


def _cache_needs_refresh(rows: list[dict]) -> bool:
    if not rows:
        return True
    sample = rows[: min(len(rows), 500)]
    counties = {
        str(item.get("county") or "").strip().lower()
        for item in sample
        if str(item.get("county") or "").strip()
    }
    if len(counties) <= 1:
        return True
    if counties == {"dublin"}:
        return True
    return False


def _get_main_listings() -> list[dict]:
    """Return primary rental listings (scraped cache preferred, then mock fallback). Creates a 100k subset."""
    global _mega_cache
    if _mega_cache and not _cache_needs_refresh(_mega_cache):
        return _mega_cache

    try:
        from backend.api.listings_scraper import _get_cached
        from backend.services.market_expander import build_market_page
        cached = _get_cached()
        if cached:
            # Dynamically synthesize up to 100,000 listings simulating massive multi-site scraping
            expanded = build_market_page(
                base_listings=cached,
                target_count=100000,
                page=1,
                page_size=100000,
                include_inferred=True
            )
            _mega_cache = expanded.get("records", cached)
            return _mega_cache
    except Exception:
        pass
    from backend.data.listings import get_all_listings
    return get_all_listings()


def _get_student_listings() -> list[dict]:
    """Return student listings from the student cache when available."""
    try:
        from backend.api.student_listings import _get_cached
        cached = _get_cached()
        if cached:
            return cached
    except Exception:
        pass
    return []


def _get_hotel_listings() -> list[dict]:
    return get_all_hotels()


def _is_apartment_listing(listing: dict) -> bool:
    listing_type = str(listing.get("type", "")).lower()
    title = str(listing.get("title", "")).lower()
    return any(token in listing_type for token in ["apartment", "studio", "flat", "duplex", "penthouse"]) or any(
        token in title for token in ["apartment", "studio", "flat", "duplex", "penthouse"]
    )


def _get_all_listings(include_student: bool = False, include_hotels: bool = False) -> list[dict]:
    listings = _get_main_listings()
    if not include_student and not include_hotels:
        return listings

    merged: list[dict] = []
    seen_ids: set[str] = set()
    extra: list[dict] = []
    if include_student:
        extra.extend(_get_student_listings())
    if include_hotels:
        extra.extend(_get_hotel_listings())

    for item in listings + extra:
        listing_id = str(item.get("id", ""))
        if listing_id and listing_id in seen_ids:
            continue
        if listing_id:
            seen_ids.add(listing_id)
        merged.append(item)
    return merged


def search_listings(query_text: str, n_results: int = 10, persona: str = "professional") -> List[dict]:
    parsed = _parse_query(query_text)
    persona_key = (persona or "professional").lower().strip()

    if persona_key == "student":
        all_listings = _get_student_listings()
        if not all_listings:
            all_listings = [
                item for item in _get_all_listings(include_student=True)
                if item.get("is_student")
                or "student" in str(item.get("type", "")).lower()
                or any("student" in str(tag).lower() for tag in item.get("features", []))
            ]
    elif persona_key == "tourist":
        all_listings = _get_hotel_listings()
        if not all_listings:
            all_listings = [
                item for item in _get_all_listings(include_hotels=True)
                if "hotel" in str(item.get("type", "")).lower()
            ]
    else:
        all_listings = _get_all_listings(include_student=False)
        all_listings = [item for item in all_listings if _is_apartment_listing(item)] or all_listings

    ranked = sorted(
        (_score_listing(l, parsed, persona=persona_key) for l in all_listings),
        key=lambda r: r["score"],
        reverse=True,
    )
    return ranked[:n_results]


def get_listing_by_id(listing_id: str) -> dict | None:
    """Look up a listing by ID across main + student + tourist hotel datasets."""
    for l in _get_all_listings(include_student=True, include_hotels=True):
        if l["id"] == listing_id:
            listing = dict(l)
            listing["price_verdict"] = _price_verdict(l)
            listing["demand_signal"] = _demand_signal(l.get("days_on_market", 5))
            listing["acceptance_estimate"] = min(100, max(30, 55 + (20 - l.get("days_on_market", 5) * 2)))
            return listing
    return None
