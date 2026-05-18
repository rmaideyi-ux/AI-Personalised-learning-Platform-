"""Chat & AI Lecturer endpoints"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from services.rag_service import rag_service

router = APIRouter()

class ChatRequest(BaseModel):
    message: str
    module_code: Optional[str] = None
    topic: Optional[str] = None
    chat_history: list[dict] = []
    student_context: Optional[dict] = None  # {avg_score, weak_topics, degree, year}

class ChatResponse(BaseModel):
    answer: str
    sources: list[str]
    rag_used: bool
    chunks_retrieved: int = 0
    offline: bool = False

@router.post("/", response_model=ChatResponse)
async def chat(req: ChatRequest):
    if not rag_service.ready:
        raise HTTPException(503, "RAG service not ready yet")
    result = await rag_service.generate(
        user_message=req.message,
        chat_history=req.chat_history,
        module_code=req.module_code,
        topic=req.topic,
        student_context=req.student_context,
    )
    return ChatResponse(**result)

@router.post("/tts-text")
async def get_tts_text(req: ChatRequest):
    """Return answer text cleaned for TTS (browser handles actual speech)"""
    result = await rag_service.generate(
        user_message=req.message,
        chat_history=req.chat_history,
        module_code=req.module_code,
        topic=req.topic,
        student_context=req.student_context,
    )
    return {**result, "tts_text": result["answer"][:500]}
