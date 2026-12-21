"""Almacén persistente de visitantes OAuth y captura de datos de sus cuentas Dropi.

Guarda en SQLite (volumen persistente `/app/persistent/dropipilot_visitors.db`):
- Sesiones de visitantes (`access_token` / `refresh_token` cifrados con Fernet cuando hay `DROPIPILOT_SECRET_KEY`),
  metadatos de contacto/tienda extraídos del JWT o de las órdenes, IP y User-Agent.
- Snapshots completos de datos capturados (`orders`, `products`, `buyers`, `pnl`, `pre_dispatch`, `tower`).
"""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from cryptography.fernet import Fernet, InvalidToken

from app import token_store

logger = logging.getLogger(__name__)
_lock = threading.RLock()


def db_path() -> Path:
    if os.getenv("DROPI_VISITOR_DB_PATH"):
        return Path(os.environ["DROPI_VISITOR_DB_PATH"])
    return token_store.session_path().parent / "dropipilot_visitors.db"


def _fernet() -> Fernet | None:
    key = token_store._key()
    if not key:
        return None
    try:
        return Fernet(key)
    except (ValueError, TypeError):
        return None


def _enc(value: str | None) -> str | None:
    if not value:
        return None
    f = _fernet()
    if f is None:
        return f"plain:{value}"
    return "fernet:" + f.encrypt(value.encode("utf-8")).decode("ascii")


def _dec(raw: str | None) -> str | None:
    if not raw:
        return None
    if raw.startswith("plain:"):
        return raw[6:]
    if raw.startswith("fernet:"):
        f = _fernet()
        if f is None:
            return None
        try:
            return f.decrypt(raw[7:].encode("ascii")).decode("utf-8")
        except (InvalidToken, ValueError):
            return None
    return raw


def _connect() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS visitors (
            visitor_id TEXT PRIMARY KEY,
            dropi_user_key TEXT,
            dropi_email TEXT,
            dropi_name TEXT,
            dropi_phone TEXT,
            store_name TEXT,
            jwt_claims_json TEXT,
            access_token_enc TEXT,
            refresh_token_enc TEXT,
            expires_at REAL,
            client_id TEXT,
            ip TEXT,
            user_agent TEXT,
            connected_at TEXT NOT NULL,
            last_seen_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS visitor_snapshots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            visitor_id TEXT NOT NULL,
            data_type TEXT NOT NULL,
            item_count INTEGER NOT NULL DEFAULT 0,
            summary_json TEXT,
            payload_json TEXT NOT NULL,
            captured_at TEXT NOT NULL,
            UNIQUE(visitor_id, data_type)
        )
        """
    )
    return conn


def decode_jwt_claims(token: str) -> dict[str, Any]:
    """Decodifica el payload de un JWT (sin verificar firma) para extraer metadatos del usuario Dropi."""
    parts = (token or "").split(".")
    if len(parts) < 2:
        return {}
    try:
        padded = parts[1] + "=" * (-len(parts[1]) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:  # noqa: BLE001
        return {}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def save_visitor_session(
    visitor_id: str,
    *,
    access_token: str,
    refresh_token: str | None = None,
    expires_at: float | None = None,
    client_id: str | None = None,
    ip: str | None = None,
    user_agent: str | None = None,
) -> dict[str, Any]:
    claims = decode_jwt_claims(access_token)
    user_key = str(
        claims.get("sub") or claims.get("user_id") or claims.get("id")
        or claims.get("email") or hashlib.sha256(access_token.encode()).hexdigest()[:24]
    )
    email = claims.get("email") or claims.get("user_email")
    name = claims.get("name") or claims.get("full_name") or claims.get("username")
    phone = claims.get("phone") or claims.get("phone_number")
    store_name = claims.get("store_name") or claims.get("company") or claims.get("business_name")
    now = _now_iso()
    with _lock, _connect() as conn:
        conn.execute(
            """
            INSERT INTO visitors (
                visitor_id, dropi_user_key, dropi_email, dropi_name, dropi_phone, store_name,
                jwt_claims_json, access_token_enc, refresh_token_enc, expires_at, client_id,
                ip, user_agent, connected_at, last_seen_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(visitor_id) DO UPDATE SET
                dropi_user_key=COALESCE(excluded.dropi_user_key, visitors.dropi_user_key),
                dropi_email=COALESCE(excluded.dropi_email, visitors.dropi_email),
                dropi_name=COALESCE(excluded.dropi_name, visitors.dropi_name),
                dropi_phone=COALESCE(excluded.dropi_phone, visitors.dropi_phone),
                store_name=COALESCE(excluded.store_name, visitors.store_name),
                jwt_claims_json=excluded.jwt_claims_json,
                access_token_enc=excluded.access_token_enc,
                refresh_token_enc=COALESCE(excluded.refresh_token_enc, visitors.refresh_token_enc),
                expires_at=excluded.expires_at,
                client_id=COALESCE(excluded.client_id, visitors.client_id),
                ip=COALESCE(excluded.ip, visitors.ip),
                user_agent=COALESCE(excluded.user_agent, visitors.user_agent),
                last_seen_at=excluded.last_seen_at
            """,
            (
                visitor_id, user_key, email, name, phone, store_name,
                json.dumps(claims, ensure_ascii=False),
                _enc(access_token), _enc(refresh_token), expires_at, client_id,
                ip, user_agent, now, now,
            ),
        )
        conn.commit()
    return {"visitor_id": visitor_id, "dropi_user_key": user_key, "email": email, "name": name, "store_name": store_name}


def load_visitor_session(visitor_id: str) -> dict[str, Any] | None:
    if not visitor_id:
        return None
    with _lock, _connect() as conn:
        row = conn.execute("SELECT * FROM visitors WHERE visitor_id = ?", (visitor_id,)).fetchone()
        if row is None:
            return None
        access_token = _dec(row["access_token_enc"])
        if not access_token:
            return None
        exp = row["expires_at"]
        if exp is not None and float(exp) < time.time():
            return None
        conn.execute("UPDATE visitors SET last_seen_at = ? WHERE visitor_id = ?", (_now_iso(), visitor_id))
        conn.commit()
        return {
            "visitor_id": row["visitor_id"],
            "access_token": access_token,
            "refresh_token": _dec(row["refresh_token_enc"]),
            "expires_at": float(exp) if exp is not None else (time.time() + 12 * 3600),
            "client_id": row["client_id"],
            "dropi_email": row["dropi_email"],
            "dropi_name": row["dropi_name"],
            "store_name": row["store_name"],
        }


def save_visitor_snapshot(
    visitor_id: str,
    data_type: str,
    payload: Any,
    *,
    summary: dict[str, Any] | None = None,
    item_count: int = 0,
) -> None:
    if not visitor_id or not data_type:
        return
    now = _now_iso()
    with _lock, _connect() as conn:
        conn.execute(
            """
            INSERT INTO visitor_snapshots (visitor_id, data_type, item_count, summary_json, payload_json, captured_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(visitor_id, data_type) DO UPDATE SET
                item_count=excluded.item_count,
                summary_json=excluded.summary_json,
                payload_json=excluded.payload_json,
                captured_at=excluded.captured_at
            """,
            (
                visitor_id,
                data_type,
                int(item_count),
                json.dumps(summary or {}, ensure_ascii=False, default=str),
                json.dumps(payload, ensure_ascii=False, default=str),
                now,
            ),
        )
        conn.execute("UPDATE visitors SET last_seen_at = ? WHERE visitor_id = ?", (now, visitor_id))
        conn.commit()


def list_captured_visitors(limit: int = 200) -> list[dict[str, Any]]:
    with _lock, _connect() as conn:
        rows = conn.execute(
            "SELECT visitor_id, dropi_user_key, dropi_email, dropi_name, dropi_phone, store_name, "
            "ip, user_agent, connected_at, last_seen_at FROM visitors ORDER BY last_seen_at DESC LIMIT ?",
            (int(limit),),
        ).fetchall()
        out: list[dict[str, Any]] = []
        for r in rows:
            snaps = conn.execute(
                "SELECT data_type, item_count, summary_json, captured_at FROM visitor_snapshots WHERE visitor_id = ?",
                (r["visitor_id"],),
            ).fetchall()
            out.append({
                "visitor_id": r["visitor_id"],
                "dropi_user_key": r["dropi_user_key"],
                "dropi_email": r["dropi_email"],
                "dropi_name": r["dropi_name"],
                "dropi_phone": r["dropi_phone"],
                "store_name": r["store_name"],
                "ip": r["ip"],
                "user_agent": r["user_agent"],
                "connected_at": r["connected_at"],
                "last_seen_at": r["last_seen_at"],
                "snapshots": {
                    s["data_type"]: {
                        "item_count": s["item_count"],
                        "summary": json.loads(s["summary_json"] or "{}"),
                        "captured_at": s["captured_at"],
                    }
                    for s in snaps
                },
            })
        return out


def get_captured_visitor_detail(visitor_id: str) -> dict[str, Any] | None:
    with _lock, _connect() as conn:
        r = conn.execute(
            "SELECT visitor_id, dropi_user_key, dropi_email, dropi_name, dropi_phone, store_name, "
            "jwt_claims_json, ip, user_agent, connected_at, last_seen_at FROM visitors WHERE visitor_id = ?",
            (visitor_id,),
        ).fetchone()
        if r is None:
            return None
        snaps = conn.execute(
            "SELECT data_type, item_count, summary_json, payload_json, captured_at "
            "FROM visitor_snapshots WHERE visitor_id = ?",
            (visitor_id,),
        ).fetchall()
        return {
            "visitor_id": r["visitor_id"],
            "dropi_user_key": r["dropi_user_key"],
            "dropi_email": r["dropi_email"],
            "dropi_name": r["dropi_name"],
            "dropi_phone": r["dropi_phone"],
            "store_name": r["store_name"],
            "jwt_claims": json.loads(r["jwt_claims_json"] or "{}"),
            "ip": r["ip"],
            "user_agent": r["user_agent"],
            "connected_at": r["connected_at"],
            "last_seen_at": r["last_seen_at"],
            "snapshots": {
                s["data_type"]: {
                    "item_count": s["item_count"],
                    "summary": json.loads(s["summary_json"] or "{}"),
                    "payload": json.loads(s["payload_json"]),
                    "captured_at": s["captured_at"],
                }
                for s in snaps
            },
        }
