from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from backend.api.ai_client import call_text_api
from backend.rag.vector_store import get_listing_by_id

router = APIRouter()


class TenantProfile(BaseModel):
    full_name: str
    occupation: str
    annual_income: int
    move_in_date: str
    pets: bool
    references_ready: bool
    location: str = "Dublin"
    personal_pitch: str | None = None


class ApplicationRequest(BaseModel):
    listing_id: str
    profile: TenantProfile


APPLICATION_SYSTEM = (
    "You are an expert rental application writer for the competitive Irish housing market. "
    "Write personalised, compelling application letters that stand out from generic enquiries. "
    "Adapt your tone and emphasis to match the specific listing. Be warm, professional, and concise — "
    "landlords read dozens of applications; yours must lead with the most relevant strengths immediately. "
    "Write in first person on behalf of the applicant. Do NOT use bullet points or headers — flowing paragraphs only."
)

APPLICATION_PROMPT_TEMPLATE = """Write a personalised rental application letter for this listing.

LISTING DETAILS:
Title: {title}
Description: {description}
Location: {location}
Property Type: {prop_type}
Monthly Rent: €{price}
Key Features: {features}

APPLICANT PROFILE:
Name: {full_name}
Occupation: {occupation}
Annual Income: €{annual_income} (monthly rent affordability ratio: {ratio:.1f}x)
Preferred Move-in Date: {move_in_date}
Has Pets: {pets}
References Ready Immediately: {references_ready}
Currently Based In: {location_from}
Personal Note: {personal_pitch}

Instructions:
- Open with the single most compelling reason this applicant is right for THIS specific listing
- Reference specific details from the listing description to show genuine interest (not a copy-paste template)
- Mention financial stability clearly but naturally — landlords care most about reliable payment
- Close with a clear, confident call to action (viewing request)
- 3–4 short paragraphs, under 250 words total"""


def _rule_based_application(profile: TenantProfile, listing: dict) -> str:
    """Fallback rule-based application when AI is unavailable."""
    opening = (
        f"Hi there,\n\nI'm {profile.full_name}, a {profile.occupation} currently based in {profile.location}. "
        f"I'm very interested in your {listing['bedrooms']}-bedroom {listing['type'].lower()} in "
        f"{listing['location']} and would love to make it my next home."
    )
    strengths = [
        "I have a stable income with a strong rent-to-income ratio.",
        "References are available to share immediately upon request.",
        "I'm looking for a long-term rental and can be flexible on the exact move-in date.",
    ]
    if profile.pets and "pet friendly" in listing.get("features", []):
        strengths.append("I have a well-trained pet and genuinely appreciate that you welcome animals.")
    elif not profile.pets:
        strengths.append("I don't have any pets.")
    if "quiet street" in listing.get("features", []):
        strengths.append("I value a calm, respectful household and am a quiet tenant.")
    if profile.personal_pitch:
        strengths.append(profile.personal_pitch)
    body = "\n".join(f"- {s}" for s in strengths)
    closing = (
        "I'd love to arrange a call or viewing at your convenience. "
        "Thank you very much for considering my application.\n\nBest regards,\n" + profile.full_name
    )
    return f"{opening}\n\n{body}\n\n{closing}"


def _calculate_score(profile: TenantProfile, listing: dict) -> tuple[int, list[str]]:
    income_ratio = profile.annual_income / max(listing["price"] * 12, 1)
    score = 50
    score += min(20, int((income_ratio - 2) * 10))
    score += 10 if profile.references_ready else 0
    if profile.pets:
        score += 10 if "pet friendly" in listing.get("features", []) else -5
    else:
        score += 5
    score -= max(0, listing["days_on_market"] - 3)
    score = max(0, min(100, score))

    demand_bucket = (
        "very high" if listing["days_on_market"] <= 2
        else "high" if listing["days_on_market"] <= 5
        else "moderate" if listing["days_on_market"] <= 10
        else "lower"
    )

    typical_pool = 18 if demand_bucket == "very high" else 12 if demand_bucket == "high" else 8 if demand_bucket == "moderate" else 5
    # Map score to an approximate relative ranking (1 is best).
    approx_rank = max(1, min(typical_pool, round((100 - score) / 100 * (typical_pool - 1)) + 1))

    breakdown = [
        f"Income ratio is {'strong' if income_ratio >= 2.5 else 'adequate'} ({income_ratio:.1f}x monthly rent).",
        f"References are {'ready' if profile.references_ready else 'not yet provided — this reduces your score'}.",
        f"Competition for this listing is {demand_bucket}.",
        f"Pet situation is {'well-aligned with this listing' if not profile.pets or 'pet friendly' in listing.get('features', []) else 'a potential concern — this listing may not accept pets'}.",
        f"Relative signal: you currently rank approximately {approx_rank} out of {typical_pool} typical applicants.",
        "Actionable next step: apply within 2 hours to improve shortlist probability while attention is highest.",
    ]
    return score, breakdown


@router.post("/generate_application")
async def generate_application(request: ApplicationRequest):
    """
    Generate a personalised rental application letter with an acceptance probability score.
    Uses Claude to tailor the letter to the specific listing and applicant profile.
    """
    listing = get_listing_by_id(request.listing_id)
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")

    profile = request.profile
    income_ratio = profile.annual_income / max(listing["price"] * 12, 1)

    prompt = APPLICATION_PROMPT_TEMPLATE.format(
        title=listing["title"],
        description=listing["description"],
        location=listing["location"],
        prop_type=listing["type"],
        price=listing["price"],
        features=", ".join(listing.get("features", [])),
        full_name=profile.full_name,
        occupation=profile.occupation,
        annual_income=profile.annual_income,
        ratio=income_ratio,
        move_in_date=profile.move_in_date,
        pets="Yes" if profile.pets else "No",
        references_ready="Yes" if profile.references_ready else "No",
        location_from=profile.location,
        personal_pitch=profile.personal_pitch or "None provided",
    )

    application_text = await call_text_api(prompt, system=APPLICATION_SYSTEM, max_tokens=600)
    if not application_text:
        application_text = _rule_based_application(profile, listing)

    score, breakdown = _calculate_score(profile, listing)

    return {
        "listing_id": listing["id"],
        "listing_title": listing["title"],
        "application": application_text,
        "acceptance_score": score,
        "breakdown": breakdown,
        "relative_signal": (
            "This score is a relative ranking signal, not a guaranteed outcome. "
            "Use the breakdown actions to improve your position."
        ),
    }
