"""
HoneyCred — Deceptive Credential Honeypot System
FastAPI backend: generates fake credentials, catches attackers, fires alerts
"""

from fastapi import FastAPI, Request, HTTPException, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr
from typing import Optional
import uuid
import secrets
import string
import hashlib
import time
import json
import os
import sqlite3
from datetime import datetime, timedelta
import httpx
import asyncio
from contextlib import asynccontextmanager

# ── Database setup ─────────────────────────────────────────────────────────────
DB_PATH = os.getenv("DB_PATH", "honeycred.db")

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS credentials (
            id TEXT PRIMARY KEY,
            label TEXT NOT NULL,
            cred_type TEXT NOT NULL,
            fake_value TEXT NOT NULL UNIQUE,
            tracking_token TEXT NOT NULL UNIQUE,
            webhook_url TEXT,
            alert_email TEXT,
            created_at TEXT NOT NULL,
            expires_at TEXT,
            is_active INTEGER DEFAULT 1,
            trigger_count INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS alerts (
            id TEXT PRIMARY KEY,
            credential_id TEXT NOT NULL,
            triggered_at TEXT NOT NULL,
            ip_address TEXT,
            user_agent TEXT,
            geo_country TEXT,
            geo_city TEXT,
            raw_headers TEXT,
            request_body TEXT,
            FOREIGN KEY (credential_id) REFERENCES credentials(id)
        );
    """)
    conn.commit()
    conn.close()

# ── Lifespan ───────────────────────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    # Background task to expire old credentials
    task = asyncio.create_task(expiry_worker())
    yield
    task.cancel()

app = FastAPI(title="HoneyCred API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Credential generators ──────────────────────────────────────────────────────
def gen_tracking_token() -> str:
    """Short unique identifier embedded in every fake credential."""
    return secrets.token_hex(6)  # 12-char hex

def gen_aws_key(token: str) -> str:
    """Fake AWS Access Key ID with embedded token."""
    prefix = "AKIA"
    body = token.upper() + secrets.token_hex(5).upper()
    return f"{prefix}{body}"[:20]

def gen_aws_secret(token: str) -> str:
    """Fake AWS Secret with token baked in."""
    return secrets.token_urlsafe(28) + token

def gen_api_key(token: str) -> str:
    rand = secrets.token_urlsafe(20)
    return f"sk-{rand}{token}"

def gen_db_password(token: str) -> str:
    words = ["honey", "trap", "fake", "cred", "bait"]
    import random
    w = random.choice(words)
    return f"{w}_{token}_{secrets.token_hex(4)}!"

def gen_github_token(token: str) -> str:
    return f"ghp_{secrets.token_urlsafe(30)}{token}"

def gen_stripe_key(token: str) -> str:
    return f"sk_live_{token}{secrets.token_urlsafe(24)}"

GENERATORS = {
    "aws_access_key": gen_aws_key,
    "aws_secret":     gen_aws_secret,
    "api_key":        gen_api_key,
    "db_password":    gen_db_password,
    "github_token":   gen_github_token,
    "stripe_key":     gen_stripe_key,
}

# ── Request / Response models ──────────────────────────────────────────────────
class CreateCredRequest(BaseModel):
    label: str
    cred_type: str = "api_key"
    webhook_url: Optional[str] = None
    alert_email: Optional[str] = None
    expires_in_days: Optional[int] = 30

class CredResponse(BaseModel):
    id: str
    label: str
    cred_type: str
    fake_value: str
    tracking_token: str
    created_at: str
    expires_at: Optional[str]
    trigger_count: int
    is_active: bool

# ── API Routes ─────────────────────────────────────────────────────────────────

@app.get("/health")
def health():
    return {"status": "ok", "service": "HoneyCred"}

# --- Credential management ---

@app.post("/api/credentials", response_model=CredResponse)
async def create_credential(req: CreateCredRequest):
    if req.cred_type not in GENERATORS:
        raise HTTPException(400, f"Unknown cred_type. Choose: {list(GENERATORS.keys())}")

    cred_id = str(uuid.uuid4())
    token = gen_tracking_token()
    fake_val = GENERATORS[req.cred_type](token)
    now = datetime.utcnow().isoformat()
    expires = None
    if req.expires_in_days:
        expires = (datetime.utcnow() + timedelta(days=req.expires_in_days)).isoformat()

    conn = get_db()
    conn.execute(
        """INSERT INTO credentials
           (id, label, cred_type, fake_value, tracking_token,
            webhook_url, alert_email, created_at, expires_at)
           VALUES (?,?,?,?,?,?,?,?,?)""",
        (cred_id, req.label, req.cred_type, fake_val, token,
         req.webhook_url, req.alert_email, now, expires)
    )
    conn.commit()
    conn.close()

    return CredResponse(
        id=cred_id, label=req.label, cred_type=req.cred_type,
        fake_value=fake_val, tracking_token=token,
        created_at=now, expires_at=expires,
        trigger_count=0, is_active=True
    )

@app.get("/api/credentials")
def list_credentials():
    conn = get_db()
    rows = conn.execute(
        "SELECT * FROM credentials ORDER BY created_at DESC"
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]

@app.delete("/api/credentials/{cred_id}")
def delete_credential(cred_id: str):
    conn = get_db()
    conn.execute("UPDATE credentials SET is_active=0 WHERE id=?", (cred_id,))
    conn.commit()
    conn.close()
    return {"deleted": cred_id}

# --- Trigger endpoint (the honeypot trap) ---

@app.get("/trap/{tracking_token}")
@app.post("/trap/{tracking_token}")
async def trigger_trap(tracking_token: str, request: Request):
    """
    This URL is embedded in fake credentials / config files.
    When an attacker tests the credential, their tool hits this endpoint.
    We log everything and fire alerts.
    """
    conn = get_db()
    cred = conn.execute(
        "SELECT * FROM credentials WHERE tracking_token=? AND is_active=1",
        (tracking_token,)
    ).fetchone()

    if not cred:
        conn.close()
        # Return a plausible-looking error so attacker doesn't know it's a trap
        raise HTTPException(401, detail="Invalid credentials")

    # Collect attacker info
    ip = request.headers.get("x-forwarded-for", request.client.host if request.client else "unknown")
    ua = request.headers.get("user-agent", "unknown")
    raw_hdrs = json.dumps(dict(request.headers))

    try:
        body = await request.body()
        body_str = body.decode("utf-8", errors="replace")[:2000]
    except Exception:
        body_str = ""

    alert_id = str(uuid.uuid4())
    now = datetime.utcnow().isoformat()

    # Geo lookup (best-effort, no key required)
    geo_country, geo_city = "unknown", "unknown"
    try:
        async with httpx.AsyncClient(timeout=3) as client:
            r = await client.get(f"http://ip-api.com/json/{ip}?fields=country,city")
            if r.status_code == 200:
                d = r.json()
                geo_country = d.get("country", "unknown")
                geo_city = d.get("city", "unknown")
    except Exception:
        pass

    conn.execute(
        """INSERT INTO alerts
           (id, credential_id, triggered_at, ip_address, user_agent,
            geo_country, geo_city, raw_headers, request_body)
           VALUES (?,?,?,?,?,?,?,?,?)""",
        (alert_id, cred["id"], now, ip, ua, geo_country, geo_city, raw_hdrs, body_str)
    )
    conn.execute(
        "UPDATE credentials SET trigger_count=trigger_count+1 WHERE id=?",
        (cred["id"],)
    )
    conn.commit()
    conn.close()

    # Fire webhook async (don't block response)
    if cred["webhook_url"]:
        asyncio.create_task(fire_webhook(cred["webhook_url"], {
            "event": "honeycred_triggered",
            "label": cred["label"],
            "cred_type": cred["cred_type"],
            "tracking_token": tracking_token,
            "triggered_at": now,
            "attacker_ip": ip,
            "attacker_ua": ua,
            "geo": f"{geo_city}, {geo_country}",
        }))

    # Return plausible error to attacker
    raise HTTPException(403, detail="Access denied")

async def fire_webhook(url: str, payload: dict):
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            await client.post(url, json=payload)
    except Exception as e:
        print(f"[webhook] Failed to deliver to {url}: {e}")

# --- Alerts ---

@app.get("/api/alerts")
def list_alerts(limit: int = 50):
    conn = get_db()
    rows = conn.execute(
        """SELECT a.*, c.label, c.cred_type
           FROM alerts a JOIN credentials c ON a.credential_id=c.id
           ORDER BY a.triggered_at DESC LIMIT ?""",
        (limit,)
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]

@app.get("/api/stats")
def stats():
    conn = get_db()
    total_creds = conn.execute("SELECT COUNT(*) FROM credentials").fetchone()[0]
    active_creds = conn.execute("SELECT COUNT(*) FROM credentials WHERE is_active=1").fetchone()[0]
    total_triggers = conn.execute("SELECT COUNT(*) FROM alerts").fetchone()[0]
    recent = conn.execute(
        "SELECT COUNT(*) FROM alerts WHERE triggered_at > ?",
        ((datetime.utcnow() - timedelta(hours=24)).isoformat(),)
    ).fetchone()[0]
    conn.close()
    return {
        "total_credentials": total_creds,
        "active_credentials": active_creds,
        "total_triggers": total_triggers,
        "triggers_last_24h": recent,
    }

# --- Expiry worker ---

async def expiry_worker():
    while True:
        await asyncio.sleep(3600)  # every hour
        conn = get_db()
        now = datetime.utcnow().isoformat()
        conn.execute(
            "UPDATE credentials SET is_active=0 WHERE expires_at IS NOT NULL AND expires_at < ? AND is_active=1",
            (now,)
        )
        conn.commit()
        conn.close()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
