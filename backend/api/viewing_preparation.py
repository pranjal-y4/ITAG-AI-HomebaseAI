import json

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from backend.api.ai_client import call_text_api
from backend.rag.vector_store import get_listing_by_id

router = APIRouter()


class ViewingPrepRequest(BaseModel):
    listing_id: str
    photo_flags: list[str] | None = None  # flags surfaced by photo analyser


VIEWING_SYSTEM = (
    "You are a tenant advisor helping a renter prepare for a property viewing in Ireland. "
    "Give precise, actionable advice tailored to this specific property. "
    "Respond ONLY with a valid JSON object — no markdown fences, no commentary before or after."
)

VIEWING_PROMPT_TEMPLATE = """Prepare a viewing brief for this Irish rental property.

PROPERTY DETAILS:
Title: {title}
Type: {prop_type}
Location: {location}
Monthly Rent: €{price}
Bedrooms: {bedrooms} | Bathrooms: {bathrooms}
Distance to City Centre: {distance}
Days on Market: {days_on_market}
Key Features: {features}
Description: {description}

PHOTO ANALYSER FLAGS (if any): {photo_flags}

Return a JSON object with exactly these fields:
{{
  "viewing_brief": "<2-3 sentence summary of what to expect and why this viewing matters>",
  "neighbourhood_summary": "<2-3 sentences on the area — transport, amenities, vibe, walkability>",
  "key_questions": ["<question to ask the landlord>", ...],
  "inspection_checklist": ["<physical thing to check on arrival>", ...],
  "suggestions": ["<strategic tip or negotiation insight based on days-on-market / price / flags>", ...]
}}

Include 4-6 key questions, 4-5 checklist items, and 2-3 strategic suggestions.
If photo flags mention damp or misleading angles, include specific questions about those."""


def _rule_based_fallback(listing: dict, photo_flags: list[str]) -> dict:
    questions = [
        f"How old is the heating system in this {listing['type'].lower()}?",
        "Are there any planned maintenance works in the next 6 months?",
        "What is included in the rent — bin charges, building management fees?",
        "What is the landlord's preferred communication method for reporting issues?",
    ]
    checklist = [
        "Inspect all walls and ceilings for signs of damp, mould, or water stains.",
        "Check that windows open fully and seals are intact.",
        "Test hot water pressure and heating responsiveness.",
        "Confirm all advertised features and appliances are present and functional.",
    ]
    suggestions = []

    if listing.get("days_on_market", 0) >= 10:
        suggestions.append(
            f"This listing has been on the market for {listing['days_on_market']} days — longer than average. "
            "You have moderate negotiating leverage; consider asking for a small rent reduction or longer break clause."
        )
    elif listing.get("days_on_market", 0) <= 3:
        suggestions.append("This listing is very fresh — act quickly and arrive prepared to make a decision on the day.")

    if "pet friendly" in listing.get("features", []):
        questions.append("Are there any specific rules about pets on balconies or in communal areas?")

    if "garden" in listing.get("features", []):
        checklist.append("Check garden condition and clarify maintenance responsibility in the lease.")

    for flag in photo_flags:
        if "damp" in flag.lower():
            questions.append("Photo analysis flagged possible damp — can you show me where and confirm it has been treated?")
        if "dimension" in flag.lower() or "angle" in flag.lower():
            questions.append("The photos may have used a wide-angle lens — can you confirm the actual room sizes?")

    return {
        "viewing_brief": (
            f"This viewing is for a {listing['bedrooms']}-bed {listing['type'].lower()} in "
            f"{listing['location']} at €{listing['price']}/month. "
            f"It has been listed for {listing['days_on_market']} days."
        ),
        "neighbourhood_summary": (
            f"The property is {listing['distance_to_city_centre']} from the city centre in {listing['location']}. "
            "Check transport links, local amenities, and noise levels before committing."
        ),
        "key_questions": questions,
        "inspection_checklist": checklist,
        "suggestions": suggestions,
    }


@router.post("/prepare_viewing")
async def prepare_viewing(request: ViewingPrepRequest):
    """
    Viewing Preparation Coach — generates a tailored brief with questions, inspection
    checklist, and strategic negotiation tips based on the specific listing.
    """
    listing = get_listing_by_id(request.listing_id)
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")

    photo_flags = request.photo_flags or []

    prompt = VIEWING_PROMPT_TEMPLATE.format(
        title=listing["title"],
        prop_type=listing["type"],
        location=listing["location"],
        price=listing["price"],
        bedrooms=listing["bedrooms"],
        bathrooms=listing["bathrooms"],
        distance=listing["distance_to_city_centre"],
        days_on_market=listing["days_on_market"],
        features=", ".join(listing.get("features", [])),
        description=listing["description"],
        photo_flags=", ".join(photo_flags) if photo_flags else "None",
    )

    ai_response = await call_text_api(prompt, system=VIEWING_SYSTEM, max_tokens=1000)

    if ai_response:
        try:
            cleaned = ai_response.strip()
            if cleaned.startswith("```"):
                lines = cleaned.split("\n")
                cleaned = "\n".join(lines[1:-1]) if lines[-1].strip() == "```" else "\n".join(lines[1:])
            return json.loads(cleaned)
        except (json.JSONDecodeError, ValueError, TypeError):
            pass

    return _rule_based_fallback(listing, photo_flags)
