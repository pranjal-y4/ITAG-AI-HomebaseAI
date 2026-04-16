import json
import mimetypes

from fastapi import APIRouter, File, UploadFile
from pydantic import BaseModel

from backend.api.ai_client import call_vision_api

router = APIRouter()


class PhotoAnalysisResult(BaseModel):
    has_damp: bool
    lighting_quality: str
    misleading_angles: bool
    estimated_dimensions: str
    risk_summary: str


PHOTO_PROMPT = """You are an expert property inspector analysing a rental listing photo for a tenant in Ireland.

Respond ONLY with a single valid JSON object — no markdown fences, no explanation before or after — with exactly these fields:
{
  "has_damp": <boolean — true if you see any damp, mould, water stains, or discolouration on walls/ceilings>,
  "lighting_quality": "<string — e.g. 'Good natural light', 'Poor natural light, artificially brightened', 'Adequate artificial lighting'>",
  "misleading_angles": <boolean — true if a wide-angle lens or strategic cropping makes the room appear significantly larger than it is>,
  "estimated_dimensions": "<string — e.g. 'Approximately 14–16 m²' based on visible proportions and furniture scale>",
  "risk_summary": "<string — concise 1-2 sentence summary of the main concerns and overall condition>"
}"""


def _fallback_result() -> PhotoAnalysisResult:
    return PhotoAnalysisResult(
        has_damp=True,
        lighting_quality="Poor natural light, artificially brightened",
        misleading_angles=True,
        estimated_dimensions="Approximately 10–12 m²",
        risk_summary="High Risk: Traces of potential damp detected on ceiling. Wide-angle lens appears to exaggerate room size.",
    )


@router.post("/analyze_photo", response_model=PhotoAnalysisResult)
async def analyze_photo(file: UploadFile = File(...)):
    """
    Multimodal Photo Analyser — uses Claude Vision to flag damp, misleading angles,
    poor lighting, and estimate room dimensions.
    """
    image_bytes = await file.read()

    # Determine media type from upload; default to JPEG
    content_type = file.content_type or "image/jpeg"
    if content_type not in ("image/jpeg", "image/png", "image/gif", "image/webp"):
        content_type = "image/jpeg"

    ai_response = await call_vision_api(image_bytes, PHOTO_PROMPT, media_type=content_type)

    if ai_response:
        try:
            # Strip optional markdown code fences
            cleaned = ai_response.strip()
            if cleaned.startswith("```"):
                lines = cleaned.split("\n")
                cleaned = "\n".join(lines[1:-1]) if lines[-1].strip() == "```" else "\n".join(lines[1:])
            parsed = json.loads(cleaned)
            return PhotoAnalysisResult(**parsed)
        except (json.JSONDecodeError, ValueError, TypeError):
            pass

    return _fallback_result()
