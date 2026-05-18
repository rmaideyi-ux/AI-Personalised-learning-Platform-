"""Student progress and assessment tracking."""
from datetime import datetime, timezone
import asyncio
import json
import os
import tempfile
from typing import Literal, Optional

from fastapi import APIRouter
from pydantic import BaseModel, Field

router = APIRouter()
DB_PATH = "./student_data.json"
_db_lock = asyncio.Lock()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_db_sync():
    if os.path.exists(DB_PATH):
        with open(DB_PATH, encoding="utf-8") as f:
            return json.load(f)
    return {}


def _save_db_sync(db):
    directory = os.path.dirname(os.path.abspath(DB_PATH)) or "."
    fd, tmp_path = tempfile.mkstemp(prefix="student_data_", suffix=".json", dir=directory)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(db, f, indent=2)
    os.replace(tmp_path, DB_PATH)


def module_progress(student: dict, module_code: str) -> dict:
    return student["progress"].setdefault(
        module_code,
        {
            "scores": [],
            "essays": [],
            "mastery": {},
            "pct": 0,
            "updated_at": now_iso(),
        },
    )


class ProgressUpdate(BaseModel):
    student_id: str = Field(..., min_length=1)
    module_code: str = Field(..., min_length=1)
    topic: Optional[str] = None
    quiz_score: Optional[float] = Field(None, ge=0, le=100)
    mastery: Optional[Literal["strong", "average", "weak"]] = None


class QuizTopicResult(BaseModel):
    student_id: str = Field(..., min_length=1)
    module_code: str = Field(..., min_length=1)
    overall_score: float = Field(..., ge=0, le=100)
    # topic → {"correct": int, "total": int}
    topic_scores: dict = {}
    selected_topic: Optional[str] = None


def _new_mastery(current: str, score_pct: float) -> str:
    """Evolve mastery one level at a time based on quiz performance."""
    if score_pct >= 75:
        return {"weak": "average", "average": "strong", "strong": "strong"}[current]
    if score_pct >= 50:
        return current  # no change on mediocre performance
    return {"strong": "average", "average": "weak", "weak": "weak"}[current]


class EssaySubmission(BaseModel):
    student_id: str = Field(..., min_length=1)
    module_code: str = Field(..., min_length=1)
    topic: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    response: str = Field(..., min_length=20)
    score: Optional[float] = Field(None, ge=0, le=100)
    feedback: Optional[str] = None


@router.get("/{student_id}")
async def get_student(student_id: str):
    async with _db_lock:
        db = await asyncio.to_thread(_load_db_sync)
    return db.get(student_id, {"student_id": student_id, "progress": {}})


@router.post("/progress")
async def update_progress(update: ProgressUpdate):
    async with _db_lock:
        db = await asyncio.to_thread(_load_db_sync)
        sid = update.student_id
        student = db.setdefault(sid, {"student_id": sid, "progress": {}, "created_at": now_iso()})
        prog = module_progress(student, update.module_code)

        if update.quiz_score is not None:
            prog["scores"].append(round(update.quiz_score, 1))
            prog["pct"] = min(100, prog.get("pct", 0) + 7)

        if update.topic and update.mastery:
            prog["mastery"][update.topic] = update.mastery
            if update.mastery == "strong":
                prog["pct"] = min(100, prog.get("pct", 0) + 3)

        prog["updated_at"] = now_iso()
        await asyncio.to_thread(_save_db_sync, db)
    return {"success": True, "progress": prog}


@router.post("/quiz-result")
async def record_quiz_result(result: QuizTopicResult):
    """Record per-topic quiz performance and update mastery levels adaptively."""
    async with _db_lock:
        db = await asyncio.to_thread(_load_db_sync)
        sid = result.student_id
        student = db.setdefault(sid, {"student_id": sid, "progress": {}, "created_at": now_iso()})
        prog = module_progress(student, result.module_code)

        prog["scores"].append(round(result.overall_score, 1))
        prog["pct"] = min(100, prog.get("pct", 0) + 7)

        updated_mastery: dict[str, str] = {}

        # Update mastery for every topic where we have per-question data
        for topic, stats in result.topic_scores.items():
            total = stats.get("total", 0)
            if total == 0:
                continue
            pct = (stats.get("correct", 0) / total) * 100
            current = prog["mastery"].get(topic, "average")
            prog["mastery"][topic] = _new_mastery(current, pct)
            updated_mastery[topic] = prog["mastery"][topic]

        # If the quiz targeted a single topic, update it from overall score too
        if result.selected_topic and result.selected_topic not in updated_mastery:
            current = prog["mastery"].get(result.selected_topic, "average")
            prog["mastery"][result.selected_topic] = _new_mastery(current, result.overall_score)
            updated_mastery[result.selected_topic] = prog["mastery"][result.selected_topic]

        prog["updated_at"] = now_iso()
        await asyncio.to_thread(_save_db_sync, db)

    weak_topics = [t for t, v in prog["mastery"].items() if v == "weak"]
    return {
        "success": True,
        "progress": prog,
        "updated_mastery": updated_mastery,
        "weak_topics": weak_topics,
    }


@router.post("/essay")
async def submit_essay(submission: EssaySubmission):
    async with _db_lock:
        db = await asyncio.to_thread(_load_db_sync)
        sid = submission.student_id
        student = db.setdefault(sid, {"student_id": sid, "progress": {}, "created_at": now_iso()})
        prog = module_progress(student, submission.module_code)

        essay = {
            "topic": submission.topic,
            "title": submission.title,
            "response": submission.response,
            "score": submission.score,
            "feedback": submission.feedback,
            "submitted_at": now_iso(),
        }
        prog["essays"].append(essay)

        if submission.score is not None:
            prog["scores"].append(round(submission.score, 1))
            prog["mastery"][submission.topic] = (
                "strong" if submission.score >= 75 else "average" if submission.score >= 50 else "weak"
            )
            prog["pct"] = min(100, prog.get("pct", 0) + 10)
        else:
            prog["pct"] = min(100, prog.get("pct", 0) + 4)

        prog["updated_at"] = now_iso()
        await asyncio.to_thread(_save_db_sync, db)
    return {"success": True, "essay": essay, "progress": prog}
