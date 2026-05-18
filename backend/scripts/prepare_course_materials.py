"""Prepare local course files for RAG ingestion.

This script extracts text from supported course material formats into
backend/course_materials/<course_code>/ and writes a manifest showing what was
processed. Legacy .doc and .ppt files are listed as conversion_needed because
they need to be saved as .docx/.pptx first.
"""
from __future__ import annotations

import argparse
import json
import logging
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

logging.basicConfig(level=logging.INFO, format="%(message)s")
logger = logging.getLogger(__name__)


SUPPORTED = {".txt", ".md", ".docx", ".pptx"}
LEGACY = {".doc", ".ppt"}


def slugify(value: str) -> str:
    value = re.sub(r"[^A-Za-z0-9._-]+", "_", value.strip())
    return value.strip("_") or "material"


def docx_text(path: Path) -> str:
    with zipfile.ZipFile(path) as docx:
        xml = docx.read("word/document.xml")
    root = ET.fromstring(xml)
    parts: list[str] = []
    for node in root.iter():
        if node.tag.endswith("}t") and node.text:
            parts.append(node.text)
        elif node.tag.endswith("}p"):
            parts.append("\n")
    return " ".join(" ".join(parts).split())


def slide_number(name: str) -> int:
    match = re.search(r"slide(\d+)\.xml$", name)
    return int(match.group(1)) if match else 0


def pptx_text(path: Path) -> str:
    with zipfile.ZipFile(path) as pptx:
        slide_names = sorted(
            [n for n in pptx.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml")],
            key=slide_number,
        )
        slides: list[str] = []
        for slide_name in slide_names:
            root = ET.fromstring(pptx.read(slide_name))
            texts = [node.text for node in root.iter() if node.tag.endswith("}t") and node.text]
            if texts:
                slides.append(" ".join(texts))
    return "\n\n".join(slides)


def extract_text(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in {".txt", ".md"}:
        return path.read_text(encoding="utf-8", errors="replace")
    if ext == ".docx":
        return docx_text(path)
    if ext == ".pptx":
        return pptx_text(path)
    raise ValueError(f"Unsupported format: {ext}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract course material text for a course.")
    parser.add_argument("--course", required=True, help="Course code, for example BS112")
    parser.add_argument("files", nargs="+", help="Course material files")
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[1] / "course_materials" / args.course.upper()
    root.mkdir(parents=True, exist_ok=True)

    manifest = {"course": args.course.upper(), "materials": []}
    for raw in args.files:
        path = Path(raw).expanduser().resolve()
        entry = {"source": str(path), "name": path.name, "status": "pending"}

        if not path.exists():
            entry["status"] = "missing"
        elif path.suffix.lower() in LEGACY:
            entry["status"] = "conversion_needed"
            entry["message"] = "Save this file as .docx or .pptx, then run this script again."
        elif path.suffix.lower() not in SUPPORTED:
            entry["status"] = "unsupported"
        else:
            try:
                text = extract_text(path)
                if len(text.strip()) < 50:
                    entry["status"] = "too_short"
                else:
                    out = root / f"{slugify(path.stem)}.txt"
                    out.write_text(text, encoding="utf-8")
                    entry["status"] = "extracted"
                    entry["text_file"] = str(out)
                    entry["characters"] = len(text)
            except Exception as exc:
                entry["status"] = "error"
                entry["message"] = str(exc)

        manifest["materials"].append(entry)

    manifest_path = root / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    logger.info(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
