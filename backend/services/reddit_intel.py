"""
Reddit community intelligence helpers for rental listings.

Provides:
- Cached post collection by location
- Lightweight concern/sentiment extraction
- Context snippets for listing cards and Q&A
"""
from __future__ import annotations

import json
import ssl
import time
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Any

REDDIT_SUBREDDITS = [
    "ireland",
    "dublin",
    "cork",
    "galway",
    "irishpersonalfinance",
    "moveToIreland",
]

_CACHE_TTL_SEC = 6 * 3600
_POST_CACHE: dict[str, dict[str, Any]] = {}

_CONCERN_PATTERNS = {
    "damp_or_mould": ["damp", "mould", "mold", "condensation", "leak"],
    "scam_risk": ["scam", "fake listing", "deposit scam", "fraud"],
    "bidding_pressure": ["bidding", "overbid", "20 viewings", "queue"],
    "transport_noise": ["luas", "dart", "traffic", "noise", "night bus"],
    "safety_concern": ["unsafe", "crime", "break-in", "antisocial"],
}


@dataclass
class RedditContext:
    summary: str
    sentiment: str
    concerns: list[str]
    posts: list[dict[str, Any]]


def _safe_text(value: Any) -> str:
    return str(value or "").strip()


def _tokenize_location(location: str) -> str:
    loc = _safe_text(location).lower()
    for split in [",", "-", "·"]:
        if split in loc:
            loc = loc.split(split)[0].strip()
    return loc or "ireland"


def _extract_concerns(posts: list[dict[str, Any]]) -> list[str]:
    if not posts:
        return []

    scores: dict[str, int] = {k: 0 for k in _CONCERN_PATTERNS}
    for post in posts:
        text = f"{_safe_text(post.get('title'))} {_safe_text(post.get('body'))}".lower()
        for concern, patterns in _CONCERN_PATTERNS.items():
            if any(pattern in text for pattern in patterns):
                scores[concern] += 1

    ranked = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)
    return [name for name, count in ranked if count > 0][:3]


def _sentiment_from_posts(posts: list[dict[str, Any]]) -> str:
    if not posts:
        return "Unknown"
    negative_words = ["scam", "damp", "mould", "expensive", "overpriced", "avoid", "bad"]
    positive_words = ["great", "safe", "good value", "quiet", "walkable", "recommended"]
    neg = 0
    pos = 0
    for post in posts:
        text = f"{_safe_text(post.get('title'))} {_safe_text(post.get('body'))}".lower()
        neg += sum(1 for word in negative_words if word in text)
        pos += sum(1 for word in positive_words if word in text)
    if neg > pos + 1:
        return "Mostly cautious"
    if pos > neg + 1:
        return "Mostly positive"
    return "Mixed"


def fetch_reddit_posts(location: str, max_posts: int = 20) -> list[dict[str, Any]]:
    key = _tokenize_location(location)
    cached = _POST_CACHE.get(key)
    if cached and (time.time() - cached["ts"]) < _CACHE_TTL_SEC:
        return cached["posts"][:max_posts]

    posts: list[dict[str, Any]] = []
    encoded_query = urllib.parse.quote(f"{key} rent landlord letting")
    for subreddit in REDDIT_SUBREDDITS:
        if len(posts) >= max_posts:
            break
        url = (
            f"https://www.reddit.com/r/{subreddit}/search.json"
            f"?q={encoded_query}&sort=relevance&restrict_sr=1&limit=6"
        )
        req = urllib.request.Request(url, headers={"User-Agent": "HomeBase-AI-Reddit/1.0"})
        try:
            try:
                with urllib.request.urlopen(req, timeout=6) as response:
                    payload = json.loads(response.read())
            except Exception:
                insecure_ctx = ssl._create_unverified_context()
                with urllib.request.urlopen(req, timeout=6, context=insecure_ctx) as response:
                    payload = json.loads(response.read())
            children = payload.get("data", {}).get("children", [])
            for child in children:
                data = child.get("data", {})
                title = _safe_text(data.get("title"))
                if not title:
                    continue
                posts.append(
                    {
                        "title": title,
                        "body": _safe_text(data.get("selftext"))[:400],
                        "url": f"https://reddit.com{_safe_text(data.get('permalink'))}",
                        "subreddit": _safe_text(data.get("subreddit")) or subreddit,
                        "score": int(data.get("score") or 0),
                    }
                )
        except Exception:
            continue

    posts = sorted(posts, key=lambda p: int(p.get("score") or 0), reverse=True)[:max_posts]
    _POST_CACHE[key] = {"ts": time.time(), "posts": posts}
    return posts


def build_reddit_context(location: str) -> RedditContext:
    posts = fetch_reddit_posts(location, max_posts=18)
    concerns = _extract_concerns(posts)
    sentiment = _sentiment_from_posts(posts)
    if posts:
        summary = (
            f"Locals describe this area as {sentiment.lower()} for renters. "
            f"Top discussion themes: {', '.join(concerns) if concerns else 'price and availability'}."
        )
    else:
        summary = "Limited Reddit discussion found for this exact area; rely more on viewing checks and RTB benchmarks."
    return RedditContext(
        summary=summary,
        sentiment=sentiment,
        concerns=concerns,
        posts=posts[:5],
    )
