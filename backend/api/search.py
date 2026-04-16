from fastapi import APIRouter, Query
from backend.rag.vector_store import get_persona_reason, search_listings

router = APIRouter()

@router.get("/search")
def search_listings_route(
    query: str = Query(..., min_length=1),
    persona: str = Query("professional"),
):
    normalized_persona = (persona or "professional").lower().strip()
    if normalized_persona not in {"professional", "student", "tourist"}:
        normalized_persona = "professional"
    results = search_listings(query, persona=normalized_persona)
    return {
        "query": query,
        "persona": normalized_persona,
        "persona_reason": get_persona_reason(normalized_persona),
        "results": results,
    }
