"""BUSE Project-Based Learning — project bank + streaming AI supervisor feedback"""
import logging
from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from services.rag_service import GROQ_MODEL, rag_service

router = APIRouter()
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Project bank — 1–2 projects per module with milestones
# ---------------------------------------------------------------------------
PROJECTS: dict[str, list[dict]] = {
    "BS112": [
        {
            "id": "bs112-p1",
            "title": "Environmental Impact Assessment",
            "description": (
                "Conduct a basic environmental impact assessment for a proposed "
                "small-scale development near Bindura town, applying BS112 biological concepts."
            ),
            "objectives": [
                "Identify key biological factors in a local ecosystem",
                "Apply biodiversity and food-web concepts to assess human impact",
                "Propose evidence-based mitigation strategies",
            ],
            "milestones": [
                {
                    "id": "m1", "title": "Site Selection & Background Research",
                    "marks": 20,
                    "description": (
                        "Choose a real or representative local site. Research its ecology "
                        "using BS112 concepts (ecosystems, biodiversity, food webs). "
                        "Submit a 300-word background report."
                    ),
                },
                {
                    "id": "m2", "title": "Impact Analysis Report",
                    "marks": 40,
                    "description": (
                        "Analyse potential biological impacts of a proposed development on "
                        "your site. Reference food webs, nutrient cycles, and biodiversity "
                        "concepts from the course. Submit a 500-word report."
                    ),
                },
                {
                    "id": "m3", "title": "Mitigation Plan & Reflection",
                    "marks": 40,
                    "description": (
                        "Propose evidence-based mitigation strategies and reflect on what "
                        "you learned. Include a diagram. Submit a polished 500-word report."
                    ),
                },
            ],
        }
    ],
    "CS201": [
        {
            "id": "cs201-p1",
            "title": "Student Records Management System",
            "description": (
                "Design and implement a console-based student records system for a "
                "Zimbabwean secondary school, applying CS201 programming concepts."
            ),
            "objectives": [
                "Apply structured programming: functions, loops, conditionals",
                "Implement file I/O for persistent storage",
                "Design algorithms using pseudocode before coding",
            ],
            "milestones": [
                {
                    "id": "m1", "title": "System Design & Pseudocode",
                    "marks": 20,
                    "description": (
                        "Write a design document: problem statement, data structures chosen, "
                        "pseudocode for each core operation (add, search, update, delete), "
                        "and a flowchart."
                    ),
                },
                {
                    "id": "m2", "title": "Core Implementation",
                    "marks": 50,
                    "description": (
                        "Implement add, search, update, delete, and list-all features. "
                        "Code must compile and run without errors. Submit source code with "
                        "a brief explanation of each function."
                    ),
                },
                {
                    "id": "m3", "title": "Testing & Documentation",
                    "marks": 30,
                    "description": (
                        "Submit a test report covering 10 test cases (normal, edge, and "
                        "error cases). Include a user guide. Show a working demo."
                    ),
                },
            ],
        }
    ],
    "CS202": [
        {
            "id": "cs202-p1",
            "title": "CPU Scheduling Simulator",
            "description": (
                "Design a small simulator that compares operating system CPU scheduling "
                "algorithms such as FCFS, SJF, priority scheduling, and round robin."
            ),
            "objectives": [
                "Apply process management concepts to a working simulation",
                "Compare turnaround time, waiting time, and response time",
                "Explain trade-offs between common scheduling algorithms",
            ],
            "milestones": [
                {
                    "id": "m1", "title": "Algorithm Design",
                    "marks": 25,
                    "description": (
                        "Define your process data structure and write pseudocode for at "
                        "least three CPU scheduling algorithms. Explain the metrics you "
                        "will calculate."
                    ),
                },
                {
                    "id": "m2", "title": "Simulator Implementation",
                    "marks": 40,
                    "description": (
                        "Implement the scheduler simulator. It should accept a list of "
                        "processes and produce waiting time, turnaround time, response time, "
                        "and a simple schedule trace."
                    ),
                },
                {
                    "id": "m3", "title": "Testing & Comparison Report",
                    "marks": 35,
                    "description": (
                        "Test the simulator with at least 5 process sets. Compare the "
                        "algorithms and explain which performs best under different workloads."
                    ),
                },
            ],
        }
    ],
    "EC201": [
        {
            "id": "ec201-p1",
            "title": "Zimbabwe Informal Market Analysis",
            "description": (
                "Analyse supply-and-demand dynamics in a local Zimbabwean informal market "
                "(e.g., Mbare Musika or Bindura market), applying EC201 microeconomic theory."
            ),
            "objectives": [
                "Apply demand, supply, and elasticity theory to a real market",
                "Collect and interpret simple price/quantity data",
                "Propose policy recommendations grounded in EC201 concepts",
            ],
            "milestones": [
                {
                    "id": "m1", "title": "Market Selection & Data Plan",
                    "marks": 20,
                    "description": (
                        "Identify the market and 5 goods to track. Design a simple data "
                        "collection sheet. Justify your choice using demand/supply theory."
                    ),
                },
                {
                    "id": "m2", "title": "Data Analysis & Market Report",
                    "marks": 45,
                    "description": (
                        "Collect price/quantity data over at least 2 weeks. Plot "
                        "demand/supply curves. Identify equilibrium, shortages, or surpluses. "
                        "Apply elasticity concepts."
                    ),
                },
                {
                    "id": "m3", "title": "Policy Brief",
                    "marks": 35,
                    "description": (
                        "Write a 600-word policy brief recommending market interventions. "
                        "Reference EC201 concepts: elasticity, market failures, and price "
                        "controls as practised in Zimbabwe."
                    ),
                },
            ],
        }
    ],
}

DEFAULT_PROJECT = {
    "id": "default-p1",
    "title": "Course Research & Application Project",
    "description": (
        "Conduct an in-depth investigation into a key topic from this module and "
        "present findings that connect theory to a real Zimbabwean context."
    ),
    "objectives": [
        "Demonstrate understanding of core course concepts",
        "Apply theoretical knowledge to a practical local scenario",
        "Develop academic research and presentation skills",
    ],
    "milestones": [
        {
            "id": "m1", "title": "Topic Proposal & Literature Review",
            "marks": 25,
            "description": (
                "Choose a topic from the course outline. Submit a 300-word proposal "
                "and review at least 3 sources, connecting them to course concepts."
            ),
        },
        {
            "id": "m2", "title": "Research & Analysis",
            "marks": 45,
            "description": (
                "Conduct your investigation. Apply module concepts to analyse your "
                "findings. Submit a 600-word analytical report with Zimbabwean examples."
            ),
        },
        {
            "id": "m3", "title": "Final Report & Reflection",
            "marks": 30,
            "description": (
                "Submit a polished final report (800–1000 words) with a personal "
                "reflection on what you learned and how it connects to your degree."
            ),
        },
    ],
}

PROJECT_ENABLED_CODES = {
    "CS101", "CS103", "CS201", "CS202", "CS203", "CS204", "CS205", "CS206", "CS301", "CS302"
}

# ---------------------------------------------------------------------------
# AI feedback prompt
# ---------------------------------------------------------------------------
FEEDBACK_PROMPT = """You are a BUSE project supervisor giving milestone feedback.

Module: {module_code}
Project: {project_title}
Milestone: {milestone_title} ({milestone_marks} marks total)
Milestone task: {milestone_desc}

Student submission:
---
{submission}
---

Provide feedback in EXACTLY this format:

## MILESTONE MARK
[score]/{milestone_marks}

## WHAT YOU DID WELL
• [specific strength referencing the submission]
• [specific strength referencing the submission]

## GAPS & HOW TO FIX THEM
• [gap 1] → [concrete fix with example]
• [gap 2] → [concrete fix with example]

## NEXT MILESTONE ADVICE
[2–3 sentences preparing the student for the next milestone and what to prioritise]

## SUPERVISOR NOTE
[1 encouraging sentence personalised to this student's work]"""


# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------
class FeedbackRequest(BaseModel):
    module_code: str
    project_id: str
    milestone_id: str
    submission: str
    student_id: str = "student"


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@router.get("/")
async def list_projects(module_code: str = ""):
    code = module_code.upper()
    if code not in PROJECT_ENABLED_CODES:
        return {
            "projects": [],
            "module_code": code,
            "project_required": False,
            "message": "Projects are not required for this module.",
        }
    projects = PROJECTS.get(code, [DEFAULT_PROJECT])
    return {"projects": projects, "module_code": code, "project_required": True}


@router.post("/feedback")
async def project_feedback(req: FeedbackRequest):
    code = req.module_code.upper()
    if code not in PROJECT_ENABLED_CODES:
        async def stream_not_required():
            yield "Projects are not required for this module."
        return StreamingResponse(stream_not_required(), media_type="text/plain; charset=utf-8")
    all_projects = PROJECTS.get(code, [DEFAULT_PROJECT])
    project = next((p for p in all_projects if p["id"] == req.project_id), DEFAULT_PROJECT)
    milestone = next(
        (m for m in project["milestones"] if m["id"] == req.milestone_id),
        project["milestones"][0],
    )

    prompt = FEEDBACK_PROMPT.format(
        module_code=code,
        project_title=project["title"],
        milestone_title=milestone["title"],
        milestone_marks=milestone["marks"],
        milestone_desc=milestone["description"],
        submission=req.submission[:4000],
    )

    async def stream():
        try:
            client = rag_service.groq_client
            if not client:
                yield "AI supervisor is currently offline. Please ensure the backend has a valid GROQ_API_KEY."
                return
            response = client.chat.completions.create(
                model=GROQ_MODEL,
                messages=[{"role": "user", "content": prompt}],
                max_tokens=1000,
                temperature=0.3,
                stream=True,
            )
            for chunk in response:
                delta = chunk.choices[0].delta.content or ""
                if delta:
                    yield delta
        except Exception as exc:
            logger.error("Project feedback stream error: %s", exc)
            yield f"\n\n[Feedback error: {exc}]"

    return StreamingResponse(stream(), media_type="text/plain; charset=utf-8")
