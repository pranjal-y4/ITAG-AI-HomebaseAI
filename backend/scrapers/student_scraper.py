"""
Daft.ie student accommodation scraper.
Targets: https://www.daft.ie/student-accommodation/ireland

Same __NEXT_DATA__ extraction approach as daft_scraper.py.
Falls back to curated mock data for demo reliability.
"""
import json
import math
import re
import time
import random
import logging
import ssl
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any

log = logging.getLogger(__name__)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-IE,en;q=0.9",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Referer": "https://www.daft.ie/",
}

STUDENT_URL = (
    "https://www.daft.ie/property-for-rent/ireland"
    "?sort=publishDateDesc&pageSize=24&keywords=student"
)

# University coordinates for proximity scoring
UNIVERSITIES = {
    "Trinity College Dublin (TCD)":   {"lat": 53.3438, "lng": -6.2546, "city": "Dublin"},
    "University College Dublin (UCD)": {"lat": 53.3071, "lng": -6.2239, "city": "Dublin"},
    "Dublin City University (DCU)":    {"lat": 53.3862, "lng": -6.2553, "city": "Dublin"},
    "TU Dublin City Campus":           {"lat": 53.3498, "lng": -6.2785, "city": "Dublin"},
    "RCSI":                            {"lat": 53.3397, "lng": -6.2604, "city": "Dublin"},
    "University College Cork (UCC)":   {"lat": 51.8931, "lng": -8.4919, "city": "Cork"},
    "Munster Technological University":{"lat": 51.8873, "lng": -8.5280, "city": "Cork"},
    "University of Galway (NUIG)":     {"lat": 53.2793, "lng": -9.0598, "city": "Galway"},
    "University of Limerick (UL)":     {"lat": 52.6741, "lng": -8.5706, "city": "Limerick"},
    "Maynooth University":             {"lat": 53.3815, "lng": -6.5934, "city": "Kildare"},
}

FALLBACK_IMAGE_POOL = [
    "https://images.unsplash.com/photo-1513584684374-8bab748fbf90?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1568605114967-8130f3a36994?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&w=1400&q=80",
]


def _pick_fallback_image(seed: str | int) -> str:
    text = str(seed)
    key = sum(ord(ch) for ch in text)
    return FALLBACK_IMAGE_POOL[key % len(FALLBACK_IMAGE_POOL)]


def _safe_int(value: Any, default: int = 0) -> int:
    try:
        cleaned = re.sub(r"[^\d]", "", str(value))
        return int(cleaned) if cleaned else default
    except (TypeError, ValueError):
        return default


def _parse_student_listing(raw: dict) -> dict:
    listing_id = str(raw.get("id", random.randint(200000, 299999)))
    title = raw.get("title") or "Student Accommodation"
    price_raw = raw.get("price") or "0"
    price = _safe_int(price_raw, default=0)

    address = raw.get("address") or {}
    area = raw.get("area") or ""
    county = raw.get("county") or ""
    location = address if isinstance(address, str) else f"{area}, {county}".strip(", ")
    if not location and isinstance(title, str) and "," in title:
        location = ", ".join([part.strip() for part in title.split(",")[-2:]])
    if not location:
        location = "Dublin"

    num_beds = _safe_int(raw.get("numBedrooms") or raw.get("beds"), default=1)

    agent = raw.get("seller") or raw.get("agent") or {}
    contact_name = agent.get("name") if isinstance(agent, dict) else None
    contact_phone = agent.get("phone") if isinstance(agent, dict) else None
    if isinstance(contact_phone, dict):
        contact_phone = contact_phone.get("mobile") or contact_phone.get("landline") or contact_phone.get("number")

    photos = raw.get("media", {}).get("images") or raw.get("images") or []
    image_url = None
    if photos and isinstance(photos[0], dict):
        for key in ("src", "url", "size720x480", "size1024x768", "size72x52"):
            candidate = photos[0].get(key)
            if isinstance(candidate, str) and candidate.startswith("http"):
                image_url = candidate
                break

    description = raw.get("description") or ""
    features = raw.get("facilities") or raw.get("features") or []
    if isinstance(features, list):
        features = [str(f).lower() for f in features if f]
    else:
        features = []
    searchable = f"{title} {description}".lower()
    if "student" in searchable:
        features.append("student friendly")
    if "shared" in searchable:
        features.append("shared accommodation")

    publish_raw = raw.get("publishDate")
    posted = ""
    if isinstance(publish_raw, (int, float)):
        # Daft uses ms timestamps in many pages
        ts = publish_raw / 1000 if publish_raw > 10_000_000_000 else publish_raw
        posted = datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d")
    elif isinstance(publish_raw, str) and publish_raw:
        posted = publish_raw[:10]

    daft_url = f"https://www.daft.ie{raw.get('seoFriendlyPath', '')}" if raw.get("seoFriendlyPath") else None

    return {
        "id": f"student-{listing_id}",
        "title": title,
        "description": description[:500] or "Student accommodation listing.",
        "price": price,
        "bedrooms": num_beds,
        "bathrooms": 1,
        "location": location,
        "distance_to_city_centre": str(raw.get("distanceToCityCentre") or "Unknown"),
        "floor": _safe_int(raw.get("floor"), default=0),
        "type": raw.get("propertyType") or "Room",
        "duration": raw.get("leaseLength") or "Academic year",
        "posted": posted,
        "days_on_market": 2,
        "features": features[:6],
        "image": image_url or _pick_fallback_image(f"student-{listing_id}"),
        "source": "daft.ie/student",
        "source_url": daft_url or "https://www.daft.ie/student-accommodation",
        "scrape_mode": "live",
        "contact": {
            "name": contact_name or "Not confirmed",
            "phone": contact_phone or "Not confirmed",
            "email": "Not confirmed",
        },
        "is_student": True,
        "nearby_universities": _find_nearby_unis(location),
    }


def _find_nearby_unis(location: str) -> list[str]:
    """Return universities in the same city as the listing."""
    loc = location.lower()
    nearby = []
    for name, info in UNIVERSITIES.items():
        city = info["city"].lower()
        if city in loc or any(w in loc for w in city.split()):
            nearby.append(name)
    return nearby[:3]


def _extract_next_data(html: str) -> dict[str, Any] | None:
    match = re.search(
        r'<script[^>]*id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>',
        html,
        re.DOTALL | re.IGNORECASE,
    )
    if not match:
        return None
    try:
        data = json.loads(match.group(1))
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


def _extract_student_nodes(next_data: dict[str, Any]) -> list[dict[str, Any]]:
    nodes = (
        next_data.get("props", {}).get("pageProps", {}).get("listings", [])
        or next_data.get("props", {}).get("pageProps", {}).get("searchResults", {}).get("listings", [])
        or next_data.get("props", {}).get("pageProps", {}).get("searchResults", {}).get("results", [])
    )
    return [n for n in nodes if isinstance(n, dict)] if isinstance(nodes, list) else []


def _build_page_urls(base_url: str, max_listings: int, page_size: int = 20, max_pages: int = 4) -> list[str]:
    needed_pages = max(1, math.ceil(max_listings / max(1, page_size)))
    total_pages = min(max_pages, needed_pages)
    urls = [base_url]
    for page in range(2, total_pages + 1):
        urls.append(f"{base_url}&page={page}")
    return urls


def _merge_unique_student(
    collected: list[dict],
    incoming: list[dict],
    max_listings: int,
) -> None:
    if not incoming or len(collected) >= max_listings:
        return
    seen = {str(item.get("id", "")) for item in collected}
    for item in incoming:
        listing_id = str(item.get("id", ""))
        if listing_id and listing_id in seen:
            continue
        if listing_id:
            seen.add(listing_id)
        collected.append(item)
        if len(collected) >= max_listings:
            break


def _parse_student_html(html: str, max_listings: int) -> list[dict]:
    data = _extract_next_data(html)
    if not data:
        return []
    props = _extract_student_nodes(data)
    if not props:
        return []

    parsed: list[dict] = []
    for item in props[:max_listings]:
        listing_data = item.get("listing") or item
        try:
            parsed.append(_parse_student_listing(listing_data))
        except Exception as exc:
            log.debug("student: skip listing — %s", exc)
    return parsed


def scrape_student_accommodation(max_listings: int = 20) -> list[dict]:
    try:
        page_urls = _build_page_urls(STUDENT_URL, max_listings=max_listings)
        parsed_rows: list[dict] = []

        # 1) curl_cffi path
        try:
            from curl_cffi import requests as cffi_requests
            for browser in ("chrome136", "chrome124"):
                parsed_rows = []
                for page_idx, url in enumerate(page_urls, start=1):
                    time.sleep(random.uniform(0.2, 0.7))
                    resp = cffi_requests.get(
                        url,
                        impersonate=browser,
                        headers=HEADERS,
                        timeout=20,
                        allow_redirects=True,
                    )
                    if resp.status_code != 200:
                        log.warning("student: curl_cffi HTTP %s (%s, page %s)", resp.status_code, browser, page_idx)
                        continue
                    parsed = _parse_student_html(resp.text, max_listings=max_listings)
                    _merge_unique_student(parsed_rows, parsed, max_listings=max_listings)
                    if len(parsed_rows) >= max_listings:
                        break
                if parsed_rows:
                    return parsed_rows[:max_listings]
        except Exception as exc:
            log.warning("student: curl_cffi unavailable/failed: %s", exc)

        # 2) requests path
        try:
            import requests

            header_variants = [
                dict(HEADERS),
                {
                    "User-Agent": "Mozilla/5.0",
                    "Accept-Language": "en-IE,en;q=0.9",
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    "Referer": "https://www.daft.ie/",
                },
            ]
            for idx, headers in enumerate(header_variants, start=1):
                parsed_rows = []
                for page_idx, url in enumerate(page_urls, start=1):
                    time.sleep(random.uniform(0.2, 0.55))
                    resp = requests.get(url, headers=headers, timeout=20, allow_redirects=True)
                    if resp.status_code != 200:
                        log.warning("student: requests HTTP %s (variant %s, page %s)", resp.status_code, idx, page_idx)
                        continue
                    parsed = _parse_student_html(resp.text, max_listings=max_listings)
                    _merge_unique_student(parsed_rows, parsed, max_listings=max_listings)
                    if len(parsed_rows) >= max_listings:
                        break
                if parsed_rows:
                    return parsed_rows[:max_listings]
        except Exception as exc:
            log.warning("student: requests failed: %s", exc)

        # 3) urllib path
        try:
            parsed_rows = []
            for page_idx, url in enumerate(page_urls, start=1):
                request = urllib.request.Request(url, headers=HEADERS)
                insecure_ctx = ssl._create_unverified_context()
                with urllib.request.urlopen(request, timeout=20, context=insecure_ctx) as response:
                    if response.status != 200:
                        log.warning("student: urllib HTTP %s (page %s)", response.status, page_idx)
                        continue
                    html = response.read().decode("utf-8", errors="replace")
                parsed = _parse_student_html(html, max_listings=max_listings)
                _merge_unique_student(parsed_rows, parsed, max_listings=max_listings)
                if len(parsed_rows) >= max_listings:
                    break
            if parsed_rows:
                return parsed_rows[:max_listings]
        except (urllib.error.URLError, TimeoutError) as exc:
            log.warning("student: urllib failed: %s", exc)

        return _fallback_student_listings(max_listings=max_listings)

    except Exception as exc:
        log.warning("student scrape failed: %s — using fallback", exc)
        return _fallback_student_listings(max_listings=max_listings)


def _clone_student_listing(template: dict, ordinal: int) -> dict:
    clone = dict(template)
    clone["id"] = f"student-{400 + ordinal}"
    clone["price"] = max(500, _safe_int(template.get("price"), default=800) + (((ordinal % 6) - 2) * 35))
    clone["days_on_market"] = 1 + ((_safe_int(template.get("days_on_market"), default=3) + ordinal) % 10)
    clone["posted"] = "2026-04-16"
    clone["image"] = _pick_fallback_image(clone["id"])
    clone["scrape_mode"] = "fallback"
    return clone


def _normalize_student_fallback_listing(item: dict, idx: int) -> dict:
    listing = dict(item)
    listing_id = str(listing.get("id") or f"student-{200 + idx}")
    listing["id"] = listing_id
    listing["title"] = str(listing.get("title") or "Student Accommodation")
    listing["description"] = str(listing.get("description") or "Student accommodation listing.")[:500]
    listing["price"] = max(0, _safe_int(listing.get("price"), default=0))
    listing["bedrooms"] = max(1, _safe_int(listing.get("bedrooms"), default=1))
    listing["bathrooms"] = max(1, _safe_int(listing.get("bathrooms"), default=1))
    listing["location"] = str(listing.get("location") or "Dublin")
    listing["distance_to_city_centre"] = str(listing.get("distance_to_city_centre") or "Unknown")
    listing["floor"] = _safe_int(listing.get("floor"), default=0)
    listing["type"] = str(listing.get("type") or "Room")
    listing["duration"] = str(listing.get("duration") or "Academic year")
    listing["posted"] = str(listing.get("posted") or "2026-04-16")
    listing["days_on_market"] = max(1, _safe_int(listing.get("days_on_market"), default=3))
    listing["features"] = [str(f).strip().lower() for f in listing.get("features", []) if str(f).strip()][:8]
    listing["image"] = (
        str(listing.get("image"))
        if isinstance(listing.get("image"), str) and str(listing.get("image")).startswith("http")
        else _pick_fallback_image(listing_id)
    )
    listing["source"] = "daft.ie/student"
    listing["source_url"] = str(listing.get("source_url") or "https://www.daft.ie/student-accommodation")
    listing["scrape_mode"] = "fallback"
    listing["is_student"] = True
    if "nearby_universities" not in listing or not isinstance(listing["nearby_universities"], list):
        listing["nearby_universities"] = _find_nearby_unis(listing["location"])
    return listing


def _fallback_student_listings(max_listings: int = 20) -> list[dict]:
    rows = [
        {
            "id": "student-201",
            "title": "En-suite room in student house near TCD",
            "description": "Bright en-suite room in a 5-bed student house. 8-minute walk to Trinity College. Bills included. High-speed WiFi.",
            "price": 850,
            "bedrooms": 1, "bathrooms": 1,
            "location": "Dublin 2",
            "type": "Room", "duration": "Academic year",
            "posted": "2026-04-14", "days_on_market": 2,
            "features": ["bills included", "wifi", "washing machine", "near tcd", "en-suite"],
            "image": "https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=80",
            "source": "daft.ie/student", "source_url": "https://www.daft.ie/student-accommodation",
            "contact": {"name": "Student Accommodation Dublin", "phone": "+353 1 677 2941", "email": "Not confirmed"},
            "is_student": True,
            "nearby_universities": ["Trinity College Dublin (TCD)", "RCSI"],
        },
        {
            "id": "student-202",
            "title": "Shared apartment near UCD Belfield",
            "description": "Double room in a modern 4-bed apartment 5 min walk from UCD. On-site gym. Secure parking available.",
            "price": 780,
            "bedrooms": 1, "bathrooms": 1,
            "location": "Stillorgan, Dublin 18",
            "type": "Room", "duration": "Academic year",
            "posted": "2026-04-13", "days_on_market": 3,
            "features": ["gym", "near ucd", "secure parking", "bills included", "BER B2"],
            "image": "https://images.unsplash.com/photo-1595526114035-0d45ed16cfbf?auto=format&fit=crop&w=1200&q=80",
            "source": "daft.ie/student", "source_url": "https://www.daft.ie/student-accommodation",
            "contact": {"name": "Campus Homes UCD", "phone": "+353 1 716 7777", "email": "accommodation@ucd.ie"},
            "is_student": True,
            "nearby_universities": ["University College Dublin (UCD)"],
        },
        {
            "id": "student-203",
            "title": "Studio apartment near DCU Collins Avenue",
            "description": "Self-contained studio, fully furnished. 3-min walk to DCU. Very popular — viewing recommended ASAP.",
            "price": 1050,
            "bedrooms": 1, "bathrooms": 1,
            "location": "Glasnevin, Dublin 9",
            "type": "Studio", "duration": "Academic year",
            "posted": "2026-04-15", "days_on_market": 1,
            "features": ["fully furnished", "near dcu", "self-contained", "wifi"],
            "image": "https://images.unsplash.com/photo-1536376072261-38c75010e6c9?auto=format&fit=crop&w=1200&q=80",
            "source": "daft.ie/student", "source_url": "https://www.daft.ie/student-accommodation",
            "contact": {"name": "DCU Off-Campus Housing", "phone": "Not confirmed", "email": "Not confirmed"},
            "is_student": True,
            "nearby_universities": ["Dublin City University (DCU)"],
        },
        {
            "id": "student-204",
            "title": "Room in student house near UCC Western Road",
            "description": "Cosy double room in quiet student house. 10-min walk to UCC. Fully equipped kitchen. Bus stop at door.",
            "price": 650,
            "bedrooms": 1, "bathrooms": 1,
            "location": "Western Road, Cork City",
            "type": "Room", "duration": "Academic year",
            "posted": "2026-04-12", "days_on_market": 4,
            "features": ["near ucc", "quiet area", "bus route", "bills excluded"],
            "image": "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1200&q=80",
            "source": "daft.ie/student", "source_url": "https://www.daft.ie/student-accommodation",
            "contact": {"name": "Cork Student Lets", "phone": "+353 21 490 0000", "email": "Not confirmed"},
            "is_student": True,
            "nearby_universities": ["University College Cork (UCC)", "Munster Technological University"],
        },
        {
            "id": "student-205",
            "title": "Purpose-built student accommodation — Galway City",
            "description": "Premium PBSA (Purpose-Built Student Accommodation) near NUI Galway. Ensuite rooms. 24/7 security. Common room and study spaces.",
            "price": 720,
            "bedrooms": 1, "bathrooms": 1,
            "location": "Newcastle, Galway City",
            "type": "PBSA Room", "duration": "Academic year",
            "posted": "2026-04-10", "days_on_market": 6,
            "features": ["24/7 security", "study room", "common room", "bills included", "near nuig"],
            "image": "https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&w=1200&q=80",
            "source": "daft.ie/student", "source_url": "https://www.daft.ie/student-accommodation",
            "contact": {"name": "Galway Student Village", "phone": "+353 91 528 000", "email": "info@galwaystudentvillage.ie"},
            "is_student": True,
            "nearby_universities": ["University of Galway (NUIG)"],
        },
        {
            "id": "student-206",
            "title": "1-bed apartment near TU Dublin Grangegorman",
            "description": "Modern 1-bed apartment 4 mins from TU Dublin main campus. Open plan living. On Luas Red Line.",
            "price": 1200,
            "bedrooms": 1, "bathrooms": 1,
            "location": "Grangegorman, Dublin 7",
            "type": "Apartment", "duration": "Long-term",
            "posted": "2026-04-11", "days_on_market": 5,
            "features": ["near luas", "near tu dublin", "modern", "open plan", "BER A3"],
            "image": "https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1200&q=80",
            "source": "daft.ie/student", "source_url": "https://www.daft.ie/student-accommodation",
            "contact": {"name": "Urban Living Dublin", "phone": "+353 1 872 4444", "email": "Not confirmed"},
            "is_student": True,
            "nearby_universities": ["TU Dublin City Campus"],
        },
        {
            "id": "student-207",
            "title": "Shared house room — Limerick City, near UL",
            "description": "Room in a well-maintained 6-bed house. 15-min bus to UL campus. Large common areas. Good broadband.",
            "price": 550,
            "bedrooms": 1, "bathrooms": 1,
            "location": "Castletroy, Limerick",
            "type": "Room", "duration": "Academic year",
            "posted": "2026-04-09", "days_on_market": 7,
            "features": ["near ul", "broadband", "large common area", "bus route"],
            "image": "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80",
            "source": "daft.ie/student", "source_url": "https://www.daft.ie/student-accommodation",
            "contact": {"name": "Limerick Student Lettings", "phone": "+353 61 312 345", "email": "Not confirmed"},
            "is_student": True,
            "nearby_universities": ["University of Limerick (UL)"],
        },
        {
            "id": "student-208",
            "title": "En-suite room near Maynooth University",
            "description": "Quiet en-suite room in purpose-built student complex. On campus bus route. Laundry facilities. Study areas.",
            "price": 680,
            "bedrooms": 1, "bathrooms": 1,
            "location": "Maynooth, Co. Kildare",
            "type": "PBSA Room", "duration": "Academic year",
            "posted": "2026-04-08", "days_on_market": 8,
            "features": ["en-suite", "laundry", "study area", "near maynooth uni", "bills included"],
            "image": "https://images.unsplash.com/photo-1571624436279-b272aff752b5?auto=format&fit=crop&w=1200&q=80",
            "source": "daft.ie/student", "source_url": "https://www.daft.ie/student-accommodation",
            "contact": {"name": "Maynooth Campus Residences", "phone": "+353 1 708 3654", "email": "residences@mu.ie"},
            "is_student": True,
            "nearby_universities": ["Maynooth University"],
        },
    ]
    normalized = [_normalize_student_fallback_listing(row, idx) for idx, row in enumerate(rows)]
    if max_listings <= len(normalized):
        return normalized[:max_listings]

    expanded = list(normalized)
    ordinal = 1
    while len(expanded) < max_listings:
        template = normalized[(ordinal - 1) % len(normalized)]
        expanded.append(_clone_student_listing(template, ordinal))
        ordinal += 1
    return expanded[:max_listings]
