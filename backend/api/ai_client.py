"""
AI client for HomeBase AI.

Priority order (first available wins):
  1. Ollama  — local, no API key, completely free (default)
  2. Claude  — if ANTHROPIC_API_KEY is set
  3. Gemini  — if GEMINI_API_KEY is set
  4. None    — endpoints return their rule-based fallback responses

To use Ollama (recommended for hackathon / local dev):
  brew install ollama          # macOS
  ollama serve                 # starts the local server on :11434
  ollama pull llama3.2         # text model  (~2 GB)
  ollama pull llava            # vision model (~4 GB)
"""
import asyncio
import base64
import os

# ---------------------------------------------------------------------------
# Ollama config (no key needed)
# ---------------------------------------------------------------------------
OLLAMA_BASE_URL   = os.getenv("OLLAMA_BASE_URL",    "http://localhost:11434")
OLLAMA_TEXT_MODEL = os.getenv("OLLAMA_TEXT_MODEL",  "llama3.2")
OLLAMA_VISION_MODEL = os.getenv("OLLAMA_VISION_MODEL", "llava")

# ---------------------------------------------------------------------------
# Claude config (optional premium upgrade)
# ---------------------------------------------------------------------------
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")
CLAUDE_MODEL = "claude-sonnet-4-6"

claude_client = None
if ANTHROPIC_API_KEY:
    try:
        import anthropic
        claude_client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
    except ImportError:
        pass

# ---------------------------------------------------------------------------
# Gemini config (optional second fallback)
# ---------------------------------------------------------------------------
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

async def _ollama_text(prompt: str, system: str | None, max_tokens: int) -> str | None:
    try:
        from ollama import AsyncClient
        client = AsyncClient(host=OLLAMA_BASE_URL)
        messages: list[dict] = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})
        response = await client.chat(
            model=OLLAMA_TEXT_MODEL,
            messages=messages,
            options={"num_predict": max_tokens},
        )
        return response["message"]["content"]
    except Exception:
        return None


async def _ollama_vision(image_bytes: bytes, prompt: str) -> str | None:
    try:
        from ollama import AsyncClient
        client = AsyncClient(host=OLLAMA_BASE_URL)
        b64 = base64.standard_b64encode(image_bytes).decode("utf-8")
        response = await client.chat(
            model=OLLAMA_VISION_MODEL,
            messages=[{
                "role": "user",
                "content": prompt,
                "images": [b64],
            }],
            options={"num_predict": 1024},
        )
        return response["message"]["content"]
    except Exception:
        return None


async def _ollama_chat(messages: list[dict], system: str | None) -> str | None:
    try:
        from ollama import AsyncClient
        client = AsyncClient(host=OLLAMA_BASE_URL)
        msgs: list[dict] = []
        if system:
            msgs.append({"role": "system", "content": system})
        msgs.extend(messages)
        response = await client.chat(model=OLLAMA_TEXT_MODEL, messages=msgs)
        return response["message"]["content"]
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

async def call_vision_api(image_bytes: bytes, prompt: str, media_type: str = "image/jpeg") -> str | None:
    """
    Analyse an image.
    Tries: Ollama llava → Claude Vision → Gemini Vision → None
    """
    # 1. Ollama (no key, local)
    result = await _ollama_vision(image_bytes, prompt)
    if result:
        return result

    # 2. Claude Vision
    if claude_client:
        try:
            b64 = base64.standard_b64encode(image_bytes).decode("utf-8")
            message = claude_client.messages.create(
                model=CLAUDE_MODEL,
                max_tokens=1024,
                messages=[{
                    "role": "user",
                    "content": [
                        {"type": "image", "source": {"type": "base64", "media_type": media_type, "data": b64}},
                        {"type": "text", "text": prompt},
                    ],
                }],
            )
            return message.content[0].text
        except Exception:
            pass

    # 3. Gemini Vision
    if GEMINI_API_KEY:
        try:
            import google.generativeai as genai
            genai.configure(api_key=GEMINI_API_KEY)
            model = genai.GenerativeModel("gemini-1.5-flash")
            response = model.generate_content([{"mime_type": media_type, "data": image_bytes}, prompt])
            return response.text
        except Exception:
            pass

    return None


async def call_text_api(prompt: str, system: str | None = None, max_tokens: int = 2048) -> str | None:
    """
    Generate text.
    Tries: Ollama → Claude → Gemini → None
    """
    # 1. Ollama
    result = await _ollama_text(prompt, system, max_tokens)
    if result:
        return result

    # 2. Claude
    if claude_client:
        try:
            kwargs: dict = {
                "model": CLAUDE_MODEL,
                "max_tokens": max_tokens,
                "messages": [{"role": "user", "content": prompt}],
            }
            if system:
                kwargs["system"] = system
            message = claude_client.messages.create(**kwargs)
            return message.content[0].text
        except Exception:
            pass

    # 3. Gemini
    if GEMINI_API_KEY:
        try:
            import google.generativeai as genai
            genai.configure(api_key=GEMINI_API_KEY)
            model = genai.GenerativeModel("gemini-1.5-flash")
            full_prompt = f"{system}\n\n{prompt}" if system else prompt
            response = model.generate_content(full_prompt)
            return response.text
        except Exception:
            pass

    return None


async def call_chat_api(messages: list[dict], system: str | None = None) -> str | None:
    """
    Multi-turn chat.
    Tries: Ollama → Claude → None
    """
    # 1. Ollama
    result = await _ollama_chat(messages, system)
    if result:
        return result

    # 2. Claude
    if claude_client:
        try:
            kwargs: dict = {
                "model": CLAUDE_MODEL,
                "max_tokens": 1024,
                "messages": messages,
            }
            if system:
                kwargs["system"] = system
            message = claude_client.messages.create(**kwargs)
            return message.content[0].text
        except Exception:
            pass

    return None


# Legacy aliases
async def call_free_vision_api(image_bytes: bytes, prompt: str) -> str | None:
    return await call_vision_api(image_bytes, prompt)

async def call_free_text_api(prompt: str) -> str | None:
    return await call_text_api(prompt)
