"""BUSE Essay Grading — streaming rubric-based marker"""
import logging
from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from services.rag_service import GROQ_MODEL, rag_service

router = APIRouter()
logger = logging.getLogger(__name__)

GRADE_PROMPT = """You are a BUSE (Bindura University of Science Education, Zimbabwe) academic examiner marking a {module_code} essay.

Topic: "{topic}"

Marking rubric:
- Content & Knowledge: /40  (accuracy, depth, correct use of module concepts)
- Analysis & Argument:  /25  (critical thinking, evidence, logical flow)
- Structure & Organisation: /20  (intro, body, conclusion, clear paragraphing)
- Language & Expression: /15  (clarity, grammar, academic tone)

Student essay:
---
{essay}
---

Return your marking in EXACTLY this format (no extra text before or after):

## MARKS BREAKDOWN
- Content & Knowledge: [0-40]/40 — [one sentence justification]
- Analysis & Argument: [0-25]/25 — [one sentence justification]
- Structure & Organisation: [0-20]/20 — [one sentence justification]
- Language & Expression: [0-15]/15 — [one sentence justification]
- **TOTAL: [sum]/100**

## OVERALL VERDICT
[2 sentences: grade classification (Distinction/Merit/Pass/Fail) and key message to student]

## STRENGTHS
• [specific strength referencing the essay text]
• [specific strength referencing the essay text]
• [specific strength referencing the essay text]

## NEEDS IMPROVEMENT
• [specific gap with actionable advice]
• [specific gap with actionable advice]

## EXAMINER RECOMMENDATION
[2–3 sentences: concrete steps the student should take to raise the mark by at least 10 points]"""


class GradeRequest(BaseModel):
    essay_text: str
    topic: str
    module_code: str


@router.post("/grade")
async def grade_essay(req: GradeRequest):
    prompt = GRADE_PROMPT.format(
        module_code=req.module_code.upper(),
        topic=req.topic,
        essay=req.essay_text[:5000],
    )

    async def stream():
        try:
            client = rag_service.groq_client
            if not client:
                yield "AI grader is currently offline. Please ensure the backend has a valid GROQ_API_KEY."
                return
            response = client.chat.completions.create(
                model=GROQ_MODEL,
                messages=[{"role": "user", "content": prompt}],
                max_tokens=1400,
                temperature=0.2,
                stream=True,
            )
            for chunk in response:
                delta = chunk.choices[0].delta.content or ""
                if delta:
                    yield delta
        except Exception as exc:
            logger.error("Essay grading stream error: %s", exc)
            yield f"\n\n[Grading error: {exc}]"

    return StreamingResponse(stream(), media_type="text/plain; charset=utf-8")
