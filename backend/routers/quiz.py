"""Quiz router — static bank + AI-generated questions from RAG"""
import json
import logging
import random
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from services.rag_service import GROQ_MODEL, rag_service

router = APIRouter()
logger = logging.getLogger(__name__)

QUIZ_BANK = {
    "BS112": [
        {"q":"Which idea best describes the marketing concept?","opts":["Producing as much as possible","Selling aggressively to every customer","Identifying customer needs and satisfying them profitably","Setting prices only by copying competitors"],"ans":2,"exp":"The marketing concept starts with customer needs, then coordinates the organisation to satisfy those needs profitably."},
        {"q":"A SWOT analysis examines:","opts":["Suppliers, workers, owners, taxes","Strengths, weaknesses, opportunities, and threats","Sales, wages, output, and transport","Segmentation, warranty, operations, and turnover"],"ans":1,"exp":"SWOT links internal strengths and weaknesses with external opportunities and threats."},
        {"q":"Porter's five forces are mainly used to analyse:","opts":["Industry competition","Employee motivation","Accounting records","Lecture attendance"],"ans":0,"exp":"Porter's model helps a firm understand competitive pressure from rivals, entrants, substitutes, buyers, and suppliers."},
        {"q":"Market research differs from marketing research because market research focuses more narrowly on:","opts":["The whole marketing system","A specific market and its customers","Factory equipment","Internal payroll"],"ans":1,"exp":"Market research studies a particular market, while marketing research can cover broader marketing decisions and systems."},
        {"q":"Environmental scanning helps a Zimbabwean enterprise mainly by:","opts":["Avoiding all competition","Predicting every event perfectly","Monitoring changes that may create risks or opportunities","Replacing customer feedback"],"ans":2,"exp":"Scanning helps managers notice economic, social, technological, legal, and competitive changes early enough to respond."},
    ],
    "CS201": [
        {"q":"What is the time complexity of binary search?","opts":["O(n)","O(log n)","O(n²)","O(1)"],"ans":1,"exp":"Binary search halves the search space each step, giving O(log n). Requires a sorted array."},
        {"q":"Which algorithm uses divide-and-conquer to achieve O(n log n) always?","opts":["Bubble Sort","Quick Sort","Merge Sort","Insertion Sort"],"ans":2,"exp":"Merge Sort always splits into halves and merges — guaranteed O(n log n) best, worst, and average case."},
        {"q":"What data structure does BFS use?","opts":["Stack","Queue","Tree","Heap"],"ans":1,"exp":"BFS uses a Queue (FIFO) to visit nodes level by level. Think of it as exploring neighbours before going deeper."},
        {"q":"Dynamic Programming avoids recomputation by:","opts":["Using recursion only","Memoisation / tabulation","Random sampling","Greedy selection"],"ans":1,"exp":"DP stores results of subproblems (memoisation or tabulation) so they're computed only once. Classic example: Fibonacci."},
        {"q":"A balanced BST gives search time of:","opts":["O(1)","O(log n)","O(n)","O(n²)"],"ans":1,"exp":"In a balanced BST (e.g. AVL, Red-Black), height is O(log n) so search, insert, delete are all O(log n)."},
    ],
    "CS202": [
        {"q":"Which scheduling algorithm can cause starvation?","opts":["Round Robin","First Come First Serve","Priority Scheduling","Multilevel Queue"],"ans":2,"exp":"Priority Scheduling can starve low-priority processes if high-priority jobs keep arriving. Ageing is the common fix."},
        {"q":"Paging solves which memory problem?","opts":["Thrashing","External fragmentation","Cache misses","Race conditions"],"ans":1,"exp":"Paging eliminates external fragmentation by dividing memory into fixed-size frames — any free frame can hold any page."},
        {"q":"A deadlock requires all of: mutual exclusion, hold and wait, no preemption, and:","opts":["Priority inversion","Circular wait","Starvation","Segmentation fault"],"ans":1,"exp":"The four Coffman conditions for deadlock: mutual exclusion, hold-and-wait, no preemption, and circular wait."},
    ],
    "EC201": [
        {"q":"If Econet raises airtime price by 10% and revenue rises, demand is:","opts":["Elastic (PED > 1)","Inelastic (PED < 1)","Unit elastic","Perfectly elastic"],"ans":1,"exp":"Revenue rises when price rises only if demand is inelastic (PED < 1) — consumers don't reduce quantity much."},
        {"q":"A leftward shift of the supply curve means:","opts":["Supply increased","Supply decreased","Price fell","Demand fell"],"ans":1,"exp":"Leftward shift = decrease in supply. Could be caused by higher input costs, e.g. ZESA tariff increases raising production costs."},
        {"q":"Consumer surplus represents:","opts":["Producer profit","Government revenue","Benefit above price paid","Total expenditure"],"ans":2,"exp":"Consumer surplus = willingness to pay minus actual price paid. It's the extra benefit consumers gain from market transactions."},
        {"q":"In a perfectly competitive market, firms are price:","opts":["Makers","Takers","Negotiators","Setters"],"ans":1,"exp":"In perfect competition, firms are price takers — they accept the market price. No single firm has pricing power."},
    ],
    "default": [
        {"q":"What does RAG stand for?","opts":["Random Access Generation","Retrieval-Augmented Generation","Recursive Algorithm Graph","Real-time AI Guidance"],"ans":1,"exp":"RAG (Retrieval-Augmented Generation) combines document retrieval with AI generation for grounded, accurate answers."},
        {"q":"Which approach best describes active learning?","opts":["Watching lectures passively","Memorising notes","Engaging through questions and practice","Reading textbooks only"],"ans":2,"exp":"Active learning involves engaging with material — asking questions, solving problems, and applying knowledge to new contexts."},
    ]
}

class QuizRequest(BaseModel):
    module_code: Optional[str] = None
    count: int = 4
    use_ai: bool = False   # generate questions from RAG context

class AIQuizRequest(BaseModel):
    module_code: str
    topic: Optional[str] = None
    count: int = 4
    difficulty: str = "mixed"   # easy | medium | hard | mixed
    weak_topics: list[str] = []  # student's current weak topics — biases generation

@router.get("/{module_code}")
async def get_quiz(module_code: str, count: int = 4):
    bank = QUIZ_BANK.get(module_code, QUIZ_BANK["default"])
    questions = random.sample(bank, min(count, len(bank)))
    return {"module": module_code, "questions": questions, "source": "static"}

@router.post("/generate")
async def generate_ai_quiz(req: AIQuizRequest):
    """Generate quiz questions grounded in indexed course notes via RAG + Groq."""
    import asyncio

    if not rag_service.ready:
        raise HTTPException(503, "RAG service not ready")

    # Retrieve the most relevant course-note chunks for this topic/module
    topic_str = req.topic or req.module_code
    retrieved = await rag_service.retrieve(topic_str, req.module_code, top_k=6)

    if not retrieved or not rag_service.groq_client:
        bank = QUIZ_BANK.get(req.module_code, QUIZ_BANK["default"])
        return {
            "module": req.module_code,
            "questions": random.sample(bank, min(req.count, len(bank))),
            "source": "static",
        }

    # If student has weak topics, also retrieve content specifically for those
    if req.weak_topics:
        weak_query = " ".join(req.weak_topics[:3])
        weak_chunks = await rag_service.retrieve(weak_query, req.module_code, top_k=3)
        all_chunks = retrieved + [c for c in weak_chunks if c not in retrieved]
    else:
        all_chunks = retrieved

    context = "\n\n---\n\n".join(c["text"] for c in all_chunks[:5])
    difficulty_note = {
        "easy":   "Questions should test basic recall of key terms and definitions.",
        "medium": "Questions should test understanding and application of concepts.",
        "hard":   "Questions should require analysis, comparison, or evaluation.",
        "mixed":  "Mix difficulty: include recall, application, and analysis questions.",
    }.get(req.difficulty, "Mix difficulty levels.")

    weak_instruction = ""
    if req.weak_topics:
        weak_list = ", ".join(req.weak_topics[:5])
        n_weak = min(req.count - 1, max(1, len(req.weak_topics)))
        weak_instruction = (
            f"\nADAPTIVE NOTE: The student is currently WEAK on these topics: {weak_list}. "
            f"Ensure at least {n_weak} of the {req.count} questions specifically target one of these weak topics "
            f"to help the student improve. Tag such questions with the relevant weak topic name in the 'topic' field."
        )

    prompt = f"""You are a BUSE (Bindura University of Science Education) lecturer creating a quiz from actual course lecture notes.

Module: {req.module_code}
Topic focus: {topic_str}
Difficulty: {difficulty_note}{weak_instruction}

COURSE NOTES (use these as the SOLE source — every question must come directly from this content):
{context}

Generate exactly {req.count} multiple-choice questions.
Rules:
- Every question MUST be answerable from the notes above
- Include a "source_hint" field: a 5-10 word phrase from the notes that supports the correct answer
- Include a "topic" field: the specific topic or concept this question tests (1-4 words)
- Distractors must be plausible but clearly wrong given the notes
- Return ONLY valid JSON — a list of objects. No markdown, no preamble.

Required JSON keys per question: q, opts (list of 4 strings), ans (0-indexed int), exp (explanation), source_hint (string), topic (string)

Example:
[{{"q":"What is X?","opts":["A","B","C","D"],"ans":0,"exp":"Because...","source_hint":"X is defined as...","topic":"Topic Name"}}]
"""

    try:
        response = await asyncio.get_event_loop().run_in_executor(
            None,
            lambda: rag_service.groq_client.chat.completions.create(
                model=GROQ_MODEL,
                messages=[{"role": "user", "content": prompt}],
                max_tokens=1200,
                temperature=0.4,
            ),
        )
    except Exception as exc:
        logger.error("Groq quiz generation failed: %s", exc)
        bank = QUIZ_BANK.get(req.module_code, QUIZ_BANK["default"])
        return {
            "module": req.module_code,
            "questions": random.sample(bank, min(req.count, len(bank))),
            "source": "static_fallback",
        }

    raw = response.choices[0].message.content.strip()
    # Strip any accidental markdown fences
    raw = raw.replace("```json", "").replace("```", "").strip()
    # Sometimes the model wraps output in an outer key — try to extract list
    if raw.startswith("{"):
        try:
            wrapper = json.loads(raw)
            raw = json.dumps(next(v for v in wrapper.values() if isinstance(v, list)))
        except Exception:
            pass

    try:
        questions = json.loads(raw)
        if not isinstance(questions, list) or not questions:
            raise ValueError("Empty or non-list response")
        return {"module": req.module_code, "questions": questions, "source": "ai_generated"}
    except (json.JSONDecodeError, ValueError) as exc:
        logger.warning("AI quiz parse failed for %s (%s). Raw: %.200s", req.module_code, exc, raw)
        bank = QUIZ_BANK.get(req.module_code, QUIZ_BANK["default"])
        return {
            "module": req.module_code,
            "questions": random.sample(bank, min(req.count, len(bank))),
            "source": "static_fallback",
        }
