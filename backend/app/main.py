"""DropiPilot MCP — FastAPI Backend."""
from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.demo_data import DEMO_PNL, DEMO_PRE_DISPATCH, DEMO_STOCK_COMBOS
from app.mcp_client import (
    DROPI_MCP_URL,
    DROPI_OAUTH_AUTHORIZE,
    DROPI_OAUTH_REGISTER,
    DROPI_OAUTH_TOKEN,
    DropiMcpClient,
    STATIC_RESOURCES,
    generate_pkce_pair,
    parse_toon_kv,
)
import httpx

app = FastAPI(
    title="DropiPilot MCP",
    version="1.0.0",
    description="Open-source Operational, Antifraud & Financial Copilot for Dropi MCP",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory session state for single-tenant / hackathon demo use
_STATE: dict[str, Any] = {
    "read_only_lock": True,
    "access_token": None,
    "client": DropiMcpClient(access_token=None, read_only_lock=True),
    "client_ids": {},
}


class TokenIn(BaseModel):
    access_token: str


class OAuthExchangeIn(BaseModel):
    code: str
    code_verifier: str
    redirect_uri: str
    client_id: str = "dropi-pilot-mcp"


class ReadOnlyIn(BaseModel):
    enabled: bool


class PreDispatchCheckIn(BaseModel):
    phone: str
    city: str = "BOGOTA"
    carrier: str = "INTERRAPIDISIMO"
    total: float = 99900


class ToolCallIn(BaseModel):
    name: str
    arguments: dict[str, Any] = {}
    confirm_write: bool = False


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "ok": True,
        "service": "dropi-pilot-mcp",
        "mcp_url": DROPI_MCP_URL,
        "connected": bool(_STATE["access_token"]),
        "read_only_lock": _STATE["read_only_lock"],
    }


@app.get("/api/auth/pkce-url")
async def pkce_url(redirect_uri: str = "http://localhost:5173/") -> dict[str, str]:
    client_id = _STATE["client_ids"].get(redirect_uri)
    if not client_id:
        async with httpx.AsyncClient(timeout=15.0) as http:
            reg = await http.post(
                DROPI_OAUTH_REGISTER,
                json={
                    "client_name": "DropiPilot MCP",
                    "redirect_uris": [redirect_uri],
                    "grant_types": ["authorization_code", "refresh_token"],
                    "response_types": ["code"],
                    "token_endpoint_auth_method": "none",
                },
            )
            reg.raise_for_status()
            client_id = reg.json()["client_id"]
            _STATE["client_ids"][redirect_uri] = client_id
    verifier, challenge = generate_pkce_pair()
    import secrets
    from urllib.parse import urlencode
    qs = urlencode({
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "scope": "read:inventory read:orders read:billing read:reports",
        "state": secrets.token_urlsafe(24),
        "resource": DROPI_MCP_URL,
    })
    return {"authorize_url": f"{DROPI_OAUTH_AUTHORIZE}?{qs}", "code_verifier": verifier, "client_id": client_id}


@app.post("/api/auth/exchange")
async def exchange_code(body: OAuthExchangeIn) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=20.0) as http:
        resp = await http.post(
            DROPI_OAUTH_TOKEN,
            data={
                "grant_type": "authorization_code",
                "code": body.code,
                "redirect_uri": body.redirect_uri,
                "client_id": body.client_id,
                "code_verifier": body.code_verifier,
            },
        )
        if resp.status_code >= 400:
            raise HTTPException(resp.status_code, f"Error OAuth Dropi: {resp.text}")
        data = resp.json()
    tok = data.get("access_token")
    if not tok:
        raise HTTPException(400, "Dropi no devolvió access_token")
    client = DropiMcpClient(access_token=tok, read_only_lock=_STATE["read_only_lock"])
    info = await client.initialize()
    _STATE["access_token"] = tok
    _STATE["client"] = client
    return {"connected": True, "serverInfo": info.get("serverInfo", {})}


@app.post("/api/auth/token")
async def set_token(body: TokenIn) -> dict[str, Any]:
    tok = body.access_token.strip()
    if not tok:
        raise HTTPException(400, "Token vacío")
    client = DropiMcpClient(access_token=tok, read_only_lock=_STATE["read_only_lock"])
    info = await client.initialize()
    _STATE["access_token"] = tok
    _STATE["client"] = client
    return {"connected": True, "serverInfo": info.get("serverInfo", {})}


@app.post("/api/security/read-only")
async def toggle_read_only(body: ReadOnlyIn) -> dict[str, bool]:
    _STATE["read_only_lock"] = body.enabled
    _STATE["client"].read_only_lock = body.enabled
    return {"read_only_lock": body.enabled}


@app.get("/api/pilar2/pre-dispatch")
async def get_pre_dispatch(demo: bool = True) -> dict[str, Any]:
    if demo or not _STATE["access_token"]:
        return {"mode": "demo", "items": DEMO_PRE_DISPATCH}
    return {"mode": "live", "items": DEMO_PRE_DISPATCH}


@app.post("/api/pilar2/check-phone")
async def check_phone_live(body: PreDispatchCheckIn) -> dict[str, Any]:
    client: DropiMcpClient = _STATE["client"]
    if not client.access_token:
        # Deterministic demo fallback
        return {
            "mode": "demo",
            "phone": body.phone,
            "fingerprint": {"buyer_type": "Esporádico", "risk_label": "Probable", "delivery_probability": 66.67, "return_probability": 33.33},
            "semaphore": "YELLOW",
            "recommendation": "Modo Demo: conecta tu cuenta Dropi para consultar la huella real en vivo.",
        }
    res = await client.call_tool("get_customer_fingerprint_profile", {"phone": body.phone})
    fp = parse_toon_kv(res["raw"])
    ret = float(fp.get("return_probability", 0) or 0)
    if ret >= 50:
        sem, rec = "RED", f"Riesgo alto ({ret:.1f}% devolución). Pedir anticipo o bloquear COD."
    elif ret >= 20:
        sem, rec = "YELLOW", f"Riesgo moderado ({ret:.1f}% devolución). Confirmar por WhatsApp."
    else:
        sem, rec = "GREEN", "Comprador seguro. Despacho directo COD."
    return {"mode": "live", "phone": body.phone, "fingerprint": fp, "semaphore": sem, "recommendation": rec}


@app.get("/api/pilar3/pnl")
async def get_pnl(demo: bool = True) -> dict[str, Any]:
    return {"mode": "demo" if (demo or not _STATE["access_token"]) else "live", "pnl": DEMO_PNL}


@app.get("/api/pilar4/stock-combos")
async def get_stock_combos() -> dict[str, Any]:
    return {"items": DEMO_STOCK_COMBOS}


@app.post("/api/swagger/call")
async def swagger_call(body: ToolCallIn) -> dict[str, Any]:
    client: DropiMcpClient = _STATE["client"]
    if not client.access_token:
        raise HTTPException(401, "Conecta un token OAuth2 de Dropi primero para ejecutar llamadas en vivo.")
    try:
        return await client.call_tool(body.name, body.arguments, confirm_write=body.confirm_write)
    except PermissionError as exc:
        raise HTTPException(403, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(502, str(exc)) from exc


@app.get("/api/resources")
async def list_static_resources() -> dict[str, Any]:
    return {"resources": list(STATIC_RESOURCES)}


_STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
if _STATIC_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(_STATIC_DIR), html=True), name="spa")
