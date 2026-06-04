"""
RAG Service — ChromaDB vector store + sentence-transformers embeddings + Groq generation
Handles: document ingestion, chunking, embedding, retrieval, generation
"""
import os
import re
import uuid
import asyncio
import hashlib
import math
from pathlib import Path
from typing import Optional

import logging
import chromadb
from chromadb.config import Settings
from sentence_transformers import SentenceTransformer
from groq import Groq
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
EMBED_MODEL   = os.getenv("EMBED_MODEL", "all-MiniLM-L6-v2")   # tiny, fast, offline-capable
GROQ_MODEL    = os.getenv("GROQ_MODEL",  "llama-3.1-8b-instant")
CHROMA_PATH   = os.getenv("CHROMA_PATH", "./chroma_db")
CHUNK_SIZE    = int(os.getenv("CHUNK_SIZE", "400"))
CHUNK_OVERLAP = int(os.getenv("CHUNK_OVERLAP", "80"))
COURSE_MATERIALS_PATH = Path(os.getenv("COURSE_MATERIALS_PATH", "./course_materials"))


class HashingEmbedder:
    """Small offline fallback when sentence-transformers cannot load."""

    def __init__(self, dimensions: int = 384):
        self.dimensions = dimensions

    def encode(self, texts):
        vectors = []
        for text in texts:
            vector = [0.0] * self.dimensions
            for token in re.findall(r"[a-z0-9]+", text.lower()):
                digest = hashlib.md5(token.encode("utf-8")).digest()
                index = int.from_bytes(digest[:4], "little") % self.dimensions
                sign = 1.0 if digest[4] % 2 == 0 else -1.0
                vector[index] += sign
            norm = math.sqrt(sum(v * v for v in vector)) or 1.0
            vectors.append([v / norm for v in vector])
        return vectors


def as_list_embeddings(encoded):
    return encoded.tolist() if hasattr(encoded, "tolist") else encoded

ZIMBABWE_CONTEXT = """
You are an AI lecturer at Bindura University of Science Education (BUSE) in Zimbabwe.
Always use Zimbabwe-specific examples where relevant:
- Econet Wireless (telecoms, largest mobile network)
- CBZ Bank, NMB Bank, Steward Bank (finance)
- OK Zimbabwe, Pick n Pay, Spar (retail)
- ZESA Holdings (electricity utility)
- ZBC (state broadcaster)
- Mbare Musika (informal market, price discovery)
- NetOne, Telecel (competing mobile networks)
- Innscor Africa (conglomerate)
- ZINARA (roads authority)
"""

MODULE_CONTEXTS = {
    "BS112": "Principles of Marketing 1 - marketing concept, marketing environment, SWOT, market research, consumer behaviour, demand forecasting, and Porter five forces",
    "CS201": "Algorithms & Data Structures — Big-O, sorting, trees, graphs, dynamic programming",
    "CS202": "Operating Systems — processes, memory, file systems, deadlocks, scheduling",
    "CS203": "Computer Networks — OSI, TCP/IP, routing, security, protocols",
    "CS204": "Software Engineering — SDLC, Agile, UML, testing",
    "CS205": "Database Systems — relational model, SQL, normalisation, transactions",
    "CS301": "Artificial Intelligence — search, ML, neural networks, NLP",
    "EC201": "Microeconomics — demand & supply, elasticity, market structures",
    "EC202": "Macroeconomics — GDP, inflation, monetary policy, fiscal policy",
    "EC204": "Development Economics — poverty, Zimbabwe economy, trade, structural transformation",
    "BIO201": "Cell Biology — cell structure, mitosis, protein synthesis",
    "BIO202": "Genetics — Mendelian genetics, DNA, gene expression",
    "MAT201": "Real Analysis — limits, continuity, differentiation, integration",
    "MAT202": "Linear Algebra — vectors, matrices, eigenvalues",
}


class RAGService:
    def __init__(self):
        self.ready = False
        self.embedder: Optional[SentenceTransformer] = None
        self.chroma_client = None
        self.collection = None
        self.groq_client: Optional[Groq] = None
        self._chunk_count = 0

    async def initialize(self):
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(None, self._sync_init)

    def _sync_init(self):
        logger.info("Loading embedding model: %s", EMBED_MODEL)
        try:
            self.embedder = SentenceTransformer(EMBED_MODEL)
        except Exception as exc:
            logger.warning("Could not load %s: %s — falling back to hashing embeddings", EMBED_MODEL, exc)
            self.embedder = HashingEmbedder()

        logger.info("Connecting to ChromaDB at %s", CHROMA_PATH)
        self.chroma_client = chromadb.PersistentClient(
            path=CHROMA_PATH,
            settings=Settings(anonymized_telemetry=False)
        )
        self.collection = self.chroma_client.get_or_create_collection(
            name="buse_notes",
            metadata={"hnsw:space": "cosine"}
        )
        self._chunk_count = self.collection.count()
        self._sync_ingest_course_materials()

        if GROQ_API_KEY:
            self.groq_client = Groq(api_key=GROQ_API_KEY)
            logger.info("Groq client ready (model: %s)", GROQ_MODEL)
        else:
            logger.warning("GROQ_API_KEY not set — AI generation disabled, RAG retrieval still works")

        self.ready = True

    @property
    def chunk_count(self):
        if self.collection:
            try:
                return self.collection.count()
            except Exception:
                pass
        return self._chunk_count

    # ─── Chunking ───────────────────────────────────────────────────────────
    def chunk_text(self, text: str) -> list[str]:
        words = text.split()
        chunks, i = [], 0
        while i < len(words):
            chunk = " ".join(words[i:i + CHUNK_SIZE])
            if len(chunk.strip()) > 60:
                chunks.append(chunk.strip())
            i += CHUNK_SIZE - CHUNK_OVERLAP
        return chunks

    def _source_exists(self, source: str) -> bool:
        try:
            existing = self.collection.get(where={"source": source}, limit=1)
            return bool(existing.get("ids"))
        except Exception:
            return False

    def _sync_ingest_chunks(self, text: str, filename: str, module_code: str, topic: str = "") -> int:
        chunks = self.chunk_text(text)
        if not chunks:
            return 0

        embeddings = as_list_embeddings(self.embedder.encode(chunks))
        ids = [str(uuid.uuid4()) for _ in chunks]
        metadatas = [
            {"source": filename, "module": module_code, "topic": topic, "chunk_index": i}
            for i, _ in enumerate(chunks)
        ]
        self.collection.add(documents=chunks, embeddings=embeddings, ids=ids, metadatas=metadatas)
        self._chunk_count = self.collection.count()
        return len(chunks)

    def _sync_ingest_course_materials(self):
        if not COURSE_MATERIALS_PATH.exists():
            return

        created = 0
        for course_dir in COURSE_MATERIALS_PATH.iterdir():
            if not course_dir.is_dir():
                continue
            module_code = course_dir.name.upper()
            for text_file in course_dir.glob("*.txt"):
                source = f"{module_code}/{text_file.name}"
                if self._source_exists(source):
                    continue
                text = text_file.read_text(encoding="utf-8", errors="replace")
                created += self._sync_ingest_chunks(text, source, module_code)

        if created:
            logger.info("Indexed %d course-material chunks from %s", created, COURSE_MATERIALS_PATH)

    # ─── Ingestion ──────────────────────────────────────────────────────────
    async def ingest_document(
        self,
        text: str,
        filename: str,
        module_code: Optional[str] = None,
        topic: Optional[str] = None,
    ) -> dict:
        if not self.ready:
            raise RuntimeError("RAG service not initialised")

        chunks = self.chunk_text(text)
        if not chunks:
            return {"chunks": 0, "filename": filename}

        loop = asyncio.get_event_loop()
        chunks_created = await loop.run_in_executor(
            None,
            lambda: self._sync_ingest_chunks(text, filename, module_code or "general", topic or ""),
        )

        return {"chunks": chunks_created, "filename": filename, "module": module_code}

    # ─── Retrieval ──────────────────────────────────────────────────────────
    async def retrieve(
        self,
        query: str,
        module_code: Optional[str] = None,
        top_k: int = 5,
    ) -> list[dict]:
        if not self.ready or self.collection.count() == 0:
            return []

        loop = asyncio.get_event_loop()
        q_embed = await loop.run_in_executor(None, lambda: as_list_embeddings(self.embedder.encode([query])))

        where = {"module": module_code} if module_code else None

        try:
            results = self.collection.query(
                query_embeddings=q_embed,
                n_results=min(top_k, self.collection.count()),
                where=where,
                include=["documents", "metadatas", "distances"]
            )
        except Exception as exc:
            logger.warning("Filtered retrieval failed (%s), retrying without filter", exc)
            results = self.collection.query(
                query_embeddings=q_embed,
                n_results=min(top_k, self.collection.count()),
                include=["documents", "metadatas", "distances"]
            )

        chunks = []
        for doc, meta, dist in zip(
            results["documents"][0],
            results["metadatas"][0],
            results["distances"][0]
        ):
            chunks.append({
                "text": doc,
                "source": meta.get("source", ""),
                "module": meta.get("module", ""),
                "topic": meta.get("topic", ""),
                "score": round(1 - dist, 3)   # cosine: 1=identical
            })
        return chunks

    # ─── Generation ─────────────────────────────────────────────────────────
    async def generate(
        self,
        user_message: str,
        chat_history: list[dict],
        module_code: Optional[str] = None,
        topic: Optional[str] = None,
        student_context: Optional[dict] = None,
    ) -> dict:
        """
        Full RAG pipeline:
          1. Retrieve relevant chunks
          2. Build grounded system prompt
          3. Call Groq llama3-70b
          4. Return answer + sources
        """
        # 1. Retrieve
        retrieved = await self.retrieve(user_message, module_code, top_k=5)
        has_context = len(retrieved) > 0

        # 2. Build system prompt
        mod_ctx = MODULE_CONTEXTS.get(module_code or "", "university-level subject")
        adapt   = self._adapt_note(student_context)

        rag_block = ""
        if has_context:
            sections = "\n\n---\n\n".join(
                f"[Source: {c['source']} | Relevance: {c['score']}]\n{c['text']}"
                for c in retrieved
            )
            rag_block = f"""
== LECTURE NOTES (your PRIMARY knowledge source) ==
{sections}
== END LECTURE NOTES ==

Base your answer on the lecture notes above. Reference them explicitly.
If the notes don't cover the question, say so and supplement with general knowledge.
"""

        system = f"""You are an expert AI lecturer at Bindura University of Science Education (BUSE), Zimbabwe.
Current module: {module_code or 'General'} — {mod_ctx}
{f'Current topic: {topic}' if topic else ''}
{ZIMBABWE_CONTEXT}
{rag_block}
Teaching style: {adapt}
Rules:
- Teach clearly and interactively, like a real lecturer speaking aloud.
- Follow any section headings or output structure requested by the app exactly.
- Do not merely read or copy lecture notes. Explain, connect ideas, add examples, and teach creatively from the transcript.
- Use plain text formatting. Avoid heavy markdown such as ## headings or **bold**.
- Keep short classroom answers concise, but allow full structured lessons, summaries, mock exams, and marking guides when requested.
- End ordinary teaching answers with a question to check the student's understanding.
- If weak topics are listed, focus your explanation there.
"""

        if not self.groq_client:
            if has_context:
                fallback = self._offline_lesson(topic or user_message, module_code, retrieved)
            else:
                fallback = (
                    "This course is not indexed yet. Ask the lecturer or admin to add official course materials "
                    "to the platform library. Students do not need to upload notes."
                )
            return {
                "answer": fallback,
                "sources": list({c["source"] for c in retrieved}) if has_context else [],
                "rag_used": has_context,
                "chunks_retrieved": len(retrieved),
                "offline": True,
            }

        # 3. Call Groq
        messages = [{"role": "system", "content": system}]
        for h in chat_history[-8:]:
            messages.append({"role": h["role"], "content": h["content"]})
        messages.append({"role": "user", "content": user_message})

        try:
            response = await asyncio.get_event_loop().run_in_executor(
                None,
                lambda: self.groq_client.chat.completions.create(
                    model=GROQ_MODEL,
                    messages=messages,
                    max_tokens=1800,
                    temperature=0.7,
                )
            )
        except Exception as exc:
            logger.error("Groq generation failed: %s", exc)
            fallback = (
                self._offline_lesson(topic or user_message, module_code, retrieved)
                if has_context
                else "The AI model is unavailable right now, and this course has no indexed lecturer materials yet."
            )
            return {
                "answer": fallback,
                "sources": list({c["source"] for c in retrieved}) if has_context else [],
                "rag_used": has_context,
                "chunks_retrieved": len(retrieved),
                "offline": True,
            }

        answer  = response.choices[0].message.content
        sources = list({c["source"] for c in retrieved}) if has_context else []

        return {
            "answer": answer,
            "sources": sources,
            "rag_used": has_context,
            "chunks_retrieved": len(retrieved),
            "offline": False
        }

    def _adapt_note(self, ctx: Optional[dict]) -> str:
        if not ctx:
            return "Balanced — clear explanations with examples."
        score = ctx.get("avg_score", 60)
        weak  = ctx.get("weak_topics", [])
        base  = (
            "Struggling student — simplify explanations, use more analogies and step-by-step examples."
            if score < 50 else
            "Advanced student — go deeper, skip basics, introduce challenging extensions."
            if score > 75 else
            "Average student — teach at a clear, structured pace."
        )
        if weak:
            base += f" Student is weak in: {', '.join(weak)}. Focus on these."
        return base

    def _offline_lesson(self, topic: str, module_code: Optional[str], chunks: list[dict]) -> str:
        course = module_code or "this course"
        source_text = " ".join(c["text"] for c in chunks[:3])
        sentences = re.split(r"(?<=[.!?])\s+", source_text)
        useful = [s.strip() for s in sentences if len(s.strip()) > 35][:8]
        summary = " ".join(useful) if useful else source_text[:900]
        return (
            f"Lesson: {topic}\n\n"
            f"You are studying {course}. This lesson is drawn from the lecturer's course materials.\n\n"
            f"{summary}\n\n"
            "Study task: write the main definition, list three key points, and prepare one Zimbabwean business example. "
            "When you are done, mark the topic as Understood or Needs Revision."
        )

    # ─── Document management ────────────────────────────────────────────────
    async def list_documents(self) -> list[dict]:
        if not self.ready or self.collection.count() == 0:
            return []
        all_meta = self.collection.get(include=["metadatas"])["metadatas"]
        seen, docs = set(), []
        for m in all_meta:
            src = m.get("source", "")
            if src not in seen:
                seen.add(src)
                docs.append({"source": src, "module": m.get("module", "general")})
        return docs

    async def delete_document(self, filename: str):
        all_items = self.collection.get(include=["metadatas"])
        ids_to_delete = [
            id_ for id_, meta in zip(all_items["ids"], all_items["metadatas"])
            if meta.get("source") == filename
        ]
        if ids_to_delete:
            self.collection.delete(ids=ids_to_delete)


rag_service = RAGService()
