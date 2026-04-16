"""
Supabase client — used for listings (with pgvector), realtime alerts,
and optionally auth.  Falls back gracefully if SUPABASE_URL / SUPABASE_KEY
are not set (e.g. local dev without Supabase).
"""
import os
from typing import Any

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")   # use service-role key for server-side

_client = None


def get_supabase():
    """Return the Supabase client (singleton). Returns None if not configured."""
    global _client
    if _client is not None:
        return _client
    if not SUPABASE_URL or not SUPABASE_KEY:
        return None
    try:
        from supabase import create_client
        _client = create_client(SUPABASE_URL, SUPABASE_KEY)
        return _client
    except ImportError:
        return None


# ---------------------------------------------------------------------------
# Listings helpers
# ---------------------------------------------------------------------------

def get_all_listings_from_db() -> list[dict] | None:
    """Fetch all listings from Supabase.  Returns None if unavailable."""
    sb = get_supabase()
    if sb is None:
        return None
    try:
        result = sb.table("listings").select("*").execute()
        return result.data
    except Exception:
        return None


def get_listing_by_id_from_db(listing_id: str) -> dict | None:
    """Fetch a single listing by id.  Returns None if unavailable."""
    sb = get_supabase()
    if sb is None:
        return None
    try:
        result = sb.table("listings").select("*").eq("id", listing_id).single().execute()
        return result.data
    except Exception:
        return None


def upsert_listing(listing: dict) -> bool:
    """Insert or update a listing.  Returns True on success."""
    sb = get_supabase()
    if sb is None:
        return False
    try:
        sb.table("listings").upsert(listing).execute()
        return True
    except Exception:
        return False


# ---------------------------------------------------------------------------
# Applications helpers
# ---------------------------------------------------------------------------

def save_application(user_id: str, listing_id: str, application_text: str,
                     acceptance_score: int, score_breakdown: list) -> dict | None:
    sb = get_supabase()
    if sb is None:
        return None
    try:
        result = sb.table("applications").insert({
            "user_id": user_id,
            "listing_id": listing_id,
            "application_text": application_text,
            "acceptance_score": acceptance_score,
            "score_breakdown": score_breakdown,
        }).execute()
        return result.data[0] if result.data else None
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Alerts helpers
# ---------------------------------------------------------------------------

def get_active_alerts() -> list[dict]:
    sb = get_supabase()
    if sb is None:
        return []
    try:
        result = sb.table("alerts").select("*").eq("is_active", True).execute()
        return result.data or []
    except Exception:
        return []


def save_alert(user_id: str, query_text: str, parsed_filters: dict) -> dict | None:
    sb = get_supabase()
    if sb is None:
        return None
    try:
        result = sb.table("alerts").insert({
            "user_id": user_id,
            "query_text": query_text,
            "parsed_filters": parsed_filters,
        }).execute()
        return result.data[0] if result.data else None
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Lease Reviews helpers
# ---------------------------------------------------------------------------

def save_lease_review(user_id: str, listing_id: str | None, filename: str,
                      risk_level: str, summary: str,
                      flagged_clauses: list, rtb_violations: list) -> dict | None:
    sb = get_supabase()
    if sb is None:
        return None
    try:
        result = sb.table("lease_reviews").insert({
            "user_id": user_id,
            "listing_id": listing_id,
            "original_filename": filename,
            "risk_level": risk_level,
            "plain_english_summary": summary,
            "flagged_clauses": flagged_clauses,
            "rtb_violations": rtb_violations,
        }).execute()
        return result.data[0] if result.data else None
    except Exception:
        return None
