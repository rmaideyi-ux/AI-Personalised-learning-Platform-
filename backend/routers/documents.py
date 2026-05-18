import io
import os
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from typing import Optional
from services.rag_service import rag_service

router = APIRouter()
MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(25 * 1024 * 1024)))
SUPPORTED_EXTENSIONS = {".pdf", ".txt", ".md", ".docx", ".pptx"}
LEGACY_OFFICE_EXTENSIONS = {".doc", ".ppt"}


def _text_from_docx(content: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as docx:
            xml = docx.read("word/document.xml")
    except (KeyError, zipfile.BadZipFile):
        raise HTTPException(422, "Could not read DOCX content")

    root = ET.fromstring(xml)
    parts = []
    for node in root.iter():
        if node.tag.endswith("}t") and node.text:
            parts.append(node.text)
        elif node.tag.endswith("}p"):
            parts.append("\n")
    return " ".join(" ".join(parts).split())


def _slide_number(name: str) -> int:
    match = re.search(r"slide(\d+)\.xml$", name)
    return int(match.group(1)) if match else 0


def _text_from_pptx(content: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as pptx:
            slide_names = sorted(
                [n for n in pptx.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml")],
                key=_slide_number,
            )
            if not slide_names:
                raise HTTPException(422, "Could not find slides in PPTX file")

            slides = []
            for slide_name in slide_names:
                root = ET.fromstring(pptx.read(slide_name))
                texts = [node.text for node in root.iter() if node.tag.endswith("}t") and node.text]
                if texts:
                    slides.append(" ".join(texts))
    except zipfile.BadZipFile:
        raise HTTPException(422, "Could not read PPTX content")

    return "\n\n".join(slides)


async def extract_text(file: UploadFile) -> str:
    content = await file.read()
    filename = file.filename or ""
    ext = Path(filename).suffix.lower()

    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"File is too large. Maximum size is {MAX_UPLOAD_BYTES // (1024 * 1024)}MB")

    if ext in LEGACY_OFFICE_EXTENSIONS:
        raise HTTPException(
            422,
            "Legacy .doc and .ppt files are not supported directly. Convert them to .docx or .pptx, then upload again.",
        )

    if ext not in SUPPORTED_EXTENSIONS:
        supported = ", ".join(sorted(SUPPORTED_EXTENSIONS))
        raise HTTPException(422, f"Unsupported file type '{ext}'. Supported types: {supported}")

    if ext == ".pdf":
        try:
            import pypdf
            reader = pypdf.PdfReader(io.BytesIO(content))
            return "\n".join(page.extract_text() or "" for page in reader.pages)
        except ImportError:
            try:
                import pdfplumber
                with pdfplumber.open(io.BytesIO(content)) as pdf:
                    return "\n".join(p.extract_text() or "" for p in pdf.pages)
            except ImportError:
                raise HTTPException(422, "Install pypdf or pdfplumber: pip install pypdf")

    if ext == ".docx":
        return _text_from_docx(content)

    if ext == ".pptx":
        return _text_from_pptx(content)

    try:
        return content.decode("utf-8")
    except UnicodeDecodeError:
        return content.decode("latin-1")


@router.post("/upload")
async def upload_document(
    file: UploadFile = File(...),
    module_code: Optional[str] = Form(None),
    topic: Optional[str] = Form(None),
):
    if not rag_service.ready:
        raise HTTPException(503, "RAG service not ready")
    if not file.filename:
        raise HTTPException(400, "No filename")

    text = await extract_text(file)
    if len(text.strip()) < 50:
        raise HTTPException(422, "Document too short or could not extract text")

    result = await rag_service.ingest_document(
        text=text,
        filename=file.filename,
        module_code=module_code,
        topic=topic,
    )
    return {
        "success": True,
        "filename": file.filename,
        "chunks_created": result["chunks"],
        "module": module_code or "general",
        "total_chunks": rag_service.chunk_count,
    }


@router.get("/")
async def list_documents():
    docs = await rag_service.list_documents()
    return {"documents": docs, "total_chunks": rag_service.chunk_count}


@router.delete("/{filename}")
async def delete_document(filename: str):
    await rag_service.delete_document(filename)
    return {"success": True, "filename": filename, "total_chunks": rag_service.chunk_count}


@router.get("/stats")
async def rag_stats():
    return {
        "ready": rag_service.ready,
        "total_chunks": rag_service.chunk_count,
        "documents": await rag_service.list_documents(),
    }
