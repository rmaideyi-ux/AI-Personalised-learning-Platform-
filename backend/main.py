"""
BUSE AI University Platform — FastAPI Backend
Groq LLM + ChromaDB RAG + Sentence Transformers
"""
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import uvicorn

from routers import chat, documents, students, quiz, essays, projects
from services.rag_service import rag_service

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s  %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting BUSE AI Platform...")
    await rag_service.initialize()
    logger.info("RAG service ready")
    yield
    logger.info("Shutting down...")

app = FastAPI(
    title="BUSE AI University Platform",
    description="Bindura University AI-powered learning system with RAG",
    version="1.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(chat.router,      prefix="/api/chat",      tags=["Chat & AI Lecturer"])
app.include_router(documents.router, prefix="/api/documents", tags=["Notes & RAG"])
app.include_router(students.router,  prefix="/api/students",  tags=["Students"])
app.include_router(quiz.router,      prefix="/api/quiz",      tags=["Quiz"])
app.include_router(essays.router,    prefix="/api/essays",    tags=["Essay Grading"])
app.include_router(projects.router,  prefix="/api/projects",  tags=["Project-Based Learning"])

@app.get("/")
async def root():
    return {"status": "ok", "service": "BUSE AI University Platform"}

@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "rag_ready": rag_service.ready,
        "chunks_indexed": rag_service.chunk_count
    }

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
