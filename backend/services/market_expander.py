"""
Synthetic/inferred market expansion utilities.

Purpose:
- Scale a smaller set of real listings into large analytical datasets
- Keep provenance explicit (`is_inferred`) so users are not misled
"""
from __future__ import annotations

from datetime import datetime
from typing import Any

from backend.data.rtb_historical import EVENT_UPLIFT, SEASONAL_FACTORS, get_annual_avg

COUNTY_PROFILES = [
    {"county": "Dublin", "areas": ["Dublin 1", "Dublin 2", "Rathmines, Dublin 6", "Swords, Co. Dublin"], "price_uplift": 1.16},
    {"county": "Cork", "areas": ["Cork City", "Ballincollig, Co. Cork", "Kinsale, Co. Cork"], "price_uplift": 1.02},
    {"county": "Galway", "areas": ["Galway City", "Salthill, Galway", "Oranmore, Co. Galway"], "price_uplift": 1.01},
    {"county": "Limerick", "areas": ["Limerick City", "Castletroy, Limerick", "Dooradoyle, Limerick"], "price_uplift": 0.94},
    {"county": "Waterford", "areas": ["Waterford City", "Tramore, Co. Waterford"], "price_uplift": 0.9},
    {"county": "Kildare", "areas": ["Naas, Co. Kildare", "Maynooth, Co. Kildare", "Newbridge, Co. Kildare"], "price_uplift": 1.0},
    {"county": "Wicklow", "areas": ["Bray, Co. Wicklow", "Greystones, Co. Wicklow", "Wicklow Town"], "price_uplift": 1.03},
    {"county": "Meath", "areas": ["Navan, Co. Meath", "Ashbourne, Co. Meath", "Dunboyne, Co. Meath"], "price_uplift": 0.96},
    {"county": "Louth", "areas": ["Drogheda, Co. Louth", "Dundalk, Co. Louth"], "price_uplift": 0.94},
    {"county": "Kerry", "areas": ["Tralee, Co. Kerry", "Killarney, Co. Kerry"], "price_uplift": 0.88},
    {"county": "Mayo", "areas": ["Castlebar, Co. Mayo", "Westport, Co. Mayo"], "price_uplift": 0.86},
    {"county": "Donegal", "areas": ["Letterkenny, Co. Donegal", "Donegal Town"], "price_uplift": 0.84},
]

SOURCES = [
    "daft.ie",
    "rent.ie",
    "myhome.ie",
    "property.ie",
    "hostingpower.ie",
    "spotahome.com",
    "booking.com",
    "airbnb.ie",
]

COUNTY_NAMES = {profile["county"].lower() for profile in COUNTY_PROFILES}


def _extract_county(location: str) -> str:
    value = (location or "").lower()
    if not value:
        return "Unknown"

    if "co." in value or "co " in value:
        parts = value.replace("co.", "co ").split("co ")
        if len(parts) > 1:
            county_candidate = parts[1].split(",")[0].strip().title()
            if county_candidate.lower() in COUNTY_NAMES:
                return county_candidate

    for county in COUNTY_NAMES:
        if county in value:
            return county.title()

    return "Unknown"


def _location_uplift(location: str, month: int) -> tuple[float, list[str]]:
    loc = (location or "").lower()
    uplift = 1.0
    events: list[str] = []
    for event in EVENT_UPLIFT:
        if event.get("month") != month:
            continue
        cities = [str(city).lower() for city in event.get("cities", [])]
        if any(city in loc or loc in city for city in cities):
            uplift *= float(event.get("uplift", 1.0))
            events.append(str(event.get("name", "event")))
    return uplift, events


def _annual_history(location: str, beds: int, fallback_price: int) -> dict[int, int]:
    annual = get_annual_avg(location, beds)
    if annual:
        return annual

    now = datetime.now().year
    out: dict[int, int] = {}
    for year in range(now - 6, now + 1):
        # gentle long-run trend from historical anchor
        growth = 1 + ((year - (now - 6)) * 0.024)
        out[year] = int(max(500, fallback_price * growth))
    return out


def _annual_base_for_year(annual_history: dict[int, int], year: int) -> int:
    if year in annual_history:
        return int(annual_history[year])
    ordered = sorted(annual_history.items())
    if not ordered:
        return 1000
    if year < ordered[0][0]:
        return int(ordered[0][1])
    return int(ordered[-1][1])


def _quarterly_history(location: str, beds: int, anchor_price: int, quarters: int = 4) -> dict[str, int]:
    annual = _annual_history(location, beds, anchor_price)
    now = datetime.now()
    current_quarter = ((now.month - 1) // 3) + 1

    out: dict[str, int] = {}
    for step in range(quarters - 1, -1, -1):
        quarter_index = (now.year * 4 + current_quarter - 1) - step
        year = quarter_index // 4
        quarter = (quarter_index % 4) + 1
        representative_month = 2 + (quarter - 1) * 3

        base = _annual_base_for_year(annual, year)
        seasonal = float(SEASONAL_FACTORS.get(representative_month, 1.0))
        event_uplift, _ = _location_uplift(location, representative_month)
        noise = 1 + (((quarter_index % 7) - 3) * 0.004)

        value = int(max(450, base * seasonal * event_uplift * noise))
        out[f"{year}_Q{quarter}"] = value

    return out


def _pick_profile(index: int) -> dict[str, Any]:
    return COUNTY_PROFILES[index % len(COUNTY_PROFILES)]


def _pick_location(index: int, template_location: str) -> tuple[str, str, float]:
    # Keep some locality continuity from real data, while distributing inferred rows across counties.
    if template_location and index % 5 == 0:
        county = _extract_county(template_location)
        return template_location, county, 1.0

    profile = _pick_profile(index)
    areas = profile["areas"]
    area = areas[index % len(areas)]
    return str(area), str(profile["county"]), float(profile["price_uplift"])


def _clone_listing(template: dict[str, Any], index: int) -> dict[str, Any]:
    now = datetime.now()
    month = now.month

    base_location = str(template.get("location") or "Ireland")
    location, county, county_uplift = _pick_location(index, base_location)

    beds = int(template.get("bedrooms") or 1)
    base_price = int(template.get("price") or 1200)

    seasonal = float(SEASONAL_FACTORS.get(month, 1.0))
    event_uplift, events = _location_uplift(location, month)
    noise = 1 + (((index % 13) - 6) * 0.0075)
    inferred_price = int(max(450, base_price * seasonal * event_uplift * noise * county_uplift))

    annual_history = _annual_history(location, beds, inferred_price)
    quarterly_history = _quarterly_history(location, beds, inferred_price)

    record = dict(template)
    record["id"] = f"inferred-{index + 1}"
    record["price"] = inferred_price
    record["location"] = location
    record["county"] = county
    record["is_inferred"] = True
    record["source"] = SOURCES[index % len(SOURCES)]
    record["inference_basis"] = {
        "seasonal_factor": round(seasonal, 3),
        "event_uplift": round(event_uplift, 3),
        "county_uplift": round(county_uplift, 3),
        "events": events,
        "noise_factor": round(noise, 3),
    }
    record["historical_annual_rent"] = annual_history
    record["historical_quarterly_rent"] = quarterly_history
    record["generated_at"] = now.strftime("%Y-%m-%d")
    return record


def build_market_page(
    base_listings: list[dict[str, Any]],
    target_count: int,
    page: int = 1,
    page_size: int = 100,
    include_inferred: bool = True,
) -> dict[str, Any]:
    if not base_listings:
        return {
            "total_count": 0,
            "page": page,
            "page_size": page_size,
            "records": [],
            "inferred_count": 0,
            "real_count": 0,
        }

    safe_target = max(1, min(200_000, int(target_count)))
    safe_page_size = max(1, min(200_000, int(page_size)))
    safe_page = max(1, int(page))

    real_total = min(len(base_listings), safe_target)
    inferred_total = max(0, safe_target - real_total) if include_inferred else 0
    total_count = real_total + inferred_total

    start = (safe_page - 1) * safe_page_size
    end = min(total_count, start + safe_page_size)

    if start >= total_count:
        return {
            "total_count": total_count,
            "page": safe_page,
            "page_size": safe_page_size,
            "records": [],
            "inferred_count": inferred_total,
            "real_count": real_total,
        }

    records: list[dict[str, Any]] = []
    for idx in range(start, end):
        if idx < real_total:
            row = dict(base_listings[idx])
            location = str(row.get("location") or "Ireland")
            beds = int(row.get("bedrooms") or 1)
            price = int(row.get("price") or 1000)
            row["county"] = row.get("county") or _extract_county(location)
            row["is_inferred"] = False
            row["historical_annual_rent"] = _annual_history(location, beds, price)
            row["historical_quarterly_rent"] = _quarterly_history(location, beds, price)
            records.append(row)
        else:
            template = base_listings[(idx - real_total) % len(base_listings)]
            records.append(_clone_listing(template, idx))

    return {
        "total_count": total_count,
        "page": safe_page,
        "page_size": safe_page_size,
        "records": records,
        "inferred_count": inferred_total,
        "real_count": real_total,
    }
