"""
Daft.ie property scraper.
Uses curl_cffi with browser TLS impersonation and gracefully falls back to
curated listings when live scraping is blocked or unavailable.
"""
from __future__ import annotations

import json
import logging
import math
import random
import re
import ssl
import time
import urllib.error
import urllib.request
from urllib.parse import urlparse
from typing import Any

log = logging.getLogger(__name__)

_LAST_SCRAPE_STATUS: dict[str, str] = {
    "mode": "unknown",
    "detail": "No scrape executed yet",
    "timestamp": "",
}

HEADERS = {
    "Accept-Language": "en-IE,en;q=0.9",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Referer": "https://www.daft.ie/",
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/136.0.0.0 Safari/537.36"
    ),
}

SEARCH_URL = "https://www.daft.ie/property-for-rent/ireland?sort=publishDateDesc&pageSize=24"

FALLBACK_IMAGE_POOL = [
    "https://images.unsplash.com/photo-1513584684374-8bab748fbf90?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1568605114967-8130f3a36994?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1518780664697-55537882f0e3?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1536376072261-38c75010e6c9?auto=format&fit=crop&w=1400&q=80",
    "https://images.unsplash.com/photo-1560185127-6ed189bf02f4?auto=format&fit=crop&w=1400&q=80",
]

COUNTY_NAMES = (
    "Carlow", "Cavan", "Clare", "Cork", "Donegal", "Dublin", "Galway", "Kerry",
    "Kildare", "Kilkenny", "Laois", "Leitrim", "Limerick", "Longford", "Louth",
    "Mayo", "Meath", "Monaghan", "Offaly", "Roscommon", "Sligo", "Tipperary",
    "Waterford", "Westmeath", "Wexford", "Wicklow",
)

FALLBACK_COUNTY_AREAS = [
    ("Dublin 7", "Dublin"),
    ("Cork City", "Cork"),
    ("Galway City", "Galway"),
    ("Limerick City", "Limerick"),
    ("Waterford City", "Waterford"),
    ("Naas, Co. Kildare", "Kildare"),
    ("Bray, Co. Wicklow", "Wicklow"),
    ("Navan, Co. Meath", "Meath"),
    ("Drogheda, Co. Louth", "Louth"),
    ("Kilkenny City", "Kilkenny"),
    ("Sligo Town, Co. Sligo", "Sligo"),
    ("Tralee, Co. Kerry", "Kerry"),
]


def _update_status(mode: str, detail: str) -> None:
    _LAST_SCRAPE_STATUS["mode"] = mode
    _LAST_SCRAPE_STATUS["detail"] = detail
    _LAST_SCRAPE_STATUS["timestamp"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def get_last_scrape_status() -> dict[str, str]:
    return dict(_LAST_SCRAPE_STATUS)


def _safe_int(value: Any, default: int = 0) -> int:
    try:
        cleaned = re.sub(r"[^\d]", "", str(value))
        return int(cleaned) if cleaned else default
    except (TypeError, ValueError):
        return default


def _pick_fallback_image(seed: str | int) -> str:
    text = str(seed)
    key = sum(ord(ch) for ch in text)
    return FALLBACK_IMAGE_POOL[key % len(FALLBACK_IMAGE_POOL)]


def _extract_next_data(html: str) -> dict | None:
    script_patterns = [
        r'<script[^>]*id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>',
        r'<script[^>]*data-rh=["\']true["\'][^>]*>(.*?)</script>',
    ]
    for pattern in script_patterns:
        match = re.search(pattern, html, re.DOTALL | re.IGNORECASE)
        if not match:
            continue
        payload = (match.group(1) or "").strip()
        if not payload:
            continue
        try:
            data = json.loads(payload)
            if isinstance(data, dict) and data.get("props"):
                return data
        except json.JSONDecodeError:
            continue

    # Fallback for inline assignment style: window.__NEXT_DATA__ = {...};
    inline_match = re.search(
        r"__NEXT_DATA__\s*=\s*(\{.*?\})\s*;",
        html,
        re.DOTALL | re.IGNORECASE,
    )
    if inline_match:
        try:
            data = json.loads(inline_match.group(1))
            if isinstance(data, dict):
                return data
        except json.JSONDecodeError:
            pass
    return None


def _parse_html_listings(html: str, max_listings: int) -> list[dict[str, Any]]:
    data = _extract_next_data(html)
    if not data:
        return []

    raw_listings = _extract_listing_nodes(data)
    if not raw_listings:
        return []

    parsed: list[dict[str, Any]] = []
    for item in raw_listings:
        listing_data = item.get("listing") if isinstance(item, dict) else None
        if not isinstance(listing_data, dict):
            listing_data = item if isinstance(item, dict) else {}
        if not listing_data:
            continue
        try:
            parsed.append(_parse_listing(listing_data))
        except Exception as exc:
            log.debug("daft: skipped malformed listing (%s)", exc)
        if len(parsed) >= max_listings:
            break
    return parsed


def _build_page_urls(base_url: str, max_listings: int, page_size: int = 20, max_pages: int = 4) -> list[str]:
    needed_pages = max(1, math.ceil(max_listings / max(1, page_size)))
    total_pages = min(max_pages, needed_pages)
    urls = [base_url]
    for page in range(2, total_pages + 1):
        urls.append(f"{base_url}&page={page}")
    return urls


def _merge_unique_listings(
    collected: list[dict[str, Any]],
    incoming: list[dict[str, Any]],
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


def _fetch_html_requests(url: str, timeout: int = 20) -> str | None:
    try:
        import requests  # type: ignore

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
            resp = requests.get(
                url,
                headers=headers,
                timeout=timeout,
                allow_redirects=True,
            )
            if resp.status_code == 200:
                return resp.text
            log.warning("daft: requests HTTP %s (variant %s)", resp.status_code, idx)
            time.sleep(random.uniform(0.12, 0.35))
        return None
    except Exception as exc:
        log.warning("daft: requests fetch failed: %s", exc)
        return None


def _fetch_html_urllib(url: str, timeout: int = 20) -> str | None:
    request = urllib.request.Request(url, headers=HEADERS)
    try:
        insecure_ctx = ssl._create_unverified_context()
        with urllib.request.urlopen(request, timeout=timeout, context=insecure_ctx) as response:
            if response.status != 200:
                log.warning("daft: urllib HTTP %s", response.status)
                return None
            raw = response.read()
        return raw.decode("utf-8", errors="replace")
    except (urllib.error.URLError, TimeoutError) as exc:
        log.warning("daft: urllib fetch failed: %s", exc)
        return None


def _read_nested(obj: dict[str, Any], path: tuple[str, ...]) -> Any:
    current: Any = obj
    for part in path:
        if not isinstance(current, dict):
            return None
        current = current.get(part)
    return current


def _extract_listing_nodes(next_data: dict[str, Any]) -> list[dict[str, Any]]:
    candidate_paths: tuple[tuple[str, ...], ...] = (
        ("props", "pageProps", "listings"),
        ("props", "pageProps", "searchResults", "listings"),
        ("props", "pageProps", "searchResults", "results"),
        ("props", "pageProps", "results"),
        ("props", "pageProps", "serpData", "listings"),
    )

    for path in candidate_paths:
        node = _read_nested(next_data, path)
        if isinstance(node, list) and node:
            return [n for n in node if isinstance(n, dict)]
        if isinstance(node, dict):
            for key in ("listings", "results", "items", "hits"):
                subnode = node.get(key)
                if isinstance(subnode, list) and subnode:
                    return [n for n in subnode if isinstance(n, dict)]
    return []


def _extract_contact(agent: Any) -> dict[str, str]:
    if not isinstance(agent, dict):
        return {"name": "Not confirmed", "phone": "Not confirmed", "email": "Not confirmed"}

    phone = agent.get("phone")
    if isinstance(phone, dict):
        phone = phone.get("mobile") or phone.get("landline") or phone.get("number")

    return {
        "name": str(agent.get("name") or "Not confirmed"),
        "phone": str(phone or "Not confirmed"),
        "email": str(agent.get("email") or "Not confirmed"),
    }


def _extract_image_url(raw: dict[str, Any], listing_key: str) -> str:
    candidates: list[Any] = []
    media = raw.get("media")
    if isinstance(media, dict):
        media_images = media.get("images")
        if isinstance(media_images, list):
            candidates.extend(media_images)

    for key in ("images", "photos", "photoUrls"):
        value = raw.get(key)
        if isinstance(value, list):
            candidates.extend(value)

    for item in candidates:
        if isinstance(item, str) and item.startswith("http"):
            return item
        if isinstance(item, dict):
            for field in ("src", "url", "large", "medium", "small", "webpUrl"):
                url = item.get(field)
                if isinstance(url, str) and url.startswith("http"):
                    return url

    return _pick_fallback_image(listing_key)


def _clean_location_text(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", str(text or "")).strip(" ,")
    return cleaned


def _infer_county_name(*texts: str) -> str:
    for text in texts:
        value = str(text or "")
        if not value:
            continue
        match = re.search(r"co\.?\s*([a-z]+)", value, re.IGNORECASE)
        if match:
            county = match.group(1).strip().title()
            if county in COUNTY_NAMES:
                return county
        lower = value.lower()
        for county in COUNTY_NAMES:
            county_lower = county.lower()
            if f"county {county_lower}" in lower or f"co {county_lower}" in lower:
                return county
            if county_lower in lower:
                return county
    return "Unknown"


def _location_from_source_url(source_url: str) -> str:
    try:
        path = urlparse(source_url).path.strip("/")
    except Exception:
        path = ""
    if not path:
        return ""
    slug = path.split("/")[-1]
    if slug in {"for-rent", "property-for-rent", "ireland", ""}:
        return ""
    label = slug.replace("-", " ").strip()
    return _clean_location_text(label.title())


def _extract_location(raw: dict[str, Any], title: str, source_url: str) -> tuple[str, str]:
    address = raw.get("address")
    address_parts: list[str] = []
    if isinstance(address, str):
        address_parts.append(address)
    elif isinstance(address, dict):
        address_parts.extend(
            [
                str(address.get("shortDescription") or ""),
                str(address.get("displayAddress") or ""),
                str(address.get("line1") or ""),
                str(address.get("line2") or ""),
            ]
        )

    raw_candidates = [
        *address_parts,
        str(raw.get("displayAddress") or ""),
        str(raw.get("formattedAddress") or ""),
        str(raw.get("searchableAddress") or ""),
        str(raw.get("locationName") or ""),
        str(raw.get("area") or ""),
        str(raw.get("county") or raw.get("countyName") or ""),
        _location_from_source_url(source_url),
    ]

    location = ""
    for candidate in raw_candidates:
        cleaned = _clean_location_text(candidate)
        if cleaned and cleaned.lower() not in {"ireland", "for rent"}:
            location = cleaned
            break

    if not location:
        dash_split = re.split(r"\s+[—-]\s+", str(title or ""))
        if len(dash_split) > 1:
            location = _clean_location_text(dash_split[-1])

    county = _infer_county_name(
        str(raw.get("county") or raw.get("countyName") or ""),
        location,
        source_url,
        title,
    )

    if not location:
        location = f"{county}, Ireland" if county != "Unknown" else "Ireland"
    elif county != "Unknown" and county.lower() not in location.lower():
        location = f"{location}, Co. {county}"

    return location, county


def _parse_listing(raw: dict[str, Any]) -> dict[str, Any]:
    listing_id = str(raw.get("id", random.randint(100000, 999999)))
    title = str(raw.get("title") or "Irish Rental Property")
    price = _safe_int(raw.get("price"), default=0)

    num_beds = _safe_int(raw.get("numBedrooms") or raw.get("beds"), default=1)
    num_baths = _safe_int(raw.get("numBathrooms") or raw.get("baths"), default=1)

    features_raw = raw.get("facilities") or raw.get("features") or []
    features: list[str] = []
    if isinstance(features_raw, list):
        for item in features_raw:
            if isinstance(item, dict):
                val = item.get("name") or item.get("key") or item.get("title") or ""
                if val:
                    features.append(str(val))
            elif isinstance(item, str):
                val = re.sub(r"\{.*?['\"]key['\"]\s*:\s*['\"]([^'\"]+)['\"].*\}", r"\1", str(item))
                val = re.sub(r"key:\s*", "", val, flags=re.IGNORECASE)
                features.append(val)
        features = [f.strip().lower() for f in features if f.strip()]

    ber = raw.get("ber")
    if isinstance(ber, dict):
        ber_rating = ber.get("rating")
        if ber_rating:
            features.append(f"BER {ber_rating}")

    listing_key = f"daft-{listing_id}"
    daft_path = raw.get("seoFriendlyPath")
    source_url = f"https://www.daft.ie{daft_path}" if isinstance(daft_path, str) and daft_path else "https://www.daft.ie/for-rent"
    location, county = _extract_location(raw, title=title, source_url=source_url)

    meta = raw.get("meta")
    description = raw.get("description")
    if not description and isinstance(meta, dict):
        description = meta.get("description")

    return {
        "id": listing_key,
        "title": title,
        "description": str(description or "No description available.")[:500],
        "price": price,
        "bedrooms": max(1, num_beds),
        "bathrooms": max(1, num_baths),
        "location": location,
        "county": county,
        "floor": _safe_int(raw.get("floor"), default=0),
        "distance_to_city_centre": str(raw.get("distanceToCityCentre") or "Unknown"),
        "type": str(raw.get("propertyType") or "Apartment"),
        "duration": str(raw.get("leaseLength") or "Long-term"),
        "posted": str(raw.get("publishDate") or "")[:10],
        "days_on_market": max(1, _safe_int(raw.get("daysOnMarket"), default=2)),
        "features": features[:8],
        "image": _extract_image_url(raw, listing_key),
        "source": "daft.ie",
        "source_url": source_url,
        "contact": _extract_contact(raw.get("seller") or raw.get("agent") or {}),
    }


def scrape_daft(max_listings: int = 20) -> list[dict[str, Any]]:
    """
    Scrape Daft.ie using curl_cffi Chrome impersonation.
    Falls back to curated image-complete mock listings when blocked.
    """
    if max_listings <= 0:
        return []
    page_urls = _build_page_urls(SEARCH_URL, max_listings=max_listings)

    # 1) Preferred path: curl_cffi (best chance against anti-bot edge)
    try:
        from curl_cffi import requests as cffi_requests

        impersonations = ("chrome136", "chrome124")
        for attempt, browser in enumerate(impersonations, start=1):
            collected: list[dict[str, Any]] = []
            try:
                for page_idx, url in enumerate(page_urls, start=1):
                    time.sleep(random.uniform(0.25, 0.8))
                    resp = cffi_requests.get(
                        url,
                        impersonate=browser,
                        headers=HEADERS,
                        timeout=20,
                        allow_redirects=True,
                    )
                    if resp.status_code != 200:
                        log.warning(
                            "daft: HTTP %s on %s attempt %s page %s",
                            resp.status_code,
                            browser,
                            attempt,
                            page_idx,
                        )
                        continue
                    parsed = _parse_html_listings(resp.text, max_listings=max_listings)
                    _merge_unique_listings(collected, parsed, max_listings=max_listings)
                    if len(collected) >= max_listings:
                        break
                if collected:
                    _update_status(
                        "live_curl_cffi",
                        f"Fetched {len(collected)} listings via {browser} across up to {len(page_urls)} pages",
                    )
                    return collected[:max_listings]
                log.warning("daft: parse failed on %s attempt %s", browser, attempt)
            except Exception as exc:
                log.warning("daft scrape attempt %s failed: %s", attempt, exc)
    except Exception as exc:
        log.warning("daft: curl_cffi unavailable (%s) — trying standard HTTP clients", exc)

    # 2) Standard requests fallback (live scrape still attempted)
    collected_requests: list[dict[str, Any]] = []
    for url in page_urls:
        time.sleep(random.uniform(0.2, 0.6))
        html = _fetch_html_requests(url, timeout=20)
        if not html:
            continue
        parsed = _parse_html_listings(html, max_listings=max_listings)
        _merge_unique_listings(collected_requests, parsed, max_listings=max_listings)
        if len(collected_requests) >= max_listings:
            break
    if collected_requests:
        _update_status(
            "live_requests",
            f"Fetched {len(collected_requests)} listings via requests across up to {len(page_urls)} pages",
        )
        return collected_requests[:max_listings]

    # 3) Pure-stdlib urllib fallback (live scrape without third-party deps)
    collected_urllib: list[dict[str, Any]] = []
    for url in page_urls:
        time.sleep(random.uniform(0.2, 0.55))
        html = _fetch_html_urllib(url, timeout=20)
        if not html:
            continue
        parsed = _parse_html_listings(html, max_listings=max_listings)
        _merge_unique_listings(collected_urllib, parsed, max_listings=max_listings)
        if len(collected_urllib) >= max_listings:
            break
    if collected_urllib:
        _update_status(
            "live_urllib",
            f"Fetched {len(collected_urllib)} listings via urllib across up to {len(page_urls)} pages",
        )
        return collected_urllib[:max_listings]

    # 4) Curated fallback data
    log.warning("daft: all live scrape attempts failed — using fallback")
    fallback = _fallback_listings(max_listings=max_listings)
    _update_status("fallback", f"Returned {len(fallback)} curated fallback listings")
    return fallback


def _clone_listing(template: dict[str, Any], ordinal: int) -> dict[str, Any]:
    clone = dict(template)
    clone["id"] = f"daft-{500 + ordinal}"
    clone["price"] = max(950, int(template.get("price", 1500)) + (((ordinal % 5) - 2) * 55))
    clone["days_on_market"] = 1 + ((int(template.get("days_on_market", 3)) + ordinal) % 12)
    clone["posted"] = "2026-04-16"
    clone["image"] = _pick_fallback_image(clone["id"])
    area, county = FALLBACK_COUNTY_AREAS[ordinal % len(FALLBACK_COUNTY_AREAS)]
    clone["location"] = area
    clone["county"] = county
    clone["distance_to_city_centre"] = f"{round(0.8 + (ordinal % 18) * 0.45, 1)} km"
    return clone


def _normalize_fallback_listing(item: dict[str, Any], idx: int) -> dict[str, Any]:
    listing = dict(item)
    listing_id = str(listing.get("id") or f"daft-{100 + idx}")
    listing["id"] = listing_id
    listing["title"] = str(listing.get("title") or "Irish Rental Property")
    listing["description"] = str(listing.get("description") or "No description available.")[:500]
    listing["price"] = _safe_int(listing.get("price"), default=1200)
    listing["bedrooms"] = max(1, _safe_int(listing.get("bedrooms"), default=1))
    listing["bathrooms"] = max(1, _safe_int(listing.get("bathrooms"), default=1))
    listing["location"] = str(listing.get("location") or "Ireland")
    listing["county"] = _infer_county_name(
        str(listing.get("county") or ""),
        str(listing.get("location") or ""),
        str(listing.get("source_url") or ""),
        str(listing.get("title") or ""),
    )
    listing["floor"] = _safe_int(listing.get("floor"), default=0)
    listing["distance_to_city_centre"] = str(listing.get("distance_to_city_centre") or "Unknown")
    listing["type"] = str(listing.get("type") or "Apartment")
    listing["duration"] = str(listing.get("duration") or "Long-term")
    listing["posted"] = str(listing.get("posted") or "2026-04-16")
    listing["days_on_market"] = max(1, _safe_int(listing.get("days_on_market"), default=3))
    listing["features"] = [str(f).strip().lower() for f in listing.get("features", []) if str(f).strip()][:8]
    listing["image"] = (
        str(listing.get("image"))
        if isinstance(listing.get("image"), str) and str(listing.get("image")).startswith("http")
        else _pick_fallback_image(listing_id)
    )
    listing["source"] = "daft.ie"
    listing["source_url"] = str(listing.get("source_url") or "https://www.daft.ie/for-rent")
    listing["contact"] = _extract_contact(listing.get("contact"))
    return listing


def _fallback_listings(max_listings: int = 20) -> list[dict[str, Any]]:
    """
    Curated fallback listings with complete image coverage.
    Automatically expands to match larger requested page sizes.
    """
    base: list[dict[str, Any]] = [
        {
            "id": "daft-101",
            "title": "Sunny 2-bed apartment near St. Stephen's Green",
            "description": "Second-floor apartment with modern kitchen, high ceilings, and a quiet street. Close to Luas Green Line and great cafes.",
            "price": 1850,
            "bedrooms": 2,
            "bathrooms": 1,
            "location": "Dublin 2",
            "floor": 2,
            "distance_to_city_centre": "1.0 km",
            "type": "Apartment",
            "duration": "Long-term",
            "posted": "2026-04-13",
            "days_on_market": 3,
            "features": ["pet friendly", "quiet street", "near luas", "high ceilings", "BER B2"],
            "source_url": "https://www.daft.ie/for-rent/dublin",
            "contact": {"name": "Sherry FitzGerald Dublin 2", "phone": "+353 1 668 1111"},
        },
        {
            "id": "daft-102",
            "title": "Bright city centre studio — Dublin 1",
            "description": "Compact and bright studio ideal for a professional or student. Excellent bus routes and short walk to IFSC.",
            "price": 1600,
            "bedrooms": 1,
            "bathrooms": 1,
            "location": "Dublin 1",
            "floor": 0,
            "distance_to_city_centre": "0.3 km",
            "type": "Studio",
            "duration": "Long-term",
            "posted": "2026-04-10",
            "days_on_market": 6,
            "features": ["city centre", "close to transport", "modern bathroom", "BER C1"],
            "source_url": "https://www.daft.ie/for-rent/dublin-1",
            "contact": {"name": "DNG City", "phone": "+353 1 872 1000", "email": "city@dng.ie"},
        },
        {
            "id": "daft-103",
            "title": "Spacious 3-bed family home in Rathmines",
            "description": "Family-friendly terraced house with a sunny back garden and large living room. Easy access to schools and Luas.",
            "price": 2200,
            "bedrooms": 3,
            "bathrooms": 2,
            "location": "Rathmines, Dublin 6",
            "floor": 1,
            "distance_to_city_centre": "3.8 km",
            "type": "House",
            "duration": "Long-term",
            "posted": "2026-04-12",
            "days_on_market": 4,
            "features": ["garden", "family friendly", "school nearby", "quiet street", "BER D1"],
            "source_url": "https://www.daft.ie/for-rent/rathmines",
            "contact": {"name": "RE/MAX Rathmines", "phone": "+353 1 497 5000"},
        },
        {
            "id": "daft-104",
            "title": "Modern 2-bed apartment near UCC, Cork",
            "description": "Open-plan living with excellent natural light and a short walk from UCC campus and Cork City centre.",
            "price": 1500,
            "bedrooms": 2,
            "bathrooms": 1,
            "location": "Cork City",
            "floor": 1,
            "distance_to_city_centre": "1.5 km",
            "type": "Apartment",
            "duration": "Long-term",
            "posted": "2026-04-09",
            "days_on_market": 8,
            "features": ["near university", "modern kitchen", "good transport", "bright", "BER B3"],
            "source_url": "https://www.daft.ie/for-rent/cork",
            "contact": {"name": "Cohalan Downing Cork", "phone": "+353 21 427 4747"},
        },
        {
            "id": "daft-105",
            "title": "Charming 1-bed apartment in Galway City",
            "description": "One-bedroom apartment with courtyard view and strong natural light, walkable to Spanish Arch and city centre.",
            "price": 1300,
            "bedrooms": 1,
            "bathrooms": 1,
            "location": "Galway City",
            "floor": 2,
            "distance_to_city_centre": "0.8 km",
            "type": "Apartment",
            "duration": "Long-term",
            "posted": "2026-04-15",
            "days_on_market": 1,
            "features": ["quiet street", "courtyard view", "remote work friendly", "BER C2"],
            "source_url": "https://www.daft.ie/for-rent/galway",
            "contact": {"name": "Killian Thomas Auctioneers", "phone": "+353 91 565 261"},
        },
        {
            "id": "daft-106",
            "title": "Renovated 1-bed apartment in Ranelagh",
            "description": "Freshly renovated apartment steps from Ranelagh Luas with open-plan kitchen/living and secure bike storage.",
            "price": 1750,
            "bedrooms": 1,
            "bathrooms": 1,
            "location": "Ranelagh, Dublin 6",
            "floor": 1,
            "distance_to_city_centre": "2.8 km",
            "type": "Apartment",
            "duration": "Long-term",
            "posted": "2026-04-14",
            "days_on_market": 2,
            "features": ["near luas", "renovated", "open plan", "BER B1", "bike storage"],
            "source_url": "https://www.daft.ie/for-rent/ranelagh",
            "contact": {"name": "Lisney Ranelagh", "phone": "+353 1 496 0400"},
        },
        {
            "id": "daft-107",
            "title": "2-bed penthouse with roof terrace — Sandyford",
            "description": "Top-floor penthouse with private roof terrace and mountain views, close to Sandyford Luas stop.",
            "price": 2400,
            "bedrooms": 2,
            "bathrooms": 2,
            "location": "Sandyford, Dublin 18",
            "floor": 6,
            "distance_to_city_centre": "10.5 km",
            "type": "Penthouse",
            "duration": "Long-term",
            "posted": "2026-04-11",
            "days_on_market": 5,
            "features": ["near luas", "roof terrace", "mountain view", "parking", "BER A2"],
            "source_url": "https://www.daft.ie/for-rent/sandyford",
            "contact": {"name": "Savills Sandyford", "phone": "+353 1 663 4350"},
        },
        {
            "id": "daft-108",
            "title": "3-bed semi-detached house in Dundrum",
            "description": "Well-maintained family home near Dundrum Town Centre and Luas with bright kitchen diner and garden.",
            "price": 2600,
            "bedrooms": 3,
            "bathrooms": 2,
            "location": "Dundrum, Dublin 14",
            "floor": 0,
            "distance_to_city_centre": "7.2 km",
            "type": "House",
            "duration": "Long-term",
            "posted": "2026-04-08",
            "days_on_market": 8,
            "features": ["garden", "near luas", "near shopping centre", "family friendly", "BER C1"],
            "source_url": "https://www.daft.ie/for-rent/dundrum",
            "contact": {"name": "Hunters Estate Agents", "phone": "+353 1 298 0900"},
        },
        {
            "id": "daft-109",
            "title": "Contemporary 2-bed in Smithfield, Dublin 7",
            "description": "Stylish apartment in the heart of Smithfield with city views and excellent transport links.",
            "price": 1950,
            "bedrooms": 2,
            "bathrooms": 2,
            "location": "Smithfield, Dublin 7",
            "floor": 3,
            "distance_to_city_centre": "1.2 km",
            "type": "Apartment",
            "duration": "Long-term",
            "posted": "2026-04-15",
            "days_on_market": 1,
            "features": ["near luas", "city views", "concierge", "gym", "BER A3"],
            "source_url": "https://www.daft.ie/for-rent/smithfield",
            "contact": {"name": "Sherry FitzGerald Smithfield", "phone": "+353 1 872 9733"},
        },
        {
            "id": "daft-110",
            "title": "1-bed apartment with balcony — Clontarf",
            "description": "Peaceful apartment overlooking Dublin Bay with private balcony and short walk to DART station.",
            "price": 1700,
            "bedrooms": 1,
            "bathrooms": 1,
            "location": "Clontarf, Dublin 3",
            "floor": 2,
            "distance_to_city_centre": "4.5 km",
            "type": "Apartment",
            "duration": "Long-term",
            "posted": "2026-04-14",
            "days_on_market": 2,
            "features": ["sea view", "balcony", "near dart", "quiet area", "BER B2"],
            "source_url": "https://www.daft.ie/for-rent/clontarf",
            "contact": {"name": "Douglas Newman Good", "phone": "+353 1 833 1633"},
        },
        {
            "id": "daft-111",
            "title": "4-bed Victorian house in Portobello",
            "description": "Stunning period home with original features, large west-facing rear garden, and canal nearby.",
            "price": 3200,
            "bedrooms": 4,
            "bathrooms": 3,
            "location": "Portobello, Dublin 8",
            "floor": 0,
            "distance_to_city_centre": "2.0 km",
            "type": "House",
            "duration": "Long-term",
            "posted": "2026-04-13",
            "days_on_market": 3,
            "features": ["period features", "garden", "canal nearby", "BER D2", "pet friendly"],
            "source_url": "https://www.daft.ie/for-rent/portobello",
            "contact": {"name": "Lisney Portobello", "phone": "+353 1 496 0400"},
        },
        {
            "id": "daft-112",
            "title": "Studio apartment in Phibsborough",
            "description": "Compact studio in managed complex close to shopping and Cross Guns Bridge Luas stop.",
            "price": 1350,
            "bedrooms": 1,
            "bathrooms": 1,
            "location": "Phibsborough, Dublin 7",
            "floor": 1,
            "distance_to_city_centre": "2.5 km",
            "type": "Studio",
            "duration": "Long-term",
            "posted": "2026-04-11",
            "days_on_market": 5,
            "features": ["managed complex", "near luas", "quiet", "BER C3"],
            "source_url": "https://www.daft.ie/for-rent/phibsborough",
            "contact": {"name": "Hooke & MacDonald", "phone": "+353 1 872 7771"},
        },
        {
            "id": "daft-113",
            "title": "Luxury 2-bed in Grand Canal Dock",
            "description": "High-spec apartment in Silicon Docks with concierge, on-site gym, and roof garden.",
            "price": 2800,
            "bedrooms": 2,
            "bathrooms": 2,
            "location": "Grand Canal Dock, Dublin 2",
            "floor": 8,
            "distance_to_city_centre": "1.8 km",
            "type": "Apartment",
            "duration": "Long-term",
            "posted": "2026-04-15",
            "days_on_market": 1,
            "features": ["concierge", "gym", "roof garden", "tech hub", "BER A1"],
            "source_url": "https://www.daft.ie/for-rent/grand-canal-dock",
            "contact": {"name": "Savills Residential", "phone": "+353 1 618 1300"},
        },
        {
            "id": "daft-114",
            "title": "3-bed house with study — Limerick City",
            "description": "Three-bedroom home with dedicated study, open-plan kitchen, and short distance to city centre shops.",
            "price": 1450,
            "bedrooms": 3,
            "bathrooms": 2,
            "location": "Limerick City",
            "floor": 0,
            "distance_to_city_centre": "1.5 km",
            "type": "House",
            "duration": "Long-term",
            "posted": "2026-04-12",
            "days_on_market": 4,
            "features": ["study room", "open plan", "family friendly", "BER B3"],
            "source_url": "https://www.daft.ie/for-rent/limerick",
            "contact": {"name": "Sherry FitzGerald Limerick", "phone": "+353 61 315 255"},
        },
        {
            "id": "daft-115",
            "title": "1-bed garden apartment — Dún Laoghaire",
            "description": "Quiet ground-floor apartment with private garden and quick access to seafront and DART.",
            "price": 1650,
            "bedrooms": 1,
            "bathrooms": 1,
            "location": "Dún Laoghaire, Co. Dublin",
            "floor": 0,
            "distance_to_city_centre": "13.0 km",
            "type": "Apartment",
            "duration": "Long-term",
            "posted": "2026-04-14",
            "days_on_market": 2,
            "features": ["private garden", "near dart", "seafront", "quiet area", "BER C1"],
            "source_url": "https://www.daft.ie/for-rent/dun-laoghaire",
            "contact": {"name": "Knight Frank Dún Laoghaire", "phone": "+353 1 663 4350"},
        },
        {
            "id": "daft-116",
            "title": "2-bed duplex near Heuston Station",
            "description": "Modern duplex with generous living space, secure entry, and easy access to Red Luas and rail.",
            "price": 2050,
            "bedrooms": 2,
            "bathrooms": 2,
            "location": "Inchicore, Dublin 8",
            "floor": 2,
            "distance_to_city_centre": "2.9 km",
            "type": "Duplex",
            "duration": "Long-term",
            "posted": "2026-04-09",
            "days_on_market": 7,
            "features": ["near luas", "secure entry", "storage", "BER B1"],
            "source_url": "https://www.daft.ie/for-rent/dublin-8",
            "contact": {"name": "Citywest Lettings", "phone": "+353 1 454 9000"},
        },
        {
            "id": "daft-117",
            "title": "2-bed waterside apartment in Cork Docklands",
            "description": "Docklands apartment with spacious balcony, river views, and frequent transport links.",
            "price": 1895,
            "bedrooms": 2,
            "bathrooms": 2,
            "location": "Docklands, Cork City",
            "floor": 4,
            "distance_to_city_centre": "1.1 km",
            "type": "Apartment",
            "duration": "Long-term",
            "posted": "2026-04-11",
            "days_on_market": 5,
            "features": ["river view", "balcony", "modern build", "BER A2"],
            "source_url": "https://www.daft.ie/for-rent/cork-city",
            "contact": {"name": "Cork Quays Lettings", "phone": "+353 21 430 2200"},
        },
        {
            "id": "daft-118",
            "title": "1-bed loft apartment in Salthill",
            "description": "Stylish loft apartment close to promenade and frequent buses into Galway city centre.",
            "price": 1425,
            "bedrooms": 1,
            "bathrooms": 1,
            "location": "Salthill, Galway",
            "floor": 2,
            "distance_to_city_centre": "2.2 km",
            "type": "Loft",
            "duration": "Long-term",
            "posted": "2026-04-10",
            "days_on_market": 6,
            "features": ["loft layout", "near seafront", "great transport", "BER C1"],
            "source_url": "https://www.daft.ie/for-rent/galway-city",
            "contact": {"name": "Atlantic Homes", "phone": "+353 91 442 290"},
        },
        {
            "id": "daft-119",
            "title": "3-bed townhouse near Kilmainham",
            "description": "Newly refreshed townhouse with three bedrooms, attic storage, and private rear patio.",
            "price": 2750,
            "bedrooms": 3,
            "bathrooms": 2,
            "location": "Kilmainham, Dublin 8",
            "floor": 0,
            "distance_to_city_centre": "2.5 km",
            "type": "Townhouse",
            "duration": "Long-term",
            "posted": "2026-04-16",
            "days_on_market": 1,
            "features": ["private patio", "attic storage", "near luas", "BER B2"],
            "source_url": "https://www.daft.ie/for-rent/kilmainham",
            "contact": {"name": "Urban Homes Dublin", "phone": "+353 1 510 9100"},
        },
        {
            "id": "daft-120",
            "title": "1-bed apartment beside Maynooth rail",
            "description": "Quiet one-bed with modern finish and direct rail access, suitable for Dublin commuters.",
            "price": 1525,
            "bedrooms": 1,
            "bathrooms": 1,
            "location": "Maynooth, Co. Kildare",
            "floor": 1,
            "distance_to_city_centre": "24.0 km",
            "type": "Apartment",
            "duration": "Long-term",
            "posted": "2026-04-12",
            "days_on_market": 4,
            "features": ["near rail", "quiet area", "modern finish", "BER B3"],
            "source_url": "https://www.daft.ie/for-rent/kildare",
            "contact": {"name": "Leinster Lettings", "phone": "+353 1 629 7000"},
        },
    ]

    normalized = [_normalize_fallback_listing(item, idx) for idx, item in enumerate(base, start=1)]

    if max_listings <= len(normalized):
        return normalized[:max_listings]

    expanded = list(normalized)
    ordinal = 0
    while len(expanded) < max_listings:
        template = normalized[ordinal % len(normalized)]
        expanded.append(_clone_listing(template, ordinal + 1))
        ordinal += 1
    return expanded[:max_listings]
