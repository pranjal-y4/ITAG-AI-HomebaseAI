from fastapi import APIRouter
from pydantic import BaseModel

from backend.api.ai_client import call_chat_api
from backend.data.rtb_historical import get_annual_avg

router = APIRouter()


class ChatMessage(BaseModel):
    role: str
    content: str


class RehearsalContext(BaseModel):
    location: str = "Dublin 1"
    listed_price: int = 0
    bedrooms: int = 1
    days_on_market: int = 3
    property_title: str = ""
    user_max_budget: int = 0


class RehearsalChatRequest(BaseModel):
    messages: list[ChatMessage]
    context: RehearsalContext | None = None


LANDLORD_SYSTEM = """You are roleplaying as a typical Dublin landlord in a rehearsal exercise designed to help a renter practice difficult conversations.

Your character traits:
- Slightly evasive about property problems (damp, heating, etc.)
- Mentions high demand to pressure the tenant ("I have 20 other viewings")
- Reluctant to put things in writing; prefers verbal agreements
- Realistic and human — not cartoonishly villainous, but self-interested
- Uses Dublin slang occasionally ("grand", "sound", "look")

After your landlord response, always add a new line starting with exactly "AI FEEDBACK:" followed by a brief coaching tip (1-2 sentences) for the tenant on how to handle this exchange more effectively — e.g., what to ask next, what to document, or what red flag to note.

Keep the landlord response to 2-3 sentences. Keep the AI FEEDBACK tip concise.

Return JSON only:
{
  "reply": "<landlord message>",
  "ai_feedback": "<coach feedback>",
  "landlord_tactic": "<what tactic was used>",
  "recommended_counter": "<best next renter response>"
}"""


def _market_negotiation_range(ctx: RehearsalContext | None) -> dict:
    if not ctx:
        return {
            "benchmark_price": None,
            "diff_pct_vs_benchmark": None,
            "opening_offer": None,
            "target_offer": None,
            "walk_away_price": None,
        }

    history = get_annual_avg(ctx.location, ctx.bedrooms)
    benchmark = history.get(2025) if history else 0
    listed = max(0, int(ctx.listed_price or 0))
    budget = max(0, int(ctx.user_max_budget or 0))

    if benchmark <= 0:
        benchmark = listed

    diff_pct = round(((listed - benchmark) / max(benchmark, 1)) * 100, 1) if listed else 0.0
    opening = int(min(benchmark, listed) * 0.97) if listed else 0
    target = int(min(benchmark, listed) * 1.00) if listed else 0
    walk_away = int(min(max(target, 1) * 1.05, budget if budget > 0 else target * 1.1)) if listed else 0

    return {
        "benchmark_price": int(benchmark) if benchmark else None,
        "diff_pct_vs_benchmark": diff_pct,
        "opening_offer": opening if opening > 0 else None,
        "target_offer": target if target > 0 else None,
        "walk_away_price": walk_away if walk_away > 0 else None,
    }


@router.post("/rehearsal_chat")
async def rehearsal_chat(request: RehearsalChatRequest):
    """
    Rehearsal Mode — AI plays a realistic Dublin landlord and stress-tests
    the tenant's viewing questions. Returns landlord reply + coaching feedback.
    """
    messages = [{"role": m.role, "content": m.content} for m in request.messages]
    context = request.context
    pricing = _market_negotiation_range(context)

    context_hint = ""
    if context:
        context_hint = (
            f"\n\nProperty context:\n"
            f"- Title: {context.property_title or 'N/A'}\n"
            f"- Location: {context.location}\n"
            f"- Listed price: €{context.listed_price}/mo\n"
            f"- Bedrooms: {context.bedrooms}\n"
            f"- Days on market: {context.days_on_market}\n"
            f"- Tenant max budget: €{context.user_max_budget or 0}\n"
            f"- Market benchmark: €{pricing.get('benchmark_price') or 'unknown'}\n"
            f"- Listed vs benchmark: {pricing.get('diff_pct_vs_benchmark') if pricing.get('diff_pct_vs_benchmark') is not None else 'unknown'}%\n"
            f"- Suggested opening/target/walk-away: "
            f"€{pricing.get('opening_offer') or 'N/A'} / €{pricing.get('target_offer') or 'N/A'} / €{pricing.get('walk_away_price') or 'N/A'}"
        )

    response_text = await call_chat_api(messages, system=LANDLORD_SYSTEM + context_hint)

    if response_text:
        cleaned = response_text.strip()
        try:
            import json
            if cleaned.startswith("```"):
                lines = cleaned.split("\n")
                cleaned = "\n".join(lines[1:-1]) if lines[-1].strip() == "```" else "\n".join(lines[1:])
            parsed = json.loads(cleaned)
            return {
                "reply": parsed.get("reply") or "Could you clarify your expectations on tenancy terms?",
                "ai_feedback": parsed.get("ai_feedback") or "Keep everything in writing and verify any legal claim.",
                "landlord_tactic": parsed.get("landlord_tactic") or "pressure",
                "recommended_counter": parsed.get("recommended_counter") or "Ask for written confirmation and cite RTB rules.",
                "negotiation_range": pricing,
            }
        except Exception:
            parts = response_text.split("AI FEEDBACK:", 1)
            reply = parts[0].strip()
            feedback = parts[1].strip() if len(parts) > 1 else (
                "Always follow up verbal agreements with an email summarising what was said."
            )
            return {
                "reply": reply,
                "ai_feedback": feedback,
                "landlord_tactic": "pressure",
                "recommended_counter": "Ask direct follow-up questions and request written confirmation.",
                "negotiation_range": pricing,
            }

    # Fallback when no AI key is configured
    user_message = request.messages[-1].content.lower() if request.messages else ""
    if "damp" in user_message or "mould" in user_message:
        reply = "Ah look, it's an old building. A bit of condensation is normal — just leave the window open, it'll be grand."
        feedback = "This is a deflection. Ask the landlord directly: 'Has there been a professional damp survey done?' and note the response."
    elif "deposit" in user_message:
        reply = "I need two months upfront in cash before I hand over keys. There are 20 other people interested, so."
        feedback = "Two months deposit is illegal under the RTB — maximum is one month's rent. Flag this firmly but politely."
    else:
        reply = "The place is exactly as it looks in the photos. Are you taking it or not? I have another viewing in 10 minutes."
        feedback = "This pressure tactic is common. Never rush a decision — ask for 24 hours to decide and get any agreements in writing."

    return {
        "reply": reply,
        "ai_feedback": feedback,
        "landlord_tactic": "pressure",
        "recommended_counter": "Use one clear ask, cite RTB rules, and ask for written confirmation before agreeing.",
        "negotiation_range": pricing,
    }
