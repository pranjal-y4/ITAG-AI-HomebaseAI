"""
Market Research & Response Generator endpoint.

Given a location/property query:
1. Pulls RTB price history for the area
2. Fetches relevant Reddit posts (r/irishpersonalfinance, r/dublin, r/cork)
3. Uses Ollama/Claude to produce a structured market report + suggested responses
"""
import re
import json
import urllib.request
import urllib.parse
import urllib.error
from fastapi import APIRouter
from pydantic import BaseModel

from backend.api.ai_client import call_text_api
from backend.data.rtb_mock import get_rtb_baseline
from backend.data.rtb_historical import get_annual_avg, predict_price as _predict_price

router = APIRouter()

REDDIT_SUBREDDITS = ["dublin", "cork", "galway", "irishpersonalfinance", "ireland"]


def _closest_location(location: str) -> str | None:
    from backend.data.rtb_historical import RTB_QUARTERLY
    location_lower = location.lower()
    for key in RTB_QUARTERLY:
        if key.lower() in location_lower or location_lower in key.lower():
            return key
    first_word = location_lower.split()[0] if location_lower else ""
    for key in RTB_QUARTERLY:
        if first_word and first_word in key.lower():
            return key
    return None


def _fetch_reddit_posts(query: str, location: str) -> list[dict]:
    """Fetch relevant Reddit posts using the public JSON API (no auth needed)."""
    posts = []
    search_terms = urllib.parse.quote(f"{location} rent property {query}")
    for sub in REDDIT_SUBREDDITS[:2]:
        url = f"https://www.reddit.com/r/{sub}/search.json?q={search_terms}&limit=5&sort=relevance&restrict_sr=1"
        req = urllib.request.Request(url, headers={"User-Agent": "HomeBase-AI-Research/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                data = json.loads(resp.read())
            children = data.get("data", {}).get("children", [])
            for child in children:
                p = child.get("data", {})
                posts.append({
                    "title": p.get("title", ""),
                    "body": (p.get("selftext", "") or "")[:400],
                    "score": p.get("score", 0),
                    "url": f"https://reddit.com{p.get('permalink', '')}",
                    "subreddit": p.get("subreddit", sub),
                })
        except Exception:
            pass
    return posts[:8]


def _rule_based_market_report(
    location: str,
    listed_price: int,
    bedrooms: int,
    price_history: dict[int, int],
    predictions: list[dict],
    reddit_posts: list[dict],
) -> str:
    if 2025 in price_history:
        benchmark = price_history[2025]
    elif price_history:
        latest_year = sorted(price_history.keys())[-1]
        benchmark = price_history[latest_year]
    else:
        benchmark = max(listed_price, 1)

    diff_pct = round(((listed_price - benchmark) / max(benchmark, 1)) * 100, 1)
    direction = "above" if diff_pct > 0 else "below"
    magnitude = abs(diff_pct)

    if magnitude <= 5:
        price_assessment = (
            f"The listing is broadly in line with recent area benchmarks for a {bedrooms}-bed property "
            f"({magnitude}% {direction} benchmark)."
        )
    elif diff_pct > 0:
        price_assessment = (
            f"The listing appears overpriced at about {magnitude}% above the local benchmark. "
            "Negotiation is justified using comparables and time-on-market."
        )
    else:
        price_assessment = (
            f"The listing looks competitive at around {magnitude}% below benchmark. "
            "Act quickly if condition and location are strong."
        )

    trend_text = "No long-run trend data is available for this area."
    if price_history:
        years = sorted(price_history.keys())
        first_year, last_year = years[0], years[-1]
        first_price, last_price = price_history[first_year], price_history[last_year]
        total_change = round(((last_price - first_price) / max(first_price, 1)) * 100, 1)
        trend_dir = "rising" if total_change > 0 else "falling" if total_change < 0 else "flat"
        trend_text = (
            f"From {first_year} to {last_year}, rents are {trend_dir} by {abs(total_change)}%. "
            f"Current benchmark is €{last_price}/mo."
        )

    community_themes = []
    for post in reddit_posts[:4]:
        title = (post.get("title") or "").lower()
        if "scam" in title:
            community_themes.append("renters warn about scams and fake listings")
        if "bidding" in title or "overbid" in title:
            community_themes.append("competitive bidding pressure remains common")
        if "transport" in title or "luas" in title or "dart" in title:
            community_themes.append("transport connectivity strongly affects value perception")
        if "damp" in title or "mould" in title:
            community_themes.append("condition checks for damp/mould are a recurring concern")
    if not community_themes:
        community_themes.append("renters report high demand and limited supply in desirable areas")
    community_text = "; ".join(dict.fromkeys(community_themes))

    pred_text = "Short-term outlook uncertain."
    if predictions:
        next_pred = predictions[0].get("predicted")
        if isinstance(next_pred, (int, float)):
            drift = round(((next_pred - listed_price) / max(listed_price, 1)) * 100, 1)
            pred_text = (
                f"Near-term model estimate is about €{int(next_pred)}/mo ({drift:+}% vs listed). "
                "Use this as a negotiation reference, not a hard valuation."
            )

    email = (
        f"Hi, and thanks for sharing the details for the {bedrooms}-bed in {location}.\n\n"
        f"I’ve reviewed local RTB benchmarks and recent market movement. At €{listed_price}/month, "
        f"the property appears {magnitude}% {direction} benchmark levels, so I wanted to ask whether there is "
        "any flexibility on the rent depending on move-in date and lease length.\n\n"
        "I’m very interested and prepared to move quickly after viewing. If helpful, I can share references and "
        "proof of affordability in advance."
    )

    return (
        f"1. PRICE ASSESSMENT: {price_assessment}\n\n"
        f"2. MARKET TREND: {trend_text} {pred_text}\n\n"
        f"3. COMMUNITY INSIGHTS: {community_text}.\n\n"
        "4. NEGOTIATION ANGLE: Ask for rent flexibility tied to immediate move-in, longer fixed term, "
        "and strong references. Anchor your ask to RTB benchmark values.\n\n"
        f"5. SUGGESTED EMAIL RESPONSE:\n{email}"
    )


class ResearchRequest(BaseModel):
    location: str
    query: str = ""
    price: int = 0
    bedrooms: int = 1


@router.post("/market_research")
async def market_research(req: ResearchRequest):
    location_key = _closest_location(req.location)
    price_history = get_annual_avg(req.location, req.bedrooms) if location_key else {}
    rtb_now = get_rtb_baseline(req.location)

    # Year-on-year change
    yoy = None
    if 2025 in price_history and 2024 in price_history:
        p2025 = price_history[2025]
        p2024 = price_history[2024]
        yoy = round((p2025 - p2024) / p2024 * 100, 1)

    # Price prediction for next 3 months
    from datetime import datetime
    now = datetime.now()
    predictions = []
    for m_offset in range(1, 4):
        month = ((now.month - 1 + m_offset) % 12) + 1
        year = now.year + ((now.month - 1 + m_offset) // 12)
        pred = _predict_price(req.location, req.bedrooms, month, year)
        if pred.get("predicted"):
            predictions.append({"month": month, "year": year, **pred})

    # Reddit posts
    reddit_posts = _fetch_reddit_posts(req.query or req.location, req.location)

    # AI report generation
    history_text = "\n".join(
        f"  {yr}: €{amt}/mo" for yr, amt in sorted(price_history.items())
    ) if price_history else "  No historical data available."

    reddit_text = "\n".join(
        f"  [{p['subreddit']}] {p['title']}: {p['body'][:200]}"
        for p in reddit_posts
    ) if reddit_posts else "  No Reddit posts found."

    prompt = f"""You are an Irish rental market analyst. Produce a structured market research report for:
Location: {req.location}
Bedrooms: {req.bedrooms}
Listed price: €{req.price}/month

RTB Historical rents for this area:
{history_text}

Reddit community sentiment:
{reddit_text}

Provide:
1. PRICE ASSESSMENT: Is €{req.price}/mo fair vs historical trend? Calculate % above/below 2025 average.
2. MARKET TREND: 1-year and 3-year trend summary (rising/stable/falling and by how much).
3. COMMUNITY INSIGHTS: Key themes from Reddit — what do locals say about renting in {req.location}?
4. NEGOTIATION ANGLE: Specific talking points the tenant can use based on the data.
5. SUGGESTED EMAIL RESPONSE: A professional 3-paragraph email responding to the landlord/agent enquiry, referencing market data.

Be specific, cite the numbers, and keep the tone professional but friendly."""

    ai_report = await call_text_api(prompt, max_tokens=1200)
    used_fallback = False
    if not ai_report:
        used_fallback = True
        ai_report = _rule_based_market_report(
            location=req.location,
            listed_price=req.price,
            bedrooms=req.bedrooms,
            price_history=price_history,
            predictions=predictions,
            reddit_posts=reddit_posts,
        )

    return {
        "location": req.location,
        "price_history": price_history,
        "yoy_change_pct": yoy,
        "rtb_baseline": rtb_now,
        "predictions": predictions,
        "reddit_posts": reddit_posts,
        "ai_report": ai_report,
        "ai_fallback_used": used_fallback,
    }
