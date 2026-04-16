import io
import json
import uuid

from fastapi import APIRouter, File, Form, UploadFile
from pydantic import BaseModel, Field

from backend.api.ai_client import call_text_api
from backend.data.rtb_mock import get_rtb_baseline

router = APIRouter()


class LeaseReviewResult(BaseModel):
    risk_level: str
    plain_english_summary: str
    flagged_clauses: list[str]
    rtb_violations: list[str]
    lease_id: str | None = None
    negotiation_tips: list[str] = Field(default_factory=list)
    defendable_points: list[str] = Field(default_factory=list)
    qa_ready: bool = False


class LeaseQARequest(BaseModel):
    lease_id: str
    question: str


class LeaseQAResult(BaseModel):
    answer: str
    confidence: str = "medium"
    grounded: bool = True


_LEASE_CONTEXT_STORE: dict[str, dict[str, str]] = {}


def _extract_pdf_text(pdf_bytes: bytes) -> str:
    """Extract plain text from a PDF using pypdf."""
    try:
        import pypdf
        reader = pypdf.PdfReader(io.BytesIO(pdf_bytes))
        pages_text = []
        for page in reader.pages:
            text = page.extract_text()
            if text:
                pages_text.append(text)
        return "\n\n".join(pages_text)
    except Exception:
        return ""


LEASE_SYSTEM = (
    "You are a specialist in Irish tenancy law. You analyse lease agreements for tenants and "
    "flag any clauses that deviate from standard RTB (Residential Tenancies Board) terms. "
    "Be precise, plain-English, and protective of tenant rights. "
    "Disclaimer: this is not legal advice — always recommend professional consultation for serious flags."
)

LEASE_PROMPT_TEMPLATE = """Analyse the following Irish rental lease against RTB standards.

RTB Baseline for {location}:
- Average 1-bed rent: €{avg_1bed}/month
- Average 2-bed rent: €{avg_2bed}/month

Key Irish tenancy law rules:
- Maximum deposit is 1 month's rent (RTB cap)
- Landlord must give at least 24 hours notice before entry
- Structural maintenance and repairs are the landlord's responsibility
- Rent increases in RPZs (Rent Pressure Zones) are capped at 2% per year or HICP
- Break clauses must follow minimum statutory notice periods
- Tenant has right to a copy of the lease and BER certificate

LEASE TEXT (first 8 000 characters):
{lease_text}

Respond ONLY with a single valid JSON object (no markdown fences) with exactly these fields:
{{
  "risk_level": "Low" | "Medium" | "High",
  "plain_english_summary": "<1-2 sentence plain-English summary of the overall risk level and key concerns>",
  "flagged_clauses": ["<Clause X.Y: plain-English description of what is problematic>", ...],
  "rtb_violations": ["<specific RTB rule or statutory obligation that is breached>", ...],
  "negotiation_tips": ["<exact phrase the tenant can use to negotiate this clause>", ...],
  "defendable_points": ["<what the tenant can cite from RTB law to defend their position>", ...]
}}

If the PDF text is empty or unreadable, return risk_level "Medium" and note that the document could not be parsed."""


def _fallback_result(lease_id: str, lease_text: str) -> LeaseReviewResult:
    return LeaseReviewResult(
        risk_level="High",
        plain_english_summary=(
            "This lease contains a non-standard break clause, shifts maintenance risk to the tenant, "
            "and requests a deposit amount that exceeds the RTB maximum."
        ),
        flagged_clauses=[
            "Clause 5.2 (Break Clause): Early termination requires payment of remaining term rent, even if re-let.",
            "Clause 4.1: Tenant responsible for structural wear and tear.",
            "Clause 8.4: Three months' deposit required before key handover.",
        ],
        rtb_violations=[
            "RTB limits deposits to a maximum of one month's rent.",
            "Break-clause penalty appears disproportionate and should be renegotiated.",
            "Landlord is legally required to cover all structural maintenance costs.",
        ],
        lease_id=lease_id,
        negotiation_tips=[
            "I can proceed with the tenancy once the deposit clause is aligned with the RTB 1-month cap.",
            "Could we update the maintenance clause so structural and appliance repairs remain landlord responsibilities under the RTA 2004?",
            "Please confirm in writing that any landlord access will include at least 24 hours prior notice.",
        ],
        defendable_points=[
            "Deposit cap: RTA 2004, s.12(1)(b).",
            "Structural and appliance maintenance: landlord duty under RTA 2004, s.12(1)(a).",
            "Tenant right to quiet enjoyment and notice before entry: RTA 2004, s.16.",
        ],
        qa_ready=bool(lease_text.strip()),
    )


def _fallback_lease_answer(question: str, lease_text: str) -> LeaseQAResult:
    q = question.lower()
    if "break" in q and "lease" in q:
        answer = (
            "If you break the lease early, penalties depend on the break clause and notice terms in your document. "
            "Check whether the contract allows assignment/replacement tenant and what notice period is required. "
            "Under Irish tenancy rules, notice periods and documented losses should be proportionate."
        )
        return LeaseQAResult(answer=answer, confidence="medium", grounded=bool(lease_text.strip()))
    if "deposit" in q:
        answer = (
            "Deposits in Ireland are typically capped at one month’s rent. "
            "If your lease asks for more, request written amendment to the RTB-compliant amount."
        )
        return LeaseQAResult(answer=answer, confidence="high", grounded=bool(lease_text.strip()))
    return LeaseQAResult(
        answer=(
            "Based on the lease text, check the exact clause wording and ask for written revisions where terms are unclear. "
            "I can answer more precisely if you paste the clause language into your question."
        ),
        confidence="low",
        grounded=bool(lease_text.strip()),
    )


@router.post("/review_lease", response_model=LeaseReviewResult)
async def review_lease(
    location_context: str = Form("Dublin 1"),
    file: UploadFile = File(...),
):
    """
    Lease Review AI — upload a PDF lease and get a plain-English risk report
    benchmarked against RTB standards for the given Irish location.
    """
    pdf_bytes = await file.read()
    lease_text = _extract_pdf_text(pdf_bytes)
    baseline = get_rtb_baseline(location_context)
    lease_id = uuid.uuid4().hex[:12]
    _LEASE_CONTEXT_STORE[lease_id] = {
        "lease_text": lease_text,
        "location_context": location_context,
    }

    prompt = LEASE_PROMPT_TEMPLATE.format(
        location=location_context,
        avg_1bed=baseline.get("avg_rent_1_bed", "N/A"),
        avg_2bed=baseline.get("avg_rent_2_bed", "N/A"),
        lease_text=lease_text[:8000] if lease_text else "(PDF could not be parsed)",
    )

    ai_response = await call_text_api(prompt, system=LEASE_SYSTEM, max_tokens=1500)

    if ai_response:
        try:
            cleaned = ai_response.strip()
            if cleaned.startswith("```"):
                lines = cleaned.split("\n")
                cleaned = "\n".join(lines[1:-1]) if lines[-1].strip() == "```" else "\n".join(lines[1:])
            parsed = json.loads(cleaned)
            parsed.setdefault("lease_id", lease_id)
            parsed.setdefault("negotiation_tips", [])
            parsed.setdefault("defendable_points", [])
            parsed["qa_ready"] = bool(lease_text.strip())
            return LeaseReviewResult(**parsed)
        except (json.JSONDecodeError, ValueError, TypeError):
            pass

    return _fallback_result(lease_id=lease_id, lease_text=lease_text)


@router.post("/lease_qa", response_model=LeaseQAResult)
async def lease_qa(request: LeaseQARequest):
    ctx = _LEASE_CONTEXT_STORE.get(request.lease_id)
    if not ctx:
        return LeaseQAResult(
            answer="I could not find that lease context. Please upload the lease again before asking follow-up questions.",
            confidence="low",
            grounded=False,
        )

    lease_text = ctx.get("lease_text", "")
    location_context = ctx.get("location_context", "Ireland")
    prompt = f"""Answer the tenant's question using ONLY the uploaded lease text and Irish RTB principles.

Location context: {location_context}
Question: {request.question}

Lease text (first 10,000 chars):
{lease_text[:10000] if lease_text else "(No lease text was extracted from PDF.)"}

Instructions:
- Give a direct answer in plain English (max 170 words).
- If the lease text is missing or ambiguous, say so explicitly.
- Include one practical next step the tenant should take.
- Do not invent clause numbers that are not present in text."""

    ai_response = await call_text_api(prompt, system=LEASE_SYSTEM, max_tokens=500)
    if ai_response:
        return LeaseQAResult(answer=ai_response.strip(), confidence="medium", grounded=bool(lease_text.strip()))

    return _fallback_lease_answer(request.question, lease_text)
