"""Almacén propio de la sesión OAuth de Dropi, cifrado en el volumen persistente.

La sesión (access_token, refresh_token, vencimiento y client_id OAuth) se guarda cifrada con Fernet
usando DROPIPILOT_SECRET_KEY. Sin esa variable el almacén queda deshabilitado y no se guarda nada.
"""
from __future__ import annotations

import json
import logging
import os
import tempfile
import threading
import time
from pathlib import Path
from typing import Any

import httpx
from cryptography.fernet import Fernet, InvalidToken

from app.mcp_client import DROPI_OAUTH_TOKEN

logger = logging.getLogger(__name__)
_lock = threading.RLock()
_REFRESH_MARGIN_S = 120


def _key() -> bytes | None:
    value = os.getenv("DROPIPILOT_SECRET_KEY", "").strip()
    return value.encode() if value else None


def enabled() -> bool:
    key = _key()
    if not key:
        return False
    try:
        Fernet(key)
        return True
    except (ValueError, TypeError):
        logger.warning("DROPIPILOT_SECRET_KEY no es una clave Fernet válida; el almacén propio está deshabilitado.")
        return False


def session_path() -> Path:
    if os.getenv("DROPI_SESSION_PATH"):
        return Path(os.environ["DROPI_SESSION_PATH"])
    base = Path(os.getenv("DROPI_COD_COVERAGE_PATH", str(Path(__file__).resolve().parents[1] / "data" / "x.json"))).parent
    return base / "dropi_session.enc"


def load() -> dict[str, Any] | None:
    if not enabled():
        return None
    path = session_path()
    try:
        raw = path.read_bytes()
    except FileNotFoundError:
        return None
    except OSError as exc:
        logger.warning("No se pudo leer la sesión Dropi guardada: %s", type(exc).__name__)
        return None
    try:
        data = json.loads(Fernet(_key()).decrypt(raw))
    except (InvalidToken, ValueError):
        logger.warning("La sesión Dropi guardada no se pudo descifrar con DROPIPILOT_SECRET_KEY.")
        return None
    return data if isinstance(data, dict) and data.get("access_token") else None


def save(session: dict[str, Any]) -> None:
    if not enabled():
        raise RuntimeError("Falta DROPIPILOT_SECRET_KEY: no se puede guardar la sesión Dropi.")
    path = session_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    token = Fernet(_key()).encrypt(json.dumps(session).encode())
    with _lock:
        fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".dropi_session.")
        try:
            with os.fdopen(fd, "wb") as fh:
                fh.write(token)
            os.chmod(tmp, 0o600)
            os.replace(tmp, path)
        except BaseException:
            Path(tmp).unlink(missing_ok=True)
            raise


def clear() -> bool:
    with _lock:
        try:
            session_path().unlink()
            return True
        except FileNotFoundError:
            return False


def session_from_token_response(data: dict[str, Any], client_id: str | None, previous: dict[str, Any] | None = None) -> dict[str, Any]:
    now = time.time()
    expires_in = data.get("expires_in")
    try:
        expires_at = now + float(expires_in) if expires_in is not None else None
    except (TypeError, ValueError):
        expires_at = None
    return {
        "access_token": data["access_token"],
        # Si Dropi no rota el refresh_token, se conserva el anterior.
        "refresh_token": data.get("refresh_token") or (previous or {}).get("refresh_token"),
        "expires_at": expires_at,
        "client_id": client_id or (previous or {}).get("client_id"),
        "scope": data.get("scope") or (previous or {}).get("scope"),
        "obtained_at": now,
    }


def _refresh(session: dict[str, Any]) -> dict[str, Any] | None:
    refresh_token = session.get("refresh_token")
    client_id = session.get("client_id")
    if not refresh_token or not client_id:
        return None
    try:
        resp = httpx.post(
            DROPI_OAUTH_TOKEN,
            data={"grant_type": "refresh_token", "refresh_token": refresh_token, "client_id": client_id},
            timeout=20.0,
        )
    except httpx.HTTPError as exc:
        logger.warning("No se pudo renovar la sesión Dropi: %s", type(exc).__name__)
        return None
    if resp.status_code >= 400:
        logger.warning("Dropi rechazó la renovación de la sesión (HTTP %s).", resp.status_code)
        return None
    try:
        data = resp.json()
    except ValueError:
        return None
    if not data.get("access_token"):
        return None
    renewed = session_from_token_response(data, client_id, previous=session)
    save(renewed)
    return renewed


def get_token(force: bool = False) -> str | None:
    """Token vigente del almacén propio. `force` renueva aunque no haya vencido (por ejemplo, tras un 401)."""
    with _lock:
        session = load()
        if not session:
            return None
        expires_at = session.get("expires_at")
        expiring = isinstance(expires_at, (int, float)) and expires_at - _REFRESH_MARGIN_S <= time.time()
        if force or expiring:
            renewed = _refresh(session)
            if renewed:
                return renewed["access_token"]
            if expiring:
                # Vencido y sin renovación posible: no se usa un token que Dropi ya no acepta.
                return None
        return session["access_token"]


def status() -> dict[str, Any]:
    session = load()
    return {
        "enabled": enabled(),
        "stored": bool(session),
        "refreshable": bool(session and session.get("refresh_token")),
        "expires_at": session.get("expires_at") if session else None,
    }
