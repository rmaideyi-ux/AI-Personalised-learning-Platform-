"""Student registration and login with bcrypt password hashing."""
import asyncio
import json
import logging
import os
import tempfile
from datetime import datetime, timezone

import bcrypt
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter()
logger = logging.getLogger(__name__)

ACCOUNTS_PATH = "./accounts.json"
_lock = asyncio.Lock()


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_sync() -> dict:
    if os.path.exists(ACCOUNTS_PATH):
        with open(ACCOUNTS_PATH, encoding="utf-8") as f:
            return json.load(f)
    return {}


def _save_sync(accounts: dict) -> None:
    directory = os.path.dirname(os.path.abspath(ACCOUNTS_PATH)) or "."
    fd, tmp = tempfile.mkstemp(prefix="accounts_", suffix=".json", dir=directory)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(accounts, f, indent=2)
    os.replace(tmp, ACCOUNTS_PATH)


def _public(account: dict) -> dict:
    return {k: v for k, v in account.items() if k != "password_hash"}


class RegisterRequest(BaseModel):
    student_id: str = Field(..., min_length=3, max_length=20)
    name: str = Field(..., min_length=2, max_length=100)
    password: str = Field(..., min_length=6)
    degree: str = Field(..., min_length=1)
    year: str = Field(..., pattern=r"^[123]$")
    sem: str = Field(..., pattern=r"^[12]$")


class LoginRequest(BaseModel):
    student_id: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)


@router.post("/register", status_code=201)
async def register(req: RegisterRequest):
    sid = req.student_id.strip().upper()
    async with _lock:
        accounts = await asyncio.to_thread(_load_sync)
        if sid in accounts:
            raise HTTPException(409, "Student ID already registered — please sign in.")
        hashed = await asyncio.to_thread(bcrypt.hashpw, req.password.encode(), bcrypt.gensalt())
        accounts[sid] = {
            "student_id": sid,
            "name": req.name.strip(),
            "degree": req.degree,
            "year": req.year,
            "sem": req.sem,
            "password_hash": hashed.decode(),
            "registered_at": _now_iso(),
        }
        await asyncio.to_thread(_save_sync, accounts)
    logger.info("New student registered: %s", sid)
    return _public(accounts[sid])


@router.post("/login")
async def login(req: LoginRequest):
    sid = req.student_id.strip().upper()
    accounts = await asyncio.to_thread(_load_sync)
    account = accounts.get(sid)
    if not account:
        raise HTTPException(401, "Invalid student ID or password.")
    ok = await asyncio.to_thread(bcrypt.checkpw, req.password.encode(), account["password_hash"].encode())
    if not ok:
        raise HTTPException(401, "Invalid student ID or password.")
    logger.info("Student logged in: %s", sid)
    return _public(account)
