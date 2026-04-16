import asyncio
from fastapi import APIRouter
from sse_starlette.sse import EventSourceResponse

router = APIRouter()

async def mock_streaming_generator():
    """
    A generator that yields mocked AI response tokens.
    """
    tokens = ["This ", "is ", "the ", "lease ", "review ", "AI ", "processing ", "your ", "document..."]
    for token in tokens:
        await asyncio.sleep(0.3)
        yield {"data": token}

@router.get("/stream_ai_response")
async def stream_ai_response():
    """
    Streaming endpoint used for demo polish (AI typing effects).
    """
    return EventSourceResponse(mock_streaming_generator())
