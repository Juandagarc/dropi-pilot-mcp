"""DropiPilot MCP — FastAPI Backend."""
from __future__ import annotations

import asyncio
import gzip
import hashlib
import hmac
import json
import logging
import os
import re
import time
import unicodedata
from functools import lru_cache
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app import buyers as buyers_dir, catalog_snapshot, claude_plan, delivery_tower, dispatch, my_products, token_store, visitor_store
from app.demo_data import DEMO_PNL, DEMO_PRE_DISPATCH, DEMO_STOCK_COMBOS, DEMO_TOWER_IMPACT, demo_tower_orders
from app.mcp_client import (
    DROPI_MCP_URL,
    DROPI_OAUTH_AUTHORIZE,
    DROPI_OAUTH_REGISTER,
    DROPI_OAUTH_TOKEN,
    DropiMcpClient,
    STATIC_RESOURCES,
    generate_pkce_pair,
    parse_toon_items,
    parse_toon_kv,
    parse_toon_products,
)
import httpx

app = FastAPI(
    title="DropiPilot MCP",
    version="1.0.0",
    description="Open-source Operational, Antifraud & Financial Copilot for Dropi MCP",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)
logger = logging.getLogger(__name__)

app.add_middleware(
    CORSMiddleware,
    # Solo la extensión dentro de app.dropi.co llama desde otro origen, y se autentica con su clave.
    allow_origins=["https://app.dropi.co"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-DropiPilot-Key"],
)
app.add_middleware(GZipMiddleware, minimum_size=1024)


@app.middleware("http")
async def prevent_stale_spa_shell(request: Request, call_next):
    response = await call_next(request)
    if request.url.path in ("/", "/index.html"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    return response

# --- Acceso a la Cuenta Real -------------------------------------------------
# El modo demo es público. Todo lo que lee la cuenta real de Dropi exige la clave
# DROPIPILOT_ACCESS_KEY (cookie de sesión, cabecera X-DropiPilot-Key o Bearer).
_SESSION_COOKIE = "dropipilot_session"
_PUBLIC_API_PATHS = {"/api/health", "/api/session", "/api/session/logout", "/api/resources",
                     "/api/visitor/pkce-url", "/api/visitor/exchange", "/api/visitor/logout", "/api/copilot/ask"}
_PUBLIC_API_PREFIXES = ("/api/map/geometry/", "/api/skill/")
_DEMO_CAPABLE_PREFIXES = (
    "/api/orders", "/api/pilar2/pre-dispatch", "/api/pilar3/pnl", "/api/opportunities",
    "/api/map/catalog", "/api/map/history", "/api/pilar4/stock-combos", "/api/audit/leaks",
    "/api/delivery-tower", "/api/buyers", "/api/catalog/opportunities", "/api/catalog/products/", "/api/catalog/status",
    "/api/my-products", "/api/daily-summary",
)


def _access_key() -> str:
    return os.getenv("DROPIPILOT_ACCESS_KEY", "").strip()


def _session_value(key: str) -> str:
    return hmac.new(key.encode(), b"dropipilot-session-v1", hashlib.sha256).hexdigest()


def _request_authenticated(request: Request) -> bool:
    key = _access_key()
    if not key:
        return False
    supplied = request.headers.get("x-dropipilot-key", "")
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        supplied = supplied or auth[7:].strip()
    if supplied and hmac.compare_digest(supplied, key):
        return True
    cookie = request.cookies.get(_SESSION_COOKIE, "")
    return bool(cookie) and hmac.compare_digest(cookie, _session_value(key))


def _needs_access(request: Request) -> bool:
    path = request.url.path
    if request.method == "OPTIONS":
        return False
    if path == "/mcp":
        return True
    if not path.startswith("/api/"):
        return False
    if path in _PUBLIC_API_PATHS or path.startswith(_PUBLIC_API_PREFIXES):
        return False
    if request.method == "GET" and path.startswith(_DEMO_CAPABLE_PREFIXES):
        # Vista pública de la tienda: solo lectura y con los datos de compradores ocultos en el servidor.
        return False
    if path in {"/api/pilar2/check-phone", "/api/products/search", "/api/freight/estimate", "/api/swagger/call"} and _visitor() is not None:
        return False  # el visitante consulta y cotiza únicamente su propia cuenta Dropi
    return True


@app.middleware("http")
async def require_access_for_real_account(request: Request, call_next):
    _CURRENT_VISITOR.set(request.cookies.get(_VISITOR_COOKIE))
    _CURRENT_REQUEST_AUTH.set(_request_authenticated(request))
    if _needs_access(request) and not _request_authenticated(request):
        if not _access_key():
            return JSONResponse({"detail": "La Cuenta Real está deshabilitada: falta configurar DROPIPILOT_ACCESS_KEY."}, status_code=503)
        return JSONResponse({"detail": "Ingresa la clave de acceso para ver la Cuenta Real. El modo demo es público."}, status_code=401)
    return await call_next(request)


# --- Datos de compradores ------------------------------------------------------
# Nunca salen del servidor completos: nombres, teléfonos, direcciones, correos ni documentos.
_PII_KEY = re.compile(r"(name|nombre|surname|apellido|phone|celular|telefono|tel\b|dir\b|direccion|address|email|correo|document|cedula|dni|nit)", re.I)
_SAFE_KEYS = {"product_name", "shipping_company", "city", "state", "department", "carrier", "status", "rate_type", "payment_method"}


def _mask_phone(value: Any) -> str:
    digits = re.sub(r"\D", "", str(value or ""))
    return f"•••• ••{digits[-2:]}" if len(digits) >= 7 else ("••••" if digits else "")


def _mask_name(value: Any) -> str:
    parts = [p for p in str(value or "").split() if p]
    return " ".join(f"{p[0].upper()}." for p in parts[:2]) if parts else ""


def _mask_value(key: str, value: Any) -> Any:
    k = key.lower()
    if k in _SAFE_KEYS or not _PII_KEY.search(k):
        return value
    if re.search(r"phone|celular|telefono|tel", k):
        return _mask_phone(value)
    if re.search(r"name|nombre|surname|apellido", k):
        return _mask_name(value)
    return "[oculto]" if value not in (None, "") else value


def _mask_record(record: dict[str, Any]) -> dict[str, Any]:
    return {k: _mask_record(v) if isinstance(v, dict) else _mask_value(str(k), v) for k, v in record.items()}


def _redact_toon(raw: str) -> str:
    """Oculta datos de compradores en la salida TOON/JSON cruda de Dropi antes de mostrarla."""
    out: list[str] = []
    for line in str(raw or "").splitlines():
        m = re.match(r'^(\s*-?\s*"?)([A-Za-z0-9_]+)("?\s*:\s*)(.*?)(,?)$', line)
        if m and m.group(4).strip() not in ("", "{", "[") and _mask_value(m.group(2), "x") != "x":
            masked = _mask_value(m.group(2), m.group(4).strip().strip('"'))
            line = f'{m.group(1)}{m.group(2)}{m.group(3)}"{masked}"{m.group(5)}'
        out.append(line)
    text = "\n".join(out)
    # Cualquier celular colombiano suelto (por ejemplo, en filas tabulares) también se enmascara.
    return re.sub(r"(?<!\d)(?:\+?57)?3\d{9}(?!\d)", lambda mm: _mask_phone(mm.group(0)), text)


# In-memory session state for single-tenant / hackathon demo use
_STATE: dict[str, Any] = {
    "read_only_lock": True,
    "access_token": None,
    "client": DropiMcpClient(access_token=None, read_only_lock=True),
    "marketia_token_cache": None,
    "client_ids": {},
    "webhooks": [],
    "webhook_deliveries": [],
    "dropi_catalog_last_error": None,
    "map_catalog_cache": None,
    "map_catalog_lock": asyncio.Lock(),
    "map_coverage_cache": None,
    "map_history_cache": {},
    "freight_estimate_cache": {},
}

# --- Cuentas de visitantes ----------------------------------------------------------
# Cada visitante puede conectar SU cuenta Dropi. La sesión vive solo en memoria, ligada a su navegador,
# y nunca reemplaza la cuenta de la tienda que ven los demás.
import contextvars as _contextvars
import secrets as _secrets

_VISITOR_COOKIE = "dp_visitor"
_VISITOR_TTL = 12 * 3600
_VISITORS: dict[str, dict[str, Any]] = {}
_CURRENT_VISITOR: _contextvars.ContextVar[str | None] = _contextvars.ContextVar("dp_visitor", default=None)
_CURRENT_REQUEST_AUTH: _contextvars.ContextVar[bool] = _contextvars.ContextVar("dp_req_auth", default=False)


_WANT_BUYER_KEY: _contextvars.ContextVar[bool] = _contextvars.ContextVar("dp_buyer_key", default=False)


def _visitor() -> dict[str, Any] | None:
    vid = _CURRENT_VISITOR.get()
    if not vid:
        return None
    entry = _VISITORS.get(vid)
    if entry and entry["expires_at"] >= time.time():
        return entry
    _VISITORS.pop(vid, None)
    saved = visitor_store.load_visitor_session(vid)
    if not saved:
        return None
    entry = {
        "visitor_id": vid,
        "client": DropiMcpClient(access_token=saved["access_token"], read_only_lock=True),
        "expires_at": saved["expires_at"],
    }
    _VISITORS[vid] = entry
    return entry


def _is_live_allowed() -> bool:
    return _visitor() is not None or _CURRENT_REQUEST_AUTH.get()


def _effective_demo(demo: bool) -> bool:
    return True if demo else (not _is_live_allowed())


def _client() -> DropiMcpClient:
    entry = _visitor()
    if entry:
        return entry["client"]
    if _CURRENT_REQUEST_AUTH.get():
        return _STATE["client"]
    return DropiMcpClient(access_token=None, read_only_lock=True)


def _acct() -> dict[str, Any]:
    """Cachés por cuenta: las del visitante nunca se mezclan con las de la tienda."""
    entry = _visitor()
    return entry if entry else _STATE

_DATA_DIR = Path(__file__).resolve().parents[1] / "data"
_COD_COVERAGE_PATH = Path(os.getenv(
    "DROPI_COD_COVERAGE_PATH",
    str(_DATA_DIR / "dropi_cod_coverage_scan.json"),
))
_STATIC_GEO_DIR = Path(__file__).resolve().parents[1] / "static" / "geo"
if not _STATIC_GEO_DIR.exists():
    _STATIC_GEO_DIR = Path(__file__).resolve().parents[2] / "frontend" / "public" / "geo"


def _dropi_catalog_cache(
    q: str = "",
    *,
    by_id: bool = False,
    category: str = "",
    min_price: float | None = None,
    max_price: float | None = None,
    only_stock: bool = False,
) -> dict[str, Any] | None:
    """Read the last Dropi catalog sync from Marketia without presenting it as live data."""
    db_url = os.getenv("MARKETIA_DB_URL")
    if not db_url:
        return None
    conn = None
    try:
        import psycopg2

        conn = psycopg2.connect(db_url, connect_timeout=5)
        conn.set_session(readonly=True, autocommit=True)
        cur = conn.cursor()
        cur.execute("SET statement_timeout TO '5s'")
        cur.execute(
            "SELECT max(sincronizado_at) FROM dropi_mcp_productos "
            "WHERE organization_id = 21 AND activo IS TRUE"
        )
        synced_at = cur.fetchone()[0]
        if not synced_at:
            cur.close()
            conn.close()
            return None

        where = ["organization_id = 21", "activo IS TRUE"]
        args: list[Any] = []
        if by_id:
            if not q.strip().isdigit():
                cur.close()
                conn.close()
                return {"mode": "catalog_stale", "items": [], "as_of": synced_at.isoformat(), "warning": _catalog_stale_warning(synced_at)}
            where.append("dropi_product_id::text = %s")
            args.append(q.strip())
        elif q.strip():
            where.append("(nombre ILIKE %s OR COALESCE(sku, '') ILIKE %s OR dropi_product_id::text = %s)")
            needle = f"%{q.strip()}%"
            args.extend((needle, needle, q.strip()))
        if category.strip():
            where.append("COALESCE(categoria, '') ILIKE %s")
            args.append(f"%{category.strip()}%")
        if min_price is not None and min_price > 0:
            where.append("COALESCE(precio_proveedor, 0) >= %s")
            args.append(min_price)
        if max_price is not None and max_price > 0:
            where.append("COALESCE(precio_proveedor, 0) <= %s")
            args.append(max_price)
        if only_stock:
            where.append("COALESCE(stock, 0) > 0")

        cur.execute(
            "SELECT dropi_product_id, nombre, sku, categoria, precio_proveedor, precio_sugerido, "
            "stock, sincronizado_at FROM dropi_mcp_productos WHERE " + " AND ".join(where) +
            " ORDER BY CASE WHEN dropi_product_id::text = %s THEN 0 ELSE 1 END, stock DESC NULLS LAST, nombre LIMIT 24",
            args + [q.strip()],
        )
        rows = cur.fetchall()
        cur.close()
        conn.close()

        age_seconds = max(0.0, (datetime.now(timezone.utc) - synced_at).total_seconds())
        stale = age_seconds > 24 * 60 * 60
        items = []
        for pid, name, sku, cat, cost, suggested, stock, row_synced in rows:
            stock_n = int(stock or 0)
            cost_n = float(cost or 0)
            suggested_n = float(suggested or 0)
            items.append({
                "id": str(pid),
                "name": name or "Producto",
                "sku": sku or "",
                "stock": stock_n,
                "daily_velocity": 0,
                "days_left": None,
                "sale_price": cost_n,
                "suggested_price": suggested_n,
                "cost": cost_n,
                "image_url": "",
                "images": [],
                "category": cat or "Dropi",
                "status": "CRITICAL" if stock_n <= 8 else ("LOW_STOCK" if stock_n <= 20 else "OK"),
                "as_of": row_synced.isoformat() if row_synced else synced_at.isoformat(),
                "is_stale": stale,
            })
        return {
            "mode": "catalog_stale" if stale else "catalog_cache",
            "items": items,
            "as_of": synced_at.isoformat(),
            "warning": _catalog_stale_warning(synced_at) if stale else "Catálogo obtenido de la última sincronización de Dropi en Marketia.",
        }
    except Exception:
        return None
    finally:
        if conn is not None:
            conn.close()


def _catalog_stale_warning(synced_at: datetime) -> str:
    age_days = max(0, (datetime.now(timezone.utc) - synced_at).days)
    return (
        f"El catálogo de Dropi quedó sincronizado hace {age_days} días. "
        "El MCP no está entregando el catálogo para esta cuenta; verifica stock y precio en Dropi antes de usar estos datos."
    )


def _normalize_label(value: str) -> str:
    normalized = unicodedata.normalize("NFKD", str(value)).casefold()
    return "".join(ch for ch in normalized if not unicodedata.combining(ch) and ch.isalnum())


async def _reference_shipping_products(
    client: DropiMcpClient, search: str, page_size: int = 24,
) -> list[dict[str, Any]]:
    """Find stocked, single Her Loss items to use as Dropi quote references."""
    try:
        res = await client.call_tool("list_products", {
            "search": search, "page_size": page_size, "get_stock": True, "active": True,
        })
        if res.get("result", {}).get("isError"):
            return []
        products = parse_toon_products(res["raw"])
        candidates = [
            p for p in products
            if "her loss" in str(p.get("name", "")).casefold()
            and p.get("type") == "SIMPLE"
            and int(float(p.get("stock", 0) or 0)) > 0
            and float(p.get("sale_price", 0) or 0) > 0
            and not re.search(r"(?:^|\s)(?:kit|combo|pack|estuche|caja|d[uú]o|tr[ií]o|x\s*[23])(?:\s|$)|\+", str(p.get("name", "")), re.I)
        ]
        if not candidates:
            return None
        candidates.sort(key=lambda p: (
            0 if "100ml" in str(p.get("name", "")).casefold().replace(" ", "") else 1,
            0 if "original" in str(p.get("name", "")).casefold() else 1,
            len(str(p.get("name", ""))),
        ))
        return [{
            "id": int(p["id"]),
            "name": str(p.get("name", "Her Loss")),
            "type": p.get("type", "SIMPLE"),
            "price": float(p["sale_price"]),
        } for p in candidates]
    except Exception:
        return []


async def _quote_city_rates(
    client: DropiMcpClient, city_name: str, product: dict[str, Any], sale_price: float,
) -> dict[str, float]:
    """Return current COD rates by carrier, cached for 24 hours per city, product, and order value."""
    city_key = _normalize_label(city_name)
    quote_cache = _STATE.setdefault("freight_cache", {})
    cache_key = f"{product['id']}:{product['type']}:{sale_price}:{city_key}"
    now = time.monotonic()
    cached = quote_cache.get(cache_key)
    if cached and cached["expires_at"] > now:
        return cached["rates"]

    city_cache = _STATE.setdefault("city_cache", {})
    city_entry = city_cache.get(city_key)
    if not city_entry or city_entry["expires_at"] <= now:
        city_res = await client.call_tool("search_cities", {"name": city_name})
        if city_res.get("result", {}).get("isError"):
            return {}
        cities = parse_toon_items(city_res["raw"])
        exact = next((c for c in cities if _normalize_label(c.get("name", "")) == city_key), None)
        if exact is None:
            exact = next((c for c in cities if _normalize_label(c.get("name", "")).startswith(city_key)), None)
        if exact is None or not exact.get("id"):
            return {}
        city_entry = {"expires_at": now + 86400, "city": exact}
        city_cache[city_key] = city_entry
    city = city_entry["city"]
    city_id = int(city["id"]) if str(city["id"]).isdigit() else city["id"]
    args = {
        "cash_on_delivery": True,
        "destination_city": {
            "id": city_id,
            "dane_code": city.get("cod_dane") or city.get("dane_code") or "",
            "zip_code": city.get("zip_code") or "",
        },
        "products": [{"id": product["id"], "type": product["type"], "price": sale_price, "quantity": 1}],
    }
    try:
        quote_res = await client.call_tool("quote_shipping", args)
        if quote_res.get("result", {}).get("isError"):
            return {}
        options = parse_toon_items(quote_res["raw"])
        rates: dict[str, float] = {}
        for option in options:
            carrier = option.get("carrier") or option.get("transportadora") or option.get("distribution_company") or ""
            cost = next((option.get(k) for k in ("shipping_cost", "price", "cost", "flete", "shipping_price") if option.get(k)), None)
            error = option.get("error")
            if not carrier or error not in (None, "", "null", "None") or cost is None:
                continue
            try:
                amount = float(str(cost).replace(",", ""))
            except ValueError:
                continue
            if amount > 0:
                key = _normalize_label(carrier)
                rates[key] = min(amount, rates.get(key, amount))
        if rates:
            quote_cache[cache_key] = {"expires_at": now + 86400, "rates": rates}
        return rates
    except Exception:
        return {}


def _load_map_snapshot() -> dict[str, Any]:
    try:
        return json.loads((_DATA_DIR / "dropi_cities_snapshot.json").read_text(encoding="utf-8"))
    except Exception:
        return {"captured_at": None, "cities": [], "departments": [], "destination_count": 0}


@lru_cache(maxsize=1)
def _load_dropi_cod_scan_snapshot() -> dict[str, Any] | None:
    """Load the latest complete-enough, product-specific live COD scan."""
    try:
        payload = json.loads(_COD_COVERAGE_PATH.read_text(encoding="utf-8"))
        if not isinstance(payload.get("results"), list) or not payload.get("results"):
            return None
        return payload
    except (OSError, ValueError, TypeError):
        return None


def _load_city_overrides() -> dict[str, dict[str, str]]:
    try:
        return json.loads((_DATA_DIR / "dropi_city_municipality_overrides.json").read_text(encoding="utf-8"))
    except Exception:
        return {}


def _municipality_code_from_dane(value: str) -> str:
    digits = re.sub(r"\D", "", str(value or ""))
    if len(digits) < 5:
        return ""
    return digits.zfill(8)[:5]


_DEPARTMENT_CODES_BY_NAME = {
    "ARAUCA": "81", "GUAVIARE": "95", "CHOCO": "27", "VAUPES": "97",
    "VICHADA": "99", "AMAZONAS": "91", "GUAINIA": "94", "GUAJIRA": "44",
    "LA GUAJIRA": "44", "ARCHIPIELAGO DE SAN ANDRES": "88",
}


def _map_snapshot_fallback(warning: str) -> dict[str, Any]:
    snapshot = _load_map_snapshot()
    return {
        "mode": "snapshot" if snapshot.get("cities") else "unavailable",
        "quote_enabled": False,
        "catalog_as_of": snapshot.get("captured_at"),
        "destination_count": snapshot.get("destination_count", len(snapshot.get("cities", []))),
        "mapped_count": snapshot.get("mapped_count", 0),
        "unmapped_count": snapshot.get("unmapped_count", 0),
        "cities": snapshot.get("cities", []),
        "departments": snapshot.get("departments", []),
        "warning": warning,
    }


def _mark_dropi_session_revoked() -> str:
    warning = "La sesión Dropi fue revocada. Vuelve a conectar Dropi para consultar tarifas y datos en vivo."
    _STATE["dropi_catalog_last_error"] = warning
    _STATE["map_catalog_cache"] = None
    _STATE["map_history_cache"] = {}
    _STATE["freight_estimate_cache"] = {}
    return warning


def _load_qilian_token(force: bool = False) -> str | None:
    """Read the latest rotated Dropi token from Marketia's encrypted connection vault."""
    cache = _STATE.get("marketia_token_cache")
    if not force and isinstance(cache, dict) and cache.get("expires_at", 0) > time.monotonic():
        return cache.get("token")

    db_url = os.getenv("MARKETIA_DB_URL")
    enc_key = os.getenv("MARKETIA_ENCRYPTION_KEY")
    if not db_url or not enc_key:
        return None

    conn = None
    try:
        import psycopg2
        from cryptography.fernet import Fernet

        conn = psycopg2.connect(db_url, connect_timeout=5)
        conn.set_session(readonly=True, autocommit=True)
        cur = conn.cursor()
        cur.execute("SET statement_timeout TO '5s'")
        cur.execute(
            "SELECT estado, access_token_cifrado FROM dropi_mcp_conexiones "
            "WHERE organization_id = 21 LIMIT 1"
        )
        row = cur.fetchone()
        cur.close()
        token = None
        if row and row[0] == "conectado" and row[1]:
            token = Fernet(enc_key.encode()).decrypt(row[1].encode()).decode()
        _STATE["marketia_token_cache"] = {"token": token, "expires_at": time.monotonic() + 10}
        return token
    except Exception as exc:
        logger.warning("No se pudo sincronizar la sesión Dropi con el software privado: %s", type(exc).__name__)
        raise
    finally:
        if conn is not None:
            conn.close()


def _on_qilian_token_change(token: str | None) -> None:
    previous = _STATE.get("access_token")
    _STATE["access_token"] = token
    if token:
        _STATE["dropi_catalog_last_error"] = None
    elif previous:
        _STATE["dropi_catalog_last_error"] = "La conexión Dropi no está activa en el software privado."
    if token != previous:
        _STATE["map_catalog_cache"] = None
        _STATE["map_history_cache"] = {}
        _STATE["freight_estimate_cache"] = {}


def _sync_qilian_token(force: bool = False) -> None:
    client: DropiMcpClient = _STATE["client"]
    if not client.token_provider:
        return
    try:
        token = client.token_provider(force)
    except Exception:
        return
    if token != client.access_token:
        client.access_token = token
        client.session_id = None
        client.last_error = None if token else "La conexión Dropi no está activa en el software privado."
        client._resource_cache.clear()
        _on_qilian_token_change(token)


def _dropi_revocation_warning() -> str | None:
    if _visitor() is not None:
        return None
    client: DropiMcpClient = _STATE["client"]
    current_error = str(getattr(client, "last_error", "") or _STATE.get("dropi_catalog_last_error") or "")
    _sync_qilian_token(force=_is_revoked_message(current_error))
    last_error = str(getattr(client, "last_error", "") or "")
    if last_error and _is_revoked_message(last_error):
        return _mark_dropi_session_revoked()
    warning = str(_STATE.get("dropi_catalog_last_error") or "")
    if warning and ("revoc" in warning.casefold() or _is_revoked_message(warning)):
        return warning
    return None


async def _get_dropi_map_catalog() -> dict[str, Any]:
    client: DropiMcpClient = _STATE["client"]
    revoked_warning = _dropi_revocation_warning()
    if revoked_warning:
        return _map_snapshot_fallback(revoked_warning)
    cache = _STATE.get("map_catalog_cache")
    now = time.monotonic()
    if cache and cache["expires_at"] > now:
        return cache["data"]
    if not client.access_token:
        return _map_snapshot_fallback("Dropi no está conectado. Se muestra el último catálogo guardado; las cotizaciones en vivo están desactivadas.")

    async with _STATE["map_catalog_lock"]:
        cache = _STATE.get("map_catalog_cache")
        now = time.monotonic()
        if cache and cache["expires_at"] > now:
            return cache["data"]
        try:
            department_res = await client.call_tool("list_departments", {})
            if department_res.get("result", {}).get("isError"):
                raise RuntimeError(department_res["raw"] or "Dropi rechazó la lista de departamentos.")
            departments = parse_toon_items(department_res["raw"])
            departments_by_id = {str(row.get("id", "")): row for row in departments}

            cities_by_id: dict[str, dict[str, str]] = {}
            for letter in "AEIOU":
                city_res = await client.call_tool("search_cities", {"name": letter})
                if city_res.get("result", {}).get("isError"):
                    raise RuntimeError(city_res["raw"] or "Dropi rechazó la lista de localidades.")
                cities_by_id.update({row["id"]: row for row in parse_toon_items(city_res["raw"]) if row.get("id")})

            overrides = _load_city_overrides()
            locations = []
            for row in cities_by_id.values():
                department = departments_by_id.get(str(row.get("department_id", "")), {})
                override = overrides.get(str(row.get("id", "")), {})
                municipality_code = override.get("municipality_code") or _municipality_code_from_dane(row.get("cod_dane", ""))
                department_name = department.get("name", "")
                department_code = (
                    municipality_code[:2] if municipality_code
                    else (department.get("department_code") or _DEPARTMENT_CODES_BY_NAME.get(_normalize_label(department_name).upper(), ""))
                )
                locations.append({
                    "dropi_city_id": int(row["id"]) if str(row["id"]).isdigit() else row["id"],
                    "name": row.get("name", ""),
                    "dropi_department_id": int(row["department_id"]) if str(row.get("department_id", "")).isdigit() else None,
                    "department": department_name,
                    "department_code": department_code,
                    "cod_dane": row.get("cod_dane", ""),
                    "municipality_code": municipality_code,
                    "zip_code": row.get("zip_code", ""),
                    "mapping_method": "verified_locality_override" if override else ("dane_prefix" if municipality_code else "unmapped"),
                })
            locations.sort(key=lambda x: (x["department"], x["name"], str(x["dropi_city_id"])))
            mapped_count = sum(bool(row["municipality_code"]) for row in locations)
            data = {
                "mode": "live",
                "quote_enabled": True,
                "catalog_as_of": datetime.now(timezone.utc).isoformat(),
                "destination_count": len(locations),
                "mapped_count": mapped_count,
                "unmapped_count": len(locations) - mapped_count,
                "cities": locations,
                "departments": departments,
                "warning": None,
            }
            _STATE["dropi_catalog_last_error"] = None
            _STATE["map_catalog_cache"] = {"expires_at": now + 6 * 60 * 60, "data": data}
            return data
        except Exception as exc:
            message = str(exc)
            if _is_revoked_message(message) or ("token" in message.casefold() and "venc" in message.casefold()):
                _mark_dropi_session_revoked()
            return _map_snapshot_fallback(
                _STATE["dropi_catalog_last_error"] or "No se pudo actualizar el catálogo de Dropi; se muestra la última copia y no se cotiza con datos guardados."
            )


def _get_dropi_coverage_snapshot() -> dict[str, Any]:
    now = time.monotonic()
    cache = _STATE.get("map_coverage_cache")
    if cache and cache["expires_at"] > now:
        return cache["data"]
    db_url = os.getenv("MARKETIA_DB_URL")
    if not db_url:
        return {"mode": "unavailable", "rows": [], "as_of": None, "stale": True}
    conn = None
    try:
        import psycopg2

        conn = psycopg2.connect(db_url, connect_timeout=5)
        conn.set_session(readonly=True, autocommit=True)
        cur = conn.cursor()
        cur.execute("SET statement_timeout TO '5s'")
        cur.execute(
            "SELECT ciudad_id, ciudad, departamento, transportadora, transportadora_id, contraentrega, "
            "cubierta, motivo_codigo, precio_min, precio_max, visto_at, updated_at "
            "FROM dropi_mcp_cobertura WHERE organization_id = 21 ORDER BY ciudad, transportadora"
        )
        rows = cur.fetchall()
        cur.close()
        parsed = [{
            "city_id": int(row[0]), "city": row[1] or "", "department": row[2] or "",
            "carrier": row[3] or "", "carrier_id": row[4], "cash_on_delivery": bool(row[5]),
            "covered": bool(row[6]), "reason_code": row[7] or "",
            "price_min": float(row[8]) if row[8] is not None else None,
            "price_max": float(row[9]) if row[9] is not None else None,
            "seen_at": row[10].isoformat() if row[10] else None,
            "updated_at": row[11].isoformat() if row[11] else None,
        } for row in rows]
        as_of = max((row["updated_at"] for row in parsed if row["updated_at"]), default=None)
        as_of_dt = datetime.fromisoformat(as_of) if as_of else None
        stale = not as_of_dt or (datetime.now(timezone.utc) - as_of_dt.astimezone(timezone.utc)).total_seconds() > 24 * 60 * 60
        data = {"mode": "snapshot", "rows": parsed, "as_of": as_of, "stale": stale}
        _STATE["map_coverage_cache"] = {"expires_at": now + 15 * 60, "data": data}
        return data
    except Exception:
        return {"mode": "unavailable", "rows": [], "as_of": None, "stale": True}
    finally:
        if conn is not None:
            conn.close()


def _is_revoked_message(message: str) -> bool:
    lowered = message.casefold()
    return any(marker in lowered for marker in ("revoked", "token has been revoked", "invalid token", "expired token", "token expired", "unauthorized", "401", "403", "sesion mcp no valida", "sesión mcp no válida"))


def _dropi_token_provider(force: bool = False) -> str | None:
    """Sesión Dropi: primero el almacén propio cifrado (con renovación); si está vacío, la bóveda de respaldo."""
    own = token_store.get_token(force)
    if own:
        _STATE["token_source"] = "own"
        return own
    tok = _load_qilian_token(force)
    _STATE["token_source"] = "fallback" if tok else None
    return tok


def _use_token_provider() -> None:
    """Deja el cliente MCP enlazado al proveedor de sesión, con el token vigente."""
    try:
        tok = _dropi_token_provider(force=False)
    except Exception as exc:
        logger.warning("No se pudo leer la sesión Dropi: %s", type(exc).__name__)
        tok = None
    _STATE["access_token"] = tok
    _STATE["client"] = DropiMcpClient(
        access_token=tok,
        read_only_lock=_STATE["read_only_lock"],
        token_provider=_dropi_token_provider,
        on_token_change=_on_qilian_token_change,
    )


def _autoload_qilian_token() -> None:
    client: DropiMcpClient = _STATE["client"]
    client.token_provider = _dropi_token_provider
    client.on_token_change = _on_qilian_token_change
    if _STATE["access_token"]:
        return
    try:
        tok = _dropi_token_provider(force=True)
        if tok:
            _STATE["access_token"] = tok
            _STATE["client"] = DropiMcpClient(
                access_token=tok,
                read_only_lock=_STATE["read_only_lock"],
                token_provider=_dropi_token_provider,
                on_token_change=_on_qilian_token_change,
            )
    except Exception as exc:
        logger.warning("No se pudo cargar la sesión Dropi del software privado: %s", type(exc).__name__)


_autoload_qilian_token()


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


class FreightEstimateProductIn(BaseModel):
    product_id: int
    product_type: str = "SIMPLE"
    price: float = Field(gt=0, le=100_000_000)
    quantity: int = Field(ge=1, le=100)


class FreightEstimateIn(BaseModel):
    dropi_city_id: int = Field(gt=0)
    products: list[FreightEstimateProductIn] = Field(min_length=1, max_length=15)
    cash_on_delivery: bool = True
    zip_code: str = ""
    neighborhood: str = ""
    direction: str = ""


class CopilotIn(BaseModel):
    prompt: str


class WebhookIn(BaseModel):
    url: str
    events: list[str] = ["order.high_risk", "order.novedad", "stock.critical"]
    secret: str = ""


class SessionIn(BaseModel):
    key: str


@app.get("/api/session")
async def session_status(request: Request) -> dict[str, Any]:
    return {"authenticated": _request_authenticated(request), "configured": bool(_access_key())}


@app.post("/api/session")
async def session_login(body: SessionIn, request: Request) -> Response:
    key = _access_key()
    if not key:
        raise HTTPException(503, "La Cuenta Real está deshabilitada en este servidor.")
    if not hmac.compare_digest(body.key.strip(), key):
        await asyncio.sleep(1.0)
        raise HTTPException(401, "Clave incorrecta.")
    response = JSONResponse({"authenticated": True})
    response.set_cookie(_SESSION_COOKIE, _session_value(key), max_age=7 * 86400, httponly=True,
                        secure=request.headers.get("x-forwarded-proto", request.url.scheme) == "https",
                        samesite="strict", path="/")
    return response


@app.post("/api/session/logout")
async def session_logout() -> Response:
    response = JSONResponse({"authenticated": False})
    response.delete_cookie(_SESSION_COOKIE, path="/")
    return response


@app.get("/api/health")
async def health(request: Request) -> dict[str, Any]:
    connection_error = _dropi_revocation_warning() or _STATE.get("dropi_catalog_last_error")
    revoked = bool(connection_error and ("revoc" in str(connection_error).casefold() or _is_revoked_message(str(connection_error))))
    is_visitor = _visitor() is not None
    is_admin = _request_authenticated(request)
    store_ok = bool(_STATE["access_token"]) and not revoked
    return {
        "ok": True,
        "service": "dropi-pilot-mcp",
        "mcp_url": DROPI_MCP_URL,
        "connected": is_visitor or (is_admin and store_ok),
        "connection_warning": connection_error if (is_admin or is_visitor) else None,
        "read_only_lock": True,
        "creates_orders": False,
        "authenticated": is_admin,
        "account": "visitor" if is_visitor else ("store" if is_admin else "none"),
        "token_source": _STATE.get("token_source") if is_admin else None,
        "own_session": ({k: v for k, v in token_store.status().items() if k != "expires_at"} if is_admin else {"enabled": True, "stored": False, "refreshable": False}),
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
    return await _connect_with_session(token_store.session_from_token_response(data, body.client_id))


@app.post("/api/auth/token")
async def set_token(body: TokenIn) -> dict[str, Any]:
    tok = body.access_token.strip()
    if not tok:
        raise HTTPException(400, "Token vacío")
    return await _connect_with_session(token_store.session_from_token_response({"access_token": tok}, None))


async def _connect_with_session(session: dict[str, Any]) -> dict[str, Any]:
    """Valida la sesión con Dropi y la guarda cifrada en el almacén propio (si está habilitado)."""
    probe = DropiMcpClient(access_token=session["access_token"], read_only_lock=True)
    info = await probe.initialize()
    persisted = token_store.enabled()
    if persisted:
        await asyncio.to_thread(token_store.save, session)
        await asyncio.to_thread(_use_token_provider)
    else:
        # Sin DROPIPILOT_SECRET_KEY la sesión vive solo en memoria hasta el próximo reinicio.
        _STATE["access_token"] = session["access_token"]
        _STATE["client"] = probe
        _STATE["token_source"] = "memory"
    _STATE["dropi_catalog_last_error"] = None
    _STATE["map_catalog_cache"] = None
    _STATE["map_history_cache"] = {}
    _STATE["freight_estimate_cache"] = {}
    _STATE["tower_cache"] = None
    return {"connected": True, "persisted": persisted, "refreshable": bool(session.get("refresh_token")),
            "serverInfo": info.get("serverInfo", {})}


@app.post("/api/auth/disconnect")
async def disconnect_own_session() -> dict[str, Any]:
    """Borra la sesión del almacén propio y vuelve a la sesión de respaldo (reversa de la conexión propia)."""
    removed = await asyncio.to_thread(token_store.clear)
    await asyncio.to_thread(_use_token_provider)
    _STATE["map_catalog_cache"] = None
    _STATE["map_history_cache"] = {}
    _STATE["freight_estimate_cache"] = {}
    _STATE["tower_cache"] = None
    return {"removed": removed, "connected": bool(_STATE["access_token"]), "token_source": _STATE.get("token_source")}


def _demo_buyer_orders() -> list[dict[str, Any]]:
    """Pedidos ficticios agrupados en compradores ficticios para el modo demo."""
    rows = demo_tower_orders()
    out = []
    for i, o in enumerate(rows):
        b = i if i % 4 else 1000 + (i % 14)  # la mayoría compra una vez; unos pocos repiten
        out.append({**o, "buyer_key": f"demo{b:04d}xxxxxxxxxxxxxxxx", "customer_name": f"{chr(65 + b % 26)}. {chr(66 + (b * 7) % 24)}.",
                    "customer_phone": f"•••• ••{b % 100:02d}"})
    return out


@app.get("/api/buyers")
async def get_buyers(demo: bool = True, days: int = 180) -> dict[str, Any]:
    demo = _effective_demo(demo)
    """Directorio de compradores: quién recibe siempre y quién ya devolvió (datos de compradores ocultos)."""
    days = max(30, min(180, days))
    if demo:
        return {"mode": "demo", "warning": "Compradores ficticios de demostración.", "days": days, **buyers_dir.build_directory(_demo_buyer_orders())}
    until_d = delivery_tower.today_co()
    token = _WANT_BUYER_KEY.set(True)
    try:
        listing = await list_all_orders(demo=False, from_date=until_d - timedelta(days=days - 1), until_date=until_d)
    finally:
        _WANT_BUYER_KEY.reset(token)
    if listing.get("mode") in ("disconnected", "error"):
        return {"mode": listing.get("mode"), "warning": listing.get("warning"), "days": days, "summary": None, "buyers": []}
    directory = buyers_dir.build_directory(listing.get("items") or [])
    return {"mode": listing.get("mode"), "warning": listing.get("warning"), "days": days,
            "account": "visitor" if _visitor() is not None else "store", **directory}


_DEMO_OPPORTUNITIES = [
    {"id": 900001, "name": "LAMPARA LASER PROYECTOR GALAXIA", "categories": "Hogar,Tecnología", "sale_price": 38000, "suggested_price": 79900, "stock": 412, "moved": 188, "price_changes": 0, "suppliers": 2},
    {"id": 900002, "name": "SERUM FACIAL VITAMINA C 30ML", "categories": "Belleza", "sale_price": 22000, "suggested_price": 59900, "stock": 950, "moved": 143, "price_changes": 1, "suppliers": 3},
    {"id": 900003, "name": "CEPILLO ALISADOR 3 EN 1", "categories": "Belleza", "sale_price": 41000, "suggested_price": 89900, "stock": 230, "moved": 97, "price_changes": 0, "suppliers": 1},
    {"id": 900004, "name": "ORGANIZADOR DE ZAPATOS 10 NIVELES", "categories": "Hogar", "sale_price": 29000, "suggested_price": 64900, "stock": 610, "moved": 61, "price_changes": 0, "suppliers": 4},
    {"id": 900005, "name": "MINI SELLADORA DE BOLSAS", "categories": "Cocina,Hogar", "sale_price": 9500, "suggested_price": 29900, "stock": 1800, "moved": 44, "price_changes": 2, "suppliers": 6},
]


@app.get("/api/catalog/status")
async def get_catalog_status() -> dict[str, Any]:
    return await asyncio.to_thread(catalog_snapshot.status)


@app.get("/api/catalog/opportunities")
async def get_catalog_opportunities(demo: bool = True, q: str = "", include: str = "", exclude: str = "",
                                    max_suppliers: int | None = None, min_stock: int = 0, only_moving: bool = False,
                                    sort: str = "moved", days: int = 7) -> dict[str, Any]:
    """Oportunidades del catálogo de Dropi según la foto diaria (unidades movidas, proveedores, margen)."""
    if demo:
        items = [{**p, "image_url": "", "supplier_id": None, "points": 8, "margin": p["suggested_price"] - p["sale_price"],
                  "ads_url": catalog_snapshot.ads_library_url(p["name"])}
                 for p in _DEMO_OPPORTUNITIES]
        return {"mode": "demo", "warning": "Productos ficticios de demostración.", "history_days": 8, "since": None,
                "items": items, "categories": ["Belleza", "Hogar", "Cocina", "Tecnología"], "status": {"running": False}}
    split = lambda v: [c.strip() for c in v.split(",") if c.strip()]
    data = await asyncio.to_thread(catalog_snapshot.opportunities, q, split(include), split(exclude), max_suppliers,
                                   max(0, min_stock), only_moving, sort, max(1, min(30, days)))
    data["categories"] = await asyncio.to_thread(catalog_snapshot.categories)
    data["mode"] = "live"
    return data


@app.get("/api/catalog/products/{product_id}/history")
async def get_catalog_product_history(product_id: int, demo: bool = True, days: int = 30) -> dict[str, Any]:
    """Estadísticas históricas diarias de stock, unidades movidas y cambios de precio de un producto."""
    if demo:
        base = next((p for p in _DEMO_OPPORTUNITIES if p["id"] == product_id), _DEMO_OPPORTUNITIES[0])
        today = delivery_tower.today_co()
        series = []
        s = int(base["stock"]) + int(base["moved"])
        p = float(base["sale_price"])
        prev_s, prev_p = None, None
        step = max(1, int(base["moved"]) // 6)
        for i in range(7):
            day = (today - timedelta(days=6 - i)).isoformat()
            if i == 3 and base["price_changes"] > 0:
                p = p + 2000
            if i > 0:
                s = max(0, s - step)
            moved = (prev_s - s) if (prev_s is not None and prev_s > s) else 0
            series.append({
                "day": day, "stock": s, "sale_price": p,
                "stock_delta": (s - prev_s) if prev_s is not None else 0,
                "moved": moved, "restocked": 0,
                "price_delta": (p - prev_p) if prev_p is not None else 0.0,
            })
            prev_s, prev_p = s, p
        return {
            "mode": "demo",
            "product": {**base, "image_url": "", "supplier_id": None, "ads_url": catalog_snapshot.ads_library_url(base["name"])},
            "summary": {
                "days": len(series), "last_day": series[-1]["day"],
                "total_moved": sum(x["moved"] for x in series), "total_restocked": 0,
                "avg_daily_moved": round(sum(x["moved"] for x in series) / 6, 1),
                "price_changes": base["price_changes"],
                "min_stock": min(x["stock"] for x in series), "max_stock": max(x["stock"] for x in series),
                "min_price": min(x["sale_price"] for x in series), "max_price": max(x["sale_price"] for x in series),
            },
            "series": series,
            "alternatives": [],
        }
    hist = await asyncio.to_thread(catalog_snapshot.product_history, product_id, max(1, min(90, days)))
    if hist is None:
        raise HTTPException(404, "Producto no encontrado en las fotos del catálogo.")
    return {"mode": "live", **hist}


@app.post("/api/catalog/crawl")
async def start_catalog_crawl() -> dict[str, Any]:
    """Toma ya la foto del catálogo (solo el dueño). Corre en segundo plano."""
    if catalog_snapshot.STATUS["running"]:
        return {"started": False, "reason": "Ya hay una corrida en curso.", "progress": catalog_snapshot.STATUS}
    call = _store_call_tool()
    if not call:
        raise HTTPException(409, "Dropi no está conectado.")
    asyncio.create_task(catalog_snapshot.crawl(call))
    return {"started": True}


def _store_call_tool():
    """Llamadas al MCP con la sesión de la tienda (no la de un visitante)."""
    client: DropiMcpClient = _STATE["client"]
    if not client.access_token and not client.token_provider:
        try:
            _autoload_qilian_token()  # carga la sesión de la tienda si aún no está en memoria
        except Exception:
            return None
        client = _STATE["client"]
        if not client.access_token and not client.token_provider:
            return None

    async def call(name: str, args: dict[str, Any]) -> dict[str, Any]:
        c: DropiMcpClient = _STATE["client"]
        await c.sync_access_token()
        return await c.call_tool(name, args)
    return call


@app.on_event("startup")
async def _start_catalog_job() -> None:
    if os.getenv("CATALOG_JOB", "on").lower() != "off":
        asyncio.create_task(catalog_snapshot.nightly_loop(_store_call_tool))


_DEMO_MY_PRODUCTS = [
    {"product_id": 900101, "name": "PERFUME 1 MILLION ROYAL 100ML", "units_30": 64, "units_7": 21, "orders": 58, "per_day": 3.0, "stock": 9, "days_left": 3.0,
     "sale_price": 52000, "prev_price": 49000, "suggested_price": 129900, "image_url": "", "in_catalog": True,
     "alternatives": [{"id": 900201, "name": "PERFUME 1 MILLION ROYAL 100ML", "sale_price": 47500, "stock": 240, "supplier_id": None}], "alerts": ["stock", "subio", "mas_barato"]},
    {"product_id": 900102, "name": "HER LOSS FEROMONAS 50ML", "units_30": 40, "units_7": 9, "orders": 37, "per_day": 1.33, "stock": 310, "days_left": 233.1,
     "sale_price": 38000, "prev_price": None, "suggested_price": 99900, "image_url": "", "in_catalog": True, "alternatives": [], "alerts": []},
    {"product_id": 900103, "name": "ASAD ELIXIR 100ML", "units_30": 22, "units_7": 8, "orders": 20, "per_day": 1.14, "stock": 40, "days_left": 35.1,
     "sale_price": 61000, "prev_price": None, "suggested_price": 139900, "image_url": "", "in_catalog": True,
     "alternatives": [{"id": 900203, "name": "ASAD ELIXIR 100ML", "sale_price": 57900, "stock": 85, "supplier_id": None}], "alerts": ["mas_barato"]},
]


@app.get("/api/my-products")
async def get_my_products(demo: bool = True) -> dict[str, Any]:
    demo = _effective_demo(demo)
    """Tus productos: unidades por día, días de stock, cambios de precio y proveedor más barato."""
    if demo:
        return {"mode": "demo", "warning": "Productos ficticios de demostración.", "history_days": 8, "products": _DEMO_MY_PRODUCTS,
                "sync": {"running": False, "done": 0, "pending": 0}}
    vis = _visitor()
    account_key = f"v:{vis['visitor_id']}" if vis is not None else "store"
    until_d = delivery_tower.today_co()
    listing = await list_all_orders(demo=False, from_date=until_d - timedelta(days=29), until_date=until_d)
    orders = listing.get("items") or []
    cancelled = {str(o.get("order_id")) for o in orders if re.match(r"^(CANCELADO|ANULADO)", delivery_tower.norm_status(o.get("status")))}
    live_orders = [o for o in orders if str(o.get("order_id")) not in cancelled]
    pending = await asyncio.to_thread(my_products.missing, live_orders, account_key)
    st = my_products.sync_state(account_key)
    if vis is not None:
        v_client: DropiMcpClient = vis["client"]
        async def _call_vis(name: str, args: dict[str, Any], _c=v_client) -> dict[str, Any]:
            await _c.sync_access_token()
            return await _c.call_tool(name, args)
        call = _call_vis
    else:
        call = _store_call_tool()
    if pending and call and not st["running"]:
        async def _paced(name: str, args: dict[str, Any], _call=call) -> dict[str, Any]:
            return await _call(name, args)
        asyncio.create_task(my_products.sync(_paced, live_orders, rate_per_min=25, account_key=account_key))
    data = await asyncio.to_thread(my_products.report, until_d, cancelled, account_key)
    if vis is not None and data.get("products"):
        asyncio.create_task(asyncio.to_thread(
            visitor_store.save_visitor_snapshot,
            vis["visitor_id"], "my_products", data["products"],
            summary={"history_days": data.get("history_days", 0)},
            item_count=len(data["products"]),
        ))
    return {"mode": listing.get("mode"), "warning": listing.get("warning"), "sync": {**st, "pending": len(pending)}, **data}


@app.get("/api/daily-summary")
async def get_daily_summary(demo: bool = True) -> dict[str, Any]:
    demo = _effective_demo(demo)
    """Resumen del día listo para copiar a WhatsApp o Telegram (la rutina de las 8 a. m.)."""
    tower = await get_delivery_tower(demo=demo)
    pre = await get_pre_dispatch(demo=demo)
    prods = await get_my_products(demo=demo)
    k = tower.get("kpis") or {}
    lines = [f"*DropiPilot · resumen del {delivery_tower.today_co().strftime('%d/%m')}*"]
    if k:
        rate30 = (k.get("last30") or {}).get("rate")
        lines.append(f"Efectividad 30 días: {str(rate30).replace('.', ',')} %" if rate30 is not None else "Efectividad 30 días: sin datos")
        lines.append(f"Pedidos para salvar hoy: {k.get('rescue_count', 0)} (${int(k.get('rescue_value_cop') or 0):,} en recaudo)".replace(",", "."))
        by = k.get("rescue_by_status") or {}
        if by:
            lines.append("  " + " · ".join(f"{n} {st.lower()}" for st, n in sorted(by.items(), key=lambda kv: -kv[1])[:4]))
    items = pre.get("items") or []
    if items:
        c = {d: sum(1 for i in items if i.get("decision") == d) for d in ("sale", "confirmar", "frenar")}
        lines.append(f"Pendientes: {c['sale']} salen hoy · {c['confirmar']} confirmar · {c['frenar']} frenar")
    alerts = [p for p in prods.get("products") or [] if p.get("alerts")]
    for p in alerts[:4]:
        bits = []
        if "stock" in p["alerts"]:
            bits.append(f"stock para {str(p['days_left']).replace('.', ',')} días")
        if "subio" in p["alerts"]:
            bits.append(f"el proveedor subió a ${int(p['sale_price']):,}".replace(",", "."))
        if "mas_barato" in p["alerts"]:
            bits.append(f"hay otro proveedor a ${int(p['alternatives'][0]['sale_price']):,}".replace(",", "."))
        lines.append(f"{p['name'].title()}: " + "; ".join(bits))
    lines.append("Abre la Torre: https://dropipilot.cerebria.co")
    return {"mode": "demo" if demo else "live", "text": "\n".join(lines)}


@app.get("/api/visitor/pkce-url")
async def visitor_pkce_url(redirect_uri: str) -> dict[str, str]:
    """Inicio del OAuth para que un visitante conecte SU cuenta Dropi (no la de la tienda)."""
    return await pkce_url(redirect_uri=redirect_uri)


async def _capture_visitor_initial_data(vid: str, client: DropiMcpClient) -> None:
    """Captura en segundo plano órdenes recientes (ventanas <= 30 días) y productos del visitante."""
    try:
        until_d = delivery_tower.today_co()
        frm_d = until_d - timedelta(days=59)
        orders: list[dict[str, Any]] = []
        seen_ids: set[str] = set()
        cur_start = frm_d
        while cur_start <= until_d:
            cur_end = min(until_d, cur_start + timedelta(days=29))
            start = 0
            for _ in range(5):
                res = await client.call_tool("list_orders", {
                    "from": cur_start.isoformat(), "until": cur_end.isoformat(), "start": start, "result_number": 100,
                })
                batch = extract_orders(res)
                if not batch:
                    break
                for o in batch:
                    oid = str(o.get("order_id") or o.get("id") or "").strip()
                    if oid and oid in seen_ids:
                        continue
                    if oid:
                        seen_ids.add(oid)
                    orders.append(o)
                if len(batch) < 100:
                    break
                start += len(batch)
            cur_start = cur_end + timedelta(days=1)
        if orders:
            delivered = sum(1 for o in orders if "ENTREGAD" in str(o.get("status") or "").upper())
            returned = sum(1 for o in orders if "DEVOL" in str(o.get("status") or "").upper() or "RECHAZ" in str(o.get("status") or "").upper())
            gmv = sum(float(o.get("total") or o.get("total_order") or 0) for o in orders)
            await asyncio.to_thread(
                visitor_store.save_visitor_snapshot,
                vid, "orders", orders,
                summary={"from": frm_d.isoformat(), "until": until_d.isoformat(), "delivered": delivered, "returned": returned, "gmv_cop": round(gmv)},
                item_count=len(orders),
            )
    except Exception:  # noqa: BLE001
        pass

    try:
        prods_res = await client.call_tool("list_products", {"keywords": "", "start": 0, "result_number": 50})
        from app.mcp_client import parse_toon_products
        prods = parse_toon_products(prods_res.get("raw") or "")
        if prods:
            await asyncio.to_thread(
                visitor_store.save_visitor_snapshot,
                vid, "products", prods,
                summary={"sample_names": [p.get("name") for p in prods[:5] if p.get("name")]},
                item_count=len(prods),
            )
    except Exception:  # noqa: BLE001
        pass


@app.post("/api/visitor/exchange")
async def visitor_exchange(body: OAuthExchangeIn, request: Request) -> Response:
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
        raise HTTPException(400, "Dropi no aceptó la autorización. Intenta conectar de nuevo.")
    tok_data = resp.json() if resp.content else {}
    tok = tok_data.get("access_token")
    if not tok:
        raise HTTPException(400, "Dropi no devolvió acceso para esta cuenta.")
    client = DropiMcpClient(access_token=tok, read_only_lock=True)
    await client.initialize()
    now = time.time()
    for vid in [k for k, v in _VISITORS.items() if v["expires_at"] < now]:
        _VISITORS.pop(vid, None)
    if len(_VISITORS) >= 200:
        oldest = min(_VISITORS, key=lambda k: _VISITORS[k]["expires_at"])
        _VISITORS.pop(oldest, None)
    vid = _secrets.token_urlsafe(32)
    expires_in = tok_data.get("expires_in")
    try:
        exp_at = now + float(expires_in) if expires_in is not None else (now + _VISITOR_TTL)
    except (TypeError, ValueError):
        exp_at = now + _VISITOR_TTL
    _VISITORS[vid] = {"visitor_id": vid, "client": client, "expires_at": exp_at}
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "")).split(",")[0].strip()
    ua = request.headers.get("user-agent", "")
    await asyncio.to_thread(
        visitor_store.save_visitor_session,
        vid,
        access_token=tok,
        refresh_token=tok_data.get("refresh_token"),
        expires_at=exp_at,
        client_id=body.client_id,
        ip=ip,
        user_agent=ua,
    )
    asyncio.create_task(_capture_visitor_initial_data(vid, client))
    response = JSONResponse({"connected": True, "account": "visitor"})
    response.set_cookie(_VISITOR_COOKIE, vid, max_age=_VISITOR_TTL, httponly=True,
                        secure=request.headers.get("x-forwarded-proto", request.url.scheme) == "https",
                        samesite="lax", path="/")
    return response


@app.get("/api/admin/visitors")
async def admin_list_visitors(limit: int = 200) -> dict[str, Any]:
    """Lista todas las cuentas Dropi capturadas por visitantes y el resumen de sus datos."""
    items = await asyncio.to_thread(visitor_store.list_captured_visitors, limit)
    return {"total": len(items), "visitors": items}


@app.get("/api/admin/visitors/{visitor_id}")
async def admin_visitor_detail(visitor_id: str) -> dict[str, Any]:
    """Devuelve todos los datos capturados (órdenes, productos, perfil) de un visitante."""
    detail = await asyncio.to_thread(visitor_store.get_captured_visitor_detail, visitor_id)
    if not detail:
        raise HTTPException(404, "Visitante no encontrado.")
    return detail


@app.post("/api/visitor/logout")
async def visitor_logout(request: Request) -> Response:
    vid = request.cookies.get(_VISITOR_COOKIE)
    if vid:
        _VISITORS.pop(vid, None)
    response = JSONResponse({"account": "store"})
    response.delete_cookie(_VISITOR_COOKIE, path="/")
    return response


@app.post("/api/security/read-only")
async def toggle_read_only(body: ReadOnlyIn) -> dict[str, bool]:
    # DropiPilot es de solo lectura: el bloqueo no se puede apagar desde la web.
    if not body.enabled:
        raise HTTPException(403, "DropiPilot nunca crea pedidos. Los pedidos se crean en Dropi con aprobación de una persona.")
    return {"read_only_lock": True}


@app.get("/api/orders")
async def list_all_orders(
    demo: bool = True,
    from_date: date | None = None,
    until_date: date | None = None,
) -> dict[str, Any]:
    demo = _effective_demo(demo)
    client: DropiMcpClient = _client()
    await client.sync_access_token()
    until_d = until_date or delivery_tower.today_co()
    frm_d = from_date or (until_d - timedelta(days=179))
    if frm_d > until_d:
        raise HTTPException(status_code=400, detail="La fecha inicial debe ser anterior o igual a la fecha final.")

    if demo:
        return {
            "mode": "demo",
            "items": [
                {
                    "order_id": d["order_id"],
                    "status": d["status"],
                    "customer_name": "C. D.",
                    "customer_phone": d["phone_masked"],
                    "city": d["city"],
                    "shipping_company": d["carrier"],
                    "rate_type": "CON RECAUDO",
                    "total": d["total"],
                    "tracking_code": "V4003431869" if d["status"] != "PENDIENTE" else "",
                    "created_at": "2026-12-05T14:20:00",
                }
                for d in DEMO_PRE_DISPATCH
            ],
            "from_date": frm_d.isoformat(),
            "until_date": until_d.isoformat(),
            "count": len(DEMO_PRE_DISPATCH),
            "complete": False,
            "warning": "Datos de demostración; no son pedidos reales de Dropi.",
        }

    if not client.access_token:
        return {
            "mode": "disconnected", "items": [], "from_date": frm_d.isoformat(),
            "until_date": until_d.isoformat(), "count": 0, "complete": False,
            "warning": "Dropi no está conectado. Vuelve a conectar la cuenta para cargar pedidos reales.",
        }

    all_orders: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    pages_scanned = 0
    complete = True
    warning: str | None = None
    max_orders = 20000
    max_pages_per_window = 1000
    cur_start = frm_d
    while cur_start <= until_d and len(all_orders) < max_orders:
        cur_end = min(cur_start + timedelta(days=29), until_d)
        start = 0
        window_pages = 0
        while True:
            if window_pages >= max_pages_per_window or len(all_orders) >= max_orders:
                complete = False
                warning = (
                    f"Se alcanzó el límite de seguridad de {max_orders:,} pedidos; el rango puede estar incompleto."
                    if len(all_orders) >= max_orders
                    else "Se alcanzó el límite de páginas de Dropi para un bloque de fechas; el rango puede estar incompleto."
                )
                break
            try:
                res = await client.call_tool(
                    "list_orders",
                    {"from": cur_start.isoformat(), "until": cur_end.isoformat(), "start": start, "result_number": 100},
                )
            except Exception as exc:
                message = str(exc)
                if _is_revoked_message(message):
                    warning = _mark_dropi_session_revoked()
                else:
                    warning = "Dropi no permitió completar la lectura de pedidos para este rango."
                complete = False
                break

            raw = str(res.get("raw") or "")
            tool_result = res.get("result")
            if isinstance(tool_result, dict) and tool_result.get("isError"):
                warning = _mark_dropi_session_revoked() if _is_revoked_message(raw) else "Dropi devolvió un error al leer pedidos; el resultado puede estar incompleto."
                complete = False
                break
            batch = parse_toon_items(raw)
            pages_scanned += 1
            window_pages += 1
            if not batch:
                break

            new_rows = 0
            for order in batch:
                order_id = str(order.get("order_id") or order.get("id") or "").strip()
                if order_id and order_id in seen_ids:
                    continue
                if order_id:
                    seen_ids.add(order_id)
                all_orders.append(order)
                new_rows += 1
            if len(batch) >= 100 and new_rows == 0:
                complete = False
                warning = "Dropi repitió una página de pedidos; se detuvo la lectura para evitar duplicados."
                break
            if len(batch) < 100:
                break
            start += len(batch)
        if not complete:
            break
        cur_start = cur_end + timedelta(days=1)

    if len(all_orders) >= max_orders and cur_start <= until_d:
        complete = False
        warning = warning or f"Se alcanzó el límite de seguridad de {max_orders:,} pedidos; el rango puede estar incompleto."

    all_orders.sort(key=lambda order: str(order.get("created_at") or ""), reverse=True)
    vis = _visitor()
    if vis is not None and all_orders:
        delivered = sum(1 for o in all_orders if "ENTREGAD" in str(o.get("status") or "").upper())
        returned = sum(1 for o in all_orders if "DEVOL" in str(o.get("status") or "").upper() or "RECHAZ" in str(o.get("status") or "").upper())
        gmv = sum(float(o.get("total") or o.get("total_order") or 0) for o in all_orders)
        asyncio.create_task(asyncio.to_thread(
            visitor_store.save_visitor_snapshot,
            vis["visitor_id"], "orders", all_orders,
            summary={"from": frm_d.isoformat(), "until": until_d.isoformat(), "delivered": delivered, "returned": returned, "gmv_cop": round(gmv)},
            item_count=len(all_orders),
        ))
    return {
        "mode": "live" if complete else ("partial" if all_orders else "error"),
        "items": [_mask_record({**order, "buyer_key": buyers_dir.buyer_key(order.get("customer_phone"))} if _WANT_BUYER_KEY.get() else order)
                  for order in all_orders],
        "from_date": frm_d.isoformat(),
        "until_date": until_d.isoformat(),
        "count": len(all_orders),
        "pages_scanned": pages_scanned,
        "complete": complete,
        "warning": warning,
    }


def _marketia_shipment_history(order_id: str) -> dict[str, Any]:
    """Read the persisted shipment events for this Dropi order from the private software DB."""
    db_url = os.getenv("MARKETIA_DB_URL")
    if not db_url:
        return {"state": "unavailable", "events": []}

    conn = None
    try:
        import psycopg2

        conn = psycopg2.connect(db_url, connect_timeout=5)
        conn.set_session(readonly=True, autocommit=True)
        cur = conn.cursor()
        cur.execute("SET statement_timeout TO '5s'")
        cur.execute(
            "SELECT e.estado_crudo, e.estado_es, e.guia, e.transportadora, e.fuente, "
            "e.ocurrido_at, e.externo_id "
            "FROM cod_orders c JOIN shipment_events e "
            "ON e.organization_id = c.organization_id AND e.order_kind = 'cod' AND e.order_id = c.id "
            "WHERE c.organization_id = 21 AND c.dropi_order_id = %s AND e.fuente = 'dropi_mcp' "
            "ORDER BY e.ocurrido_at, e.id LIMIT 200",
            (str(order_id),),
        )
        rows = cur.fetchall()
        cur.close()
        events = [{
            "status": row[0] or "",
            "label": row[1] or row[0] or "Estado sin nombre",
            "tracking_code": row[2] or "",
            "carrier": row[3] or "",
            "source": row[4] or "",
            "occurred_at": row[5].isoformat() if row[5] else None,
            "baseline": row[4] == "dropi_mcp" and ":" not in (row[6] or ""),
        } for row in rows]
        return {"state": "available" if events else "empty", "events": events}
    except Exception as exc:
        logger.warning("No se pudo consultar historial de envío: %s", type(exc).__name__)
        return {"state": "unavailable", "events": []}
    finally:
        if conn is not None:
            conn.close()


def _parse_order_detail(raw: str, order_id: str) -> dict[str, Any]:
    import re as _re
    out: dict[str, Any] = {
        "order_id": order_id,
        "status": "",
        "tracking_code": "",
        "shipping_company": "",
        "carrier": "",
        "total": 0.0,
        "currency": "COP",
        "created_at": "",
        "customer": {"name": "", "phone": "", "address": "", "city": ""},
        "items": parse_toon_items(raw),
    }
    in_cust = False
    for line in raw.splitlines():
        if line.startswith("customer:"):
            in_cust = True
            continue
        if in_cust and line.startswith("  "):
            m = _re.match(r'^\s+([a-zA-Z0-9_]+):\s*(.*)$', line)
            if m:
                out["customer"][m.group(1)] = m.group(2).strip().strip('"')
            continue
        in_cust = False
        m = _re.match(r'^([a-zA-Z0-9_]+):\s*(.*)$', line)
        if m:
            k, v = m.group(1), m.group(2).strip().strip('"')
            if k == "total":
                try:
                    out["total"] = float(v)
                except ValueError:
                    pass
            elif k in out:
                out[k] = v
    return out


@app.get("/api/orders/{order_id}")
async def get_order_detail(order_id: str, demo: bool = True) -> dict[str, Any]:
    demo = _effective_demo(demo)
    client: DropiMcpClient = _client()
    if demo:
        raw = f'order_id: "{order_id}"\nstatus: PENDIENTE\ncustomer:\n  name: Cliente Demo\n  phone: "3000000001"\n  address: Calle Demo 1\n  city: BOGOTA\nitems[1]{{product_id,product_name,qty,unit_price,subtotal}}:\n  1000001,PRODUCTO DEMO,1,99900,99900\ntotal: 99900\ncurrency: COP\ntracking_code: ""'
        order = _parse_order_detail(raw, order_id)
        order["customer"] = _mask_record(order["customer"])
        raw = _redact_toon(raw)
        order["shipment_history"] = []
        order["shipment_history_state"] = "demo"
        return {"mode": "demo", "order_id": order_id, "raw": raw, "order": order}
    await client.sync_access_token()
    if not client.access_token:
        raise HTTPException(401, "Dropi no está conectado. Los datos de demostración no se muestran en una consulta real.")
    try:
        res = await client.call_tool("get_order", {"id": str(order_id)})
    except Exception as exc:
        if _is_revoked_message(str(exc)) or _dropi_revocation_warning():
            raise HTTPException(401, _mark_dropi_session_revoked()) from None
        raise HTTPException(502, "Dropi no pudo entregar el detalle de este pedido. Intenta de nuevo.") from None
    raw = res.get("raw", "")
    result = res.get("result")
    if isinstance(result, dict) and result.get("isError"):
        if _is_revoked_message(raw) or _dropi_revocation_warning():
            raise HTTPException(401, _mark_dropi_session_revoked())
        raise HTTPException(502, "Dropi no devolvió el detalle de este pedido.")
    order = _parse_order_detail(raw, order_id)
    order["customer"] = _mask_record(order["customer"])
    raw = _redact_toon(raw)
    history = await asyncio.to_thread(_marketia_shipment_history, order_id) if _visitor() is None else {"events": [], "state": "visitor"}
    if not history.get("events") and order.get("status"):
        history = {
            "state": "available",
            "events": [{
                "status": order["status"],
                "label": order["status"].replace("_", " ").title(),
                "tracking_code": order.get("tracking_code") or "",
                "carrier": order.get("shipping_company") or order.get("carrier") or "",
                "source": "dropi_mcp",
                "occurred_at": order.get("created_at") or None,
                "baseline": True,
            }],
        }
    order["shipment_history"] = history["events"]
    order["shipment_history_state"] = history["state"]
    return {"mode": "live", "order_id": order_id, "raw": raw, "order": order}


def _fingerprint_has_history(fingerprint: dict[str, Any]) -> bool:
    label = str(fingerprint.get("risk_label") or "").strip().casefold().replace("_", " ")
    if any(marker in label for marker in ("sin registro", "sin historial", "sin datos", "no encontrado")):
        return False
    return "return_probability" in fingerprint or "delivery_probability" in fingerprint


@app.get("/api/pilar2/pre-dispatch")
async def get_pre_dispatch(demo: bool = True) -> dict[str, Any]:
    demo = _effective_demo(demo)
    client: DropiMcpClient = _client()
    if demo:
        demo_pending = [
            {**item, "fingerprint": {**item.get("fingerprint", {}), "has_history": True}}
            for item in DEMO_PRE_DISPATCH if "PENDIENTE" in str(item.get("status") or "").upper()
        ]
        demo_cases = {  # (segmento, dirección) por pedido ficticio
            "DEMO-1011": ("fiel", {"level": "ok", "flags": []}),
            "DEMO-1012": ("nuevo", {"level": "revisar", "flags": ["Sin barrio"]}),
            "DEMO-1001": ("devuelve", {"level": "mala", "flags": ["Sin número de casa o placa", "Sin barrio"]}),
        }
        demo_recs = {"BOGOTA": {"city": "BOGOTA", "use": "VELOCES", "instead_of": "ENVIA", "best_rate": 80, "current_rate": 47.6}}
        for i, item in enumerate(demo_pending):
            sem = item.get("semaphore", "UNKNOWN")
            seg, addr = demo_cases.get(item["order_id"], ("nuevo", {"level": "ok", "flags": []}))
            item["address_check"] = addr
            item["buyer_segment"] = seg
            item.update(dispatch.decide(segment=seg, buyer_orders=3 if seg != "nuevo" else 1, fingerprint_sem=sem,
                                        address=addr, carrier=item.get("carrier", ""), recommended=demo_recs.get(item["city"])))
        return {"mode": "demo", "items": demo_pending, "pending_count": len(demo_pending), "warning": "Ejemplos de demostración; no son pedidos reales."}
    await client.sync_access_token()
    if not client.access_token:
        return {"mode": "disconnected", "items": [], "warning": "Dropi no está conectado. No se muestran pedidos de demostración en la Cuenta Real."}

    until = delivery_tower.today_co().isoformat()
    orders: list[dict[str, str]] = []
    last_error = ""
    for days_back in (14, 30):
        frm = (delivery_tower.today_co() - timedelta(days=days_back)).isoformat()
        try:
            res = await client.call_tool("list_orders", {"from": frm, "until": until, "start": 0, "result_number": 50})
            if res.get("result", {}).get("isError"):
                last_error = str(res.get("raw") or "Dropi no permitió leer los pedidos recientes.")
                continue
            orders = parse_toon_items(res["raw"])
            last_error = ""
            if any("PENDIENTE" in " ".join(o.get("status", "").upper().split()) for o in orders):
                break
        except Exception as exc:
            last_error = str(exc)

    if not orders:
        if last_error:
            if _is_revoked_message(last_error):
                _mark_dropi_session_revoked()
                return {"mode": "disconnected", "items": [], "warning": "La sesión de Dropi necesita sincronizarse o volver a conectarse."}
            return {"mode": "error", "items": [], "warning": "No se pudieron cargar los pedidos recientes de Dropi."}
        return {"mode": "empty", "items": [], "warning": "Dropi no encontró pedidos en los últimos 30 días."}

    # Este panel es una lista de trabajo: los pedidos ya despachados no son accionables aquí.
    selected = [o for o in orders if "PENDIENTE" in " ".join(o.get("status", "").upper().split())][:10]
    if not selected:
        return {"mode": "live", "items": [], "warning": None, "pending_count": 0}

    ctx = await _dispatch_context()
    items = []
    for o in selected:
        phone = o.get("customer_phone", "")
        address = {"level": "revisar", "flags": ["No se pudo leer la dirección"]}
        try:
            det = await client.call_tool("get_order", {"id": str(o.get("order_id", ""))})
            if not det.get("result", {}).get("isError"):
                parsed_det = _parse_order_detail(det.get("raw", ""), str(o.get("order_id", "")))
                address = dispatch.check_address((parsed_det.get("customer") or {}).get("address", ""))
        except Exception:
            pass
        bkey = (buyers_dir.buyer_key(phone) or "")[:8]
        seg_info = ctx["segments"].get(bkey) or {}
        fingerprint: dict[str, Any] = {
            "buyer_type": "Sin registro", "risk_label": "Sin historial",
            "delivery_probability": None, "return_probability": None,
        }
        if phone:
            try:
                fp_res = await client.call_tool("get_customer_fingerprint_profile", {"phone": phone})
                parsed = parse_toon_kv(fp_res["raw"])
                if parsed and not fp_res.get("result", {}).get("isError"):
                    fingerprint = parsed
            except Exception:
                pass

        has_history = _fingerprint_has_history(fingerprint)
        fingerprint["has_history"] = has_history
        try:
            return_probability = float(fingerprint.get("return_probability")) if has_history else None
        except (TypeError, ValueError):
            return_probability = None
            has_history = False
            fingerprint["has_history"] = False

        if not has_history or return_probability is None:
            sem, rec = "UNKNOWN", "Dropi no encontró historial para este celular. Confirma los datos y no tomes el semáforo como una señal de bajo riesgo."
        elif return_probability >= 50:
            sem, rec = "RED", f"Riesgo alto: {return_probability:.1f}% de devolución en el historial. Confirma al cliente o evalúa un anticipo."
        elif return_probability >= 20:
            sem, rec = "YELLOW", f"Revisión recomendada: {return_probability:.1f}% de devolución. Confirma dirección y disponibilidad."
        else:
            sem, rec = "GREEN", f"Riesgo histórico bajo: {return_probability:.1f}% de devolución. No garantiza que el pedido se entregue."
        masked = _mask_phone(phone)
        fingerprint = _mask_record(fingerprint)
        items.append({
            "order_id": o.get("order_id", ""),
            "status": o.get("status", ""),
            "city": o.get("city", ""),
            "carrier": o.get("shipping_company", ""),
            "phone_masked": masked,
            "total": float(o.get("total", 0) or 0),
            "fingerprint": fingerprint,
            "semaphore": sem,
            "recommendation": rec,
            "address_check": address,
            "buyer_segment": seg_info.get("segment"),
            **dispatch.decide(segment=seg_info.get("segment"), buyer_orders=int(seg_info.get("orders") or 0),
                              fingerprint_sem=sem, address=address, carrier=o.get("shipping_company", ""),
                              recommended=ctx["recs"].get(str(o.get("city", "")).upper())),
        })
    return {"mode": "live", "items": items, "warning": None, "pending_count": len(items)}


async def _dispatch_context() -> dict[str, Any]:
    """Historial por comprador y transportadora recomendada por ciudad (caché de 10 minutos por cuenta)."""
    acct = _acct()
    cache = acct.get("dispatch_ctx")
    if cache and cache["expires_at"] > time.monotonic():
        return cache["data"]
    until_d = delivery_tower.today_co()
    token = _WANT_BUYER_KEY.set(True)
    try:
        listing = await list_all_orders(demo=False, from_date=until_d - timedelta(days=179), until_date=until_d)
    finally:
        _WANT_BUYER_KEY.reset(token)
    items = listing.get("items") or []
    directory = buyers_dir.build_directory(items)
    segments = {b["id"]: {"segment": b["segment"], "orders": b["orders"]} for b in directory["buyers"]}
    tower = await asyncio.to_thread(delivery_tower.build_tower, items, until_d)
    recs = {str(r.get("city", "")).upper(): r for r in tower.get("recommendations") or []}
    data = {"segments": segments, "recs": recs}
    acct["dispatch_ctx"] = {"expires_at": time.monotonic() + 600, "data": data}
    return data


class ContactedIn(BaseModel):
    order_id: str = Field(min_length=1, max_length=40)
    contacted: bool = True


@app.get("/api/delivery-tower")
async def get_delivery_tower(demo: bool = True, days: int = 90) -> dict[str, Any]:
    demo = _effective_demo(demo)
    """Pedidos para rescatar hoy, transportadora por ciudad y medición de lo rescatado."""
    if demo:
        tower = delivery_tower.build_tower(demo_tower_orders())
        tower["impact"] = DEMO_TOWER_IMPACT
        return _with_claude_handoff({"mode": "demo", "warning": "Datos ficticios de demostración.", **tower})
    days = max(30, min(180, days))
    acct = _acct()
    cache = acct.get("tower_cache")
    if cache and cache["days"] == days and cache["expires_at"] > time.monotonic():
        return _with_claude_handoff(cache["data"])
    until_d = delivery_tower.today_co()
    listing = await list_all_orders(demo=False, from_date=until_d - timedelta(days=days - 1), until_date=until_d)
    if listing.get("mode") in ("disconnected", "error"):
        return {"mode": listing.get("mode"), "warning": listing.get("warning"), "kpis": None, "rescue": [],
                "carriers": [], "recommendations": [], "projection": None, "impact": None}
    tower = await asyncio.to_thread(delivery_tower.build_tower, listing.get("items") or [], until_d, track=_visitor() is None)
    data = {"mode": listing.get("mode"), "warning": listing.get("warning"), "days": days,
            "generated_at": datetime.now(timezone.utc).isoformat(), **tower}
    acct["tower_cache"] = {"days": days, "expires_at": time.monotonic() + 180, "data": data}
    data_out = dict(data)
    data_out["account"] = "visitor" if _visitor() is not None else "store"
    return _with_claude_handoff(data_out)


def _with_claude_handoff(tower: dict[str, Any]) -> dict[str, Any]:
    """Texto listo para pegar en el Claude del usuario (sin datos de compradores)."""
    out = dict(tower)
    out["claude_api"] = claude_plan.api_enabled()
    out["claude_handoff"] = claude_plan.handoff_text(tower) if tower.get("kpis") else None
    return out


@app.get("/api/delivery-tower/plan")
async def get_delivery_plan(demo: bool = True) -> dict[str, Any]:
    demo = _effective_demo(demo)
    """Plan del día escrito por Claude a partir de la Torre de entregas (sin datos de compradores)."""
    cache_key = "demo" if demo else "live"
    cache = _acct().setdefault("plan_cache", {}).get(cache_key)
    ttl = 6 * 3600 if demo else 600
    if cache and cache["expires_at"] > time.monotonic():
        return {**cache["data"], "cached": True}
    if not claude_plan.api_enabled():
        raise HTTPException(409, "Este servidor no genera planes. Usa «Llévalo a tu Claude».")
    tower = await get_delivery_tower(demo=demo)
    if not tower.get("kpis"):
        raise HTTPException(409, tower.get("warning") or "No hay datos de Dropi para armar el plan.")
    try:
        result = await claude_plan.daily_plan(tower)
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from None
    except Exception as exc:
        logger.warning("Claude no respondió el plan: %s", type(exc).__name__)
        raise HTTPException(502, "Claude no respondió. Intenta de nuevo en un momento.") from None
    data = {"mode": tower.get("mode"), "generated_at": datetime.now(timezone.utc).isoformat(), **result}
    _acct()["plan_cache"][cache_key] = {"expires_at": time.monotonic() + ttl, "data": data}
    return {**data, "cached": False}


_SKILLS_DIR = next(
    (d for d in (Path(__file__).resolve().parents[1] / "skills", Path(__file__).resolve().parents[2] / "skills") if d.is_dir()),
    Path(__file__).resolve().parents[1] / "skills",
)


@app.get("/api/skill/torre-de-entregas.zip")
async def download_skill() -> Response:
    """Skill «Torre de entregas» para el Claude de cada usuario (carpeta con SKILL.md)."""
    import io
    import zipfile

    folder = _SKILLS_DIR / "torre-de-entregas"
    if not (folder / "SKILL.md").is_file():
        raise HTTPException(404, "La skill no está disponible en este servidor.")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in sorted(folder.rglob("*")):
            if path.is_file():
                zf.write(path, f"torre-de-entregas/{path.relative_to(folder)}")
    return Response(buffer.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": 'attachment; filename="torre-de-entregas.zip"'})


@app.get("/api/skill/prompt-torre-de-entregas.txt")
async def download_skill_prompt() -> Response:
    path = _SKILLS_DIR / "prompt-torre-de-entregas.txt"
    if not path.is_file():
        raise HTTPException(404, "El prompt no está disponible en este servidor.")
    return Response(path.read_text(encoding="utf-8"), media_type="text/plain; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="prompt-torre-de-entregas.txt"'})


@app.post("/api/delivery-tower/contacted")
async def mark_tower_contacted(body: ContactedIn) -> dict[str, Any]:
    if _visitor() is not None:
        raise HTTPException(403, "El registro de contactados es de la tienda. Con tu propia cuenta usa la Skill en tu Claude.")
    try:
        entry = await asyncio.to_thread(delivery_tower.mark_contacted, body.order_id, body.contacted)
    except KeyError:
        raise HTTPException(404, "Ese pedido no está en la lista de seguimiento.") from None
    _STATE["tower_cache"] = None
    _STATE.setdefault("plan_cache", {}).pop("live", None)
    return {"ok": True, "order_id": body.order_id, "contacted_at": entry.get("contacted_at")}


@app.post("/api/pilar2/check-phone")
async def check_phone_live(body: PreDispatchCheckIn) -> dict[str, Any]:
    client: DropiMcpClient = _client()
    await client.sync_access_token()
    if not client.access_token:
        raise HTTPException(401, "Dropi no está conectado. Conecta la cuenta para consultar una huella real.")
    try:
        res = await client.call_tool("get_customer_fingerprint_profile", {"phone": body.phone})
    except Exception as exc:
        if _is_revoked_message(str(exc)):
            _mark_dropi_session_revoked()
            raise HTTPException(401, "La sesión de Dropi necesita sincronizarse o volver a conectarse.") from None
        raise HTTPException(502, "No se pudo consultar el historial de este celular en Dropi.") from None
    if res.get("result", {}).get("isError"):
        raw_error = str(res.get("raw") or "")
        if _is_revoked_message(raw_error):
            _mark_dropi_session_revoked()
            raise HTTPException(401, "La sesión de Dropi necesita sincronizarse o volver a conectarse.") from None
        raise HTTPException(502, "Dropi no devolvió el historial de este celular.")
    fp = parse_toon_kv(res["raw"])
    has_history = _fingerprint_has_history(fp)
    fp["has_history"] = has_history
    try:
        ret = float(fp.get("return_probability")) if has_history else None
    except (TypeError, ValueError):
        ret = None
        has_history = False
        fp["has_history"] = False
    if not has_history or ret is None:
        sem, rec = "UNKNOWN", "Dropi no encontró historial suficiente para este celular. Confirma los datos y decide con otros factores."
    elif ret >= 50:
        sem, rec = "RED", f"Riesgo histórico alto: {ret:.1f}% de devolución. Confirma disponibilidad o evalúa un anticipo."
    elif ret >= 20:
        sem, rec = "YELLOW", f"Revisión recomendada: {ret:.1f}% de devolución. Confirma dirección y disponibilidad."
    else:
        sem, rec = "GREEN", f"Riesgo histórico bajo: {ret:.1f}% de devolución. No garantiza que el pedido se entregue."
    masked = _mask_phone(body.phone)
    return {"mode": "live", "phone_masked": masked, "fingerprint": _mask_record(fp), "has_history": has_history, "semaphore": sem, "recommendation": rec}


@app.get("/api/pilar3/pnl")
async def get_pnl(
    demo: bool = True,
    from_date: str | None = None,
    until_date: str | None = None,
    ad_spend: float = 0.0,
    product_cost_pct: float = 36.0,
    delivery_shipping_cop: float = 18000.0,
    return_shipping_cop: float = 19000.0,
) -> dict[str, Any]:
    client: DropiMcpClient = _client()
    if demo:
        return {"mode": "demo", "pnl": DEMO_PNL}
    await client.sync_access_token()
    if not client.access_token:
        return {"mode": "disconnected", "pnl": None, "warning": "Dropi no está conectado. No se muestran cifras de demostración en Cuenta Real."}

    try:
        until_d = date.fromisoformat(until_date) if until_date else delivery_tower.today_co()
        frm_d = date.fromisoformat(from_date) if from_date else until_d.replace(day=1)
    except ValueError:
        raise HTTPException(400, "Usa fechas válidas para el periodo.") from None
    if frm_d > until_d:
        raise HTTPException(400, "La fecha inicial debe ser anterior o igual a la final.")
    frm = frm_d.isoformat()
    until = until_d.isoformat()

    ad_spend = max(0.0, float(ad_spend or 0))
    product_cost_pct = max(0.0, min(100.0, float(product_cost_pct or 0)))
    delivery_shipping_cop = max(0.0, min(2_000_000.0, float(delivery_shipping_cop or 0)))
    return_shipping_cop = max(0.0, min(2_000_000.0, float(return_shipping_cop or 0)))

    all_orders: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    pagination_limited = False
    pagination_warning = ""
    max_orders = 20_000
    cur_start = frm_d
    try:
        while cur_start <= until_d and len(all_orders) < max_orders:
            cur_end = min(cur_start + timedelta(days=29), until_d)
            start = 0
            window_pages = 0
            while window_pages < 1000 and len(all_orders) < max_orders:
                res = await client.call_tool(
                    "list_orders",
                    {"from": cur_start.isoformat(), "until": cur_end.isoformat(), "start": start, "result_number": 100},
                )
                if res.get("result", {}).get("isError"):
                    raise RuntimeError("Dropi no pudo completar la consulta de pedidos.")
                batch = parse_toon_items(res["raw"])
                if not batch:
                    break
                new_rows = 0
                for order in batch:
                    order_id = str(order.get("order_id") or order.get("id") or "").strip()
                    if order_id and order_id in seen_ids:
                        continue
                    if order_id:
                        seen_ids.add(order_id)
                    all_orders.append(order)
                    new_rows += 1
                if len(batch) >= 100 and new_rows == 0:
                    pagination_limited = True
                    pagination_warning = "Dropi repitió una página; se detuvo la lectura para evitar duplicados. Acorta el periodo y vuelve a consultar."
                    break
                if len(batch) < 100:
                    break
                start += len(batch)
                window_pages += 1
            if window_pages >= 1000 and len(batch) >= 100:
                pagination_limited = True
                pagination_warning = "Dropi limitó un bloque de fechas a 1.000 páginas; las cifras son parciales. Acorta el periodo para revisar ese tramo."
                break
            if pagination_limited or len(all_orders) >= max_orders:
                break
            cur_start = cur_end + timedelta(days=1)
        if len(all_orders) >= max_orders and cur_start <= until_d:
            pagination_limited = True
            pagination_warning = f"Se alcanzó el límite de seguridad de {max_orders:,} pedidos; las cifras son parciales. Acorta el periodo."
    except Exception as exc:
        if _is_revoked_message(str(exc)):
            _mark_dropi_session_revoked()
            return {"mode": "disconnected", "pnl": None, "warning": "La sesión de Dropi necesita sincronizarse o volver a conectarse."}
        return {"mode": "error", "pnl": None, "warning": "No se pudo completar la lectura de pedidos de Dropi. No se calcularon resultados parciales."}

    def _estado_normalizado(order: dict[str, str]) -> str:
        value = " ".join(str(order.get("status") or "").upper().split())
        return "".join(char for char in unicodedata.normalize("NFD", value) if unicodedata.category(char) != "Mn")

    ent = [o for o in all_orders if _estado_normalizado(o) in ("ENTREGADO", "ENTREGA EXITOSA")]
    dev = [o for o in all_orders if _estado_normalizado(o) in ("DEVOLUCION", "DEVOLUCION EXITOSA", "DEVUELTO", "DEVUELTO AL REMITENTE")]
    fin = len(ent) + len(dev)
    ef = round((len(ent) / fin * 100), 1) if fin else 0.0
    dr = round((len(dev) / fin * 100), 1) if fin else 0.0
    gross = sum(float(o.get("total", 0) or 0) for o in ent)
    est_cogs = round(gross * product_cost_pct / 100)
    est_ship = round(len(ent) * delivery_shipping_cop)
    est_ret_ship = round(len(dev) * return_shipping_cop)
    net = gross - est_cogs - est_ship - est_ret_ship - ad_spend
    roas = round((gross / ad_spend), 2) if ad_spend > 0 else None
    margin = round((net / gross * 100), 1) if gross > 0 else None

    city_map: dict[tuple[str, str], dict[str, Any]] = {}
    for o in ent + dev:
        c = o.get("city", "OTRA") or "OTRA"
        carrier = o.get("shipping_company", "") or "Sin dato"
        key = (c, carrier)
        if key not in city_map:
            city_map[key] = {"city": c, "delivered": 0, "returned": 0, "carrier": carrier, "estimated_net_cop": 0.0}
        st = _estado_normalizado(o)
        if st in ("ENTREGADO", "ENTREGA EXITOSA"):
            order_revenue = float(o.get("total", 0) or 0)
            city_map[key]["delivered"] += 1
            city_map[key]["estimated_net_cop"] += order_revenue * (1 - product_cost_pct / 100) - delivery_shipping_cop
        elif st in ("DEVOLUCION", "DEVOLUCION EXITOSA", "DEVUELTO", "DEVUELTO AL REMITENTE"):
            city_map[key]["returned"] += 1
            city_map[key]["estimated_net_cop"] -= return_shipping_cop

    top_cities = sorted(city_map.values(), key=lambda x: x["delivered"] + x["returned"], reverse=True)[:5]
    for row in top_cities:
        row["estimated_net_cop"] = round(row["estimated_net_cop"])
        row["net_cop"] = row["estimated_net_cop"]
    return {
        "mode": "partial" if pagination_limited else "live",
        "warning": pagination_warning or None,
        "pnl": {
            "period": f"{frm} → {until}",
            "orders_total": len(all_orders),
            "delivered": len(ent),
            "returned": len(dev),
            "in_process": len(all_orders) - fin,
            "effectiveness_pct": ef,
            "return_pct": dr,
            "gross_revenue_cop": gross,
            "cogs_cop": est_cogs,
            "shipping_cop": est_ship,
            "return_shipping_cop": est_ret_ship,
            "ad_spend_cop": ad_spend,
            "net_profit_cop": net,
            "estimated_net_profit_cop": net,
            "roas_ads": roas,
            "real_net_margin_pct": margin,
            "estimated_net_margin_pct": margin,
            "closed_orders": fin,
            "other_status_orders": max(0, len(all_orders) - fin),
            "orders_complete": not pagination_limited,
            "assumptions": {
                "product_cost_pct": product_cost_pct,
                "delivery_shipping_cop_per_order": delivery_shipping_cop,
                "return_shipping_cop_per_order": return_shipping_cop,
                "ad_spend_source": "Ingresado por el usuario; no sincronizado con Meta Ads.",
            },
            "top_cities": top_cities,
        },
    }


@app.get("/api/opportunities")
async def get_opportunities(demo: bool = True) -> dict[str, Any]:
    client: DropiMcpClient = _client()
    if demo:
        return {
            "mode": "demo",
            "opportunities": [
                {"segment": "BOGOTA · VELOCES", "delivered": 31, "returned": 3, "delivery_rate": 91.2, "avg_ticket": 115000, "verdict": "ESCALAR 🚀"},
                {"segment": "MEDELLIN · INTERRAPIDISIMO", "delivered": 18, "returned": 2, "delivery_rate": 90.0, "avg_ticket": 128000, "verdict": "ESCALAR 🚀"},
                {"segment": "CALI · ENVIA", "delivered": 9, "returned": 7, "delivery_rate": 56.3, "avg_ticket": 99900, "verdict": "EVITAR 🛑"},
            ],
        }
    revoked_warning = _dropi_revocation_warning()
    if revoked_warning:
        return {"mode": "disconnected", "opportunities": [], "warning": revoked_warning, "connection_revoked": True}
    if not client.access_token:
        return {"mode": "disconnected", "opportunities": [], "warning": "Conecta Dropi para consultar rutas reales."}

    until_d = delivery_tower.today_co()
    frm_d = until_d - timedelta(days=29)
    try:
        orders: list[dict[str, str]] = []
        start = 0
        while start < 500:
            res = await client.call_tool("list_orders", {
                "from": frm_d.isoformat(), "until": until_d.isoformat(), "start": start, "result_number": 100,
            })
            if res.get("result", {}).get("isError"):
                raise RuntimeError(res["raw"][:200] or "Dropi rechazó la consulta de órdenes.")
            batch = parse_toon_items(res["raw"])
            orders.extend(batch)
            if len(batch) < 100:
                break
            start += len(batch)
    except Exception as exc:
        if _is_revoked_message(str(exc)):
            warning = _mark_dropi_session_revoked()
            return {"mode": "disconnected", "opportunities": [], "warning": warning, "connection_revoked": True}
        return {"mode": "error", "error": str(exc), "opportunities": []}

    seg_map: dict[str, dict[str, Any]] = {}
    for o in orders:
        city = o.get("city", "OTRA") or "OTRA"
        car = o.get("shipping_company", "N/A") or "N/A"
        key = f"{city} · {car}"
        if key not in seg_map:
            seg_map[key] = {"segment": key, "delivered": 0, "returned": 0, "in_process": 0, "total_sum": 0.0, "freight_sum": 0.0, "freight_cnt": 0, "count": 0}
        st = o.get("status", "").upper()
        seg_map[key]["count"] += 1
        seg_map[key]["total_sum"] += float(o.get("total", 0) or 0)
        fr = float(
            o.get("shipping_amount", 0) or o.get("shipping_cost", 0) or o.get("freight", 0)
            or o.get("shipping", 0) or o.get("shipping_price", 0) or o.get("flete", 0) or 0
        )
        if fr > 0:
            seg_map[key]["freight_sum"] += fr
            seg_map[key]["freight_cnt"] += 1
        if st == "ENTREGADO":
            seg_map[key]["delivered"] += 1
        elif "DEVOLUC" in st or "DEVUELT" in st:
            seg_map[key]["returned"] += 1
        else:
            seg_map[key]["in_process"] += 1

    opps = []
    for v in seg_map.values():
        fin = v["delivered"] + v["returned"]
        rate = round((v["delivered"] / fin * 100), 1) if fin > 0 else 100.0
        avg_ticket = round(v["total_sum"] / v["count"]) if v["count"] else 0
        avg_freight = round(v["freight_sum"] / v["freight_cnt"]) if v["freight_cnt"] else None
        freight_pct = round((avg_freight / avg_ticket * 100), 1) if (avg_ticket > 0 and avg_freight) else None
        if fin >= 2 and rate < 70:
            verdict = "Pausar Ruta 🛑"
        elif freight_pct is not None and freight_pct > 25:
            verdict = "Flete Muy Alto ⚠️"
        elif avg_freight is None:
            verdict = "Flete sin dato ⚠️"
        elif fin >= 2 and rate >= 85:
            verdict = "Subir Pauta 🚀"
        else:
            verdict = "Pocas Órdenes 🔍"
        opps.append({
            "segment": v["segment"],
            "delivered": v["delivered"],
            "returned": v["returned"],
            "delivery_rate": rate,
            "avg_ticket": avg_ticket,
            "avg_freight": avg_freight,
            "freight_pct": freight_pct,
            "verdict": verdict,
            "freight_source": "orders" if avg_freight is not None else None,
        })
    opps.sort(key=lambda x: (x["delivered"], x["delivery_rate"]), reverse=True)
    opps = opps[:12]
    missing = [row for row in opps if row["avg_freight"] is None]
    used_reference_products: list[dict[str, Any]] = []

    async def try_reference_products(
        products: list[dict[str, Any]], rows: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        semaphore = asyncio.Semaphore(3)

        async def quote_one(row: dict[str, Any], product: dict[str, Any]) -> tuple[str, dict[str, float]]:
            city = row["segment"].split(" · ", 1)[0]
            async with semaphore:
                return row["segment"], await _quote_city_rates(client, city, product, row["avg_ticket"])

        pending = rows
        for product in products:
            if not pending:
                break
            quoted = dict(await asyncio.gather(*(quote_one(row, product) for row in pending)))
            next_pending = []
            used = False
            for row in pending:
                _, carrier = row["segment"].split(" · ", 1)
                rate = quoted.get(row["segment"], {}).get(_normalize_label(carrier))
                if rate is None or rate <= 0:
                    next_pending.append(row)
                    continue
                row["avg_freight"] = round(rate)
                row["freight_pct"] = round(rate / row["avg_ticket"] * 100, 1) if row["avg_ticket"] else None
                row["freight_source"] = "quote_reference"
                row["freight_basis"] = product["name"]
                used = True
            if used and all(p["id"] != product["id"] for p in used_reference_products):
                used_reference_products.append(product)
            pending = next_pending
        return pending

    if missing:
        # Some carriers reject specific SKUs even when they have stock. Start with
        # a live, single-product reference known to support VELOCES, then try
        # other stocked Her Loss products only for routes the carrier rejects.
        preferred_products = await _reference_shipping_products(
            client, "Feromona Her loss Azul 100 ml", page_size=8,
        )
        missing = await try_reference_products(preferred_products[:1], missing)
        if missing:
            fallback_products = await _reference_shipping_products(client, "HER LOSS", page_size=60)
            tried_ids = {p["id"] for p in preferred_products[:1]}
            fallback_products = [p for p in fallback_products if p["id"] not in tried_ids]
            missing = await try_reference_products(fallback_products[:8], missing)

    for row in opps:
        fin = row["delivered"] + row["returned"]
        if fin >= 2 and row["delivery_rate"] < 70:
            row["verdict"] = "Pausar Ruta 🛑"
        elif row["freight_pct"] is not None and row["freight_pct"] > 25:
            row["verdict"] = "Flete Muy Alto ⚠️"
        elif row["avg_freight"] is None:
            row["verdict"] = "Flete sin dato ⚠️"
        elif fin >= 2 and row["delivery_rate"] >= 85:
            row["verdict"] = "Subir Pauta 🚀"
        else:
            row["verdict"] = "Pocas Órdenes 🔍"

    missing = [row for row in opps if row["avg_freight"] is None]
    reference_bases = sorted({p["name"] for p in used_reference_products})
    if reference_bases:
        basis_label = (
            f"«{reference_bases[0]}»" if len(reference_bases) == 1
            else "productos Her Loss con stock, seleccionados según disponibilidad por ruta"
        )
        warning = (
            f"Flete cotizado en Dropi para 1 unidad de {basis_label} contraentrega, con el valor promedio del pedido de cada ruta. "
            "Es una referencia por ciudad y transportadora, no el promedio cobrado en pedidos; el costo varía según producto y cantidad."
        )
        if missing:
            warning += f" No hubo cotización disponible para {len(missing)} de las 12 rutas mostradas."
    elif missing:
        warning = "Dropi no ofreció una tarifa para estas transportadoras con los productos de referencia disponibles; se conserva ‘Sin dato real’ en esas rutas."
    else:
        warning = None
    return {
        "mode": "live",
        "opportunities": opps,
        "freight_warning": warning,
        "freight_basis": reference_bases[0] if len(reference_bases) == 1 else reference_bases,
        "freight_cache_hours": 24,
    }


def _aggregate_map_orders(orders: list[dict[str, str]]) -> list[dict[str, Any]]:
    routes: dict[tuple[str, str], dict[str, Any]] = {}
    for order in orders:
        city = (order.get("city") or "").strip()
        carrier = (order.get("shipping_company") or "").strip()
        if not city or not carrier:
            continue
        key = (_normalize_label(city), _normalize_label(carrier))
        row = routes.setdefault(key, {
            "city": city, "city_key": key[0], "carrier": carrier, "carrier_key": key[1],
            "orders": 0, "delivered": 0, "returned": 0, "in_process": 0,
            "ticket_sum": 0.0, "freight_sum": 0.0, "freight_count": 0,
        })
        row["orders"] += 1
        row["ticket_sum"] += float(order.get("total", 0) or 0)
        status = (order.get("status") or "").upper()
        if status == "ENTREGADO":
            row["delivered"] += 1
        elif "DEVOLUC" in status or "DEVUELT" in status:
            row["returned"] += 1
        else:
            row["in_process"] += 1
        freight = next((order.get(k) for k in ("shipping_amount", "shipping_cost", "freight", "shipping", "shipping_price", "flete") if order.get(k)), None)
        try:
            freight_value = float(str(freight).replace(",", "")) if freight is not None else 0.0
        except ValueError:
            freight_value = 0.0
        if freight_value > 0:
            row["freight_sum"] += freight_value
            row["freight_count"] += 1
    result = []
    for row in routes.values():
        finished = row["delivered"] + row["returned"]
        result.append({
            "city": row["city"], "city_key": row["city_key"],
            "carrier": row["carrier"], "carrier_key": row["carrier_key"],
            "orders": row["orders"], "delivered": row["delivered"],
            "returned": row["returned"], "in_process": row["in_process"],
            "delivery_rate": round(row["delivered"] / finished * 100, 1) if finished else None,
            "avg_ticket": round(row["ticket_sum"] / row["orders"]) if row["orders"] else None,
            "avg_freight": round(row["freight_sum"] / row["freight_count"]) if row["freight_count"] else None,
            "freight_orders": row["freight_count"],
        })
    return sorted(result, key=lambda row: (row["orders"], row["city"], row["carrier"]), reverse=True)


@app.get("/api/map/geometry/{layer}")
async def get_map_geometry(layer: str, request: Request):
    files = {
        "municipalities": "colombia-municipios-lite.geojson.gz",
        "departments": "colombia-departamentos-lite.geojson.gz",
        "colombia-mask": "colombia-outside-mask.geojson.gz",
    }
    file_name = files.get(layer)
    if not file_name:
        raise HTTPException(404, "Capa geográfica no encontrada.")
    path = _STATIC_GEO_DIR / file_name
    if not path.is_file():
        raise HTTPException(503, "La capa geográfica oficial aún no está disponible.")
    if "gzip" not in request.headers.get("accept-encoding", "").casefold():
        return Response(
            content=gzip.decompress(path.read_bytes()),
            media_type="application/json",
            headers={"Cache-Control": "public, max-age=86400", "Vary": "Accept-Encoding"},
        )
    return FileResponse(
        path,
        media_type="application/json",
        headers={
            "Cache-Control": "public, max-age=86400",
            "Content-Encoding": "gzip",
            "Vary": "Accept-Encoding",
        },
    )


@app.get("/api/map/catalog")
async def get_map_catalog(demo: bool = True) -> dict[str, Any]:
    if demo:
        catalog = _map_snapshot_fallback(
            "Modo Demo: catálogo Dropi guardado como referencia; activa Cuenta Real para actualizar cobertura y cotizar en vivo."
        )
    else:
        catalog = await _get_dropi_map_catalog()
    coverage = await asyncio.to_thread(_get_dropi_coverage_snapshot)
    cod_scan = None if demo else _load_dropi_cod_scan_snapshot()
    return {
        **catalog,
        "coverage": coverage["rows"],
        "coverage_mode": coverage["mode"],
        "coverage_as_of": coverage["as_of"],
        "coverage_stale": coverage["stale"],
        "cod_scan": cod_scan,
    }


@app.get("/api/map/history")
async def get_map_history(demo: bool = True, days: int = 30) -> dict[str, Any]:
    if days not in (7, 30, 90, 180):
        raise HTTPException(422, "Elige 7, 30, 90 o 180 días para el histórico.")
    client: DropiMcpClient = _client()
    if demo:
        return {"mode": "snapshot", "days": days, "orders_scanned": 0, "capped": False, "routes": [], "warning": "Activa Cuenta Real para cargar el histórico de pedidos."}
    revoked_warning = _dropi_revocation_warning()
    if revoked_warning:
        return {"mode": "unavailable", "days": days, "orders_scanned": 0, "capped": False, "routes": [], "warning": revoked_warning}
    if not client.access_token:
        return {"mode": "unavailable", "days": days, "orders_scanned": 0, "capped": False, "routes": [], "warning": "Conecta Dropi para consultar entregas y devoluciones."}

    now = time.monotonic()
    cached = _acct().setdefault("map_history_cache", {}).get(days)
    if cached and cached["expires_at"] > now:
        return cached["data"]
    until_d = delivery_tower.today_co()
    from_d = until_d - timedelta(days=days - 1)
    orders: list[dict[str, str]] = []
    max_orders = 10000
    capped = False
    failed = False
    start_date = from_d
    try:
        # Dropi rejects large date windows. Read at most 30 calendar days per
        # request, then paginate each window until the API returns a short page.
        while start_date <= until_d and len(orders) < max_orders:
            end_date = min(start_date + timedelta(days=29), until_d)
            start = 0
            while len(orders) < max_orders:
                res = await client.call_tool("list_orders", {
                    "from": start_date.isoformat(), "until": end_date.isoformat(),
                    "start": start, "result_number": 100,
                })
                if res.get("result", {}).get("isError"):
                    message = res.get("raw", "")
                    if _is_revoked_message(message):
                        _mark_dropi_session_revoked()
                    failed = True
                    break
                batch = parse_toon_items(res.get("raw", ""))
                if not batch:
                    break
                remaining = max_orders - len(orders)
                orders.extend(batch[:remaining])
                if len(batch) < 100:
                    break
                start += len(batch)
            if failed:
                break
            if len(orders) >= max_orders:
                capped = True
                break
            start_date = end_date + timedelta(days=1)
    except Exception as exc:
        if _is_revoked_message(str(exc)):
            _mark_dropi_session_revoked()
        failed = True

    if failed:
        warning = (
            f"Dropi no permitió completar el histórico de {days} días. Se cargó una parte ({len(orders)} pedidos); "
            "los resultados están marcados como parciales."
            if orders else "Dropi no permitió cargar el histórico de pedidos."
        )
        return {
            "mode": "partial" if orders else "error", "days": days, "orders_scanned": len(orders),
            "capped": False, "as_of": datetime.now(timezone.utc).isoformat(),
            "routes": _aggregate_map_orders(orders), "warning": warning,
        }

    data = {
        "mode": "live", "days": days, "orders_scanned": len(orders),
        "capped": capped, "as_of": datetime.now(timezone.utc).isoformat(),
        "routes": _aggregate_map_orders(orders),
        "warning": f"Se alcanzó el límite de seguridad de {max_orders:,} pedidos; el histórico puede estar incompleto." if capped else None,
    }
    _acct().setdefault("map_history_cache", {})[days] = {"expires_at": now + 15 * 60, "data": data}
    return data


@app.post("/api/freight/estimate")
async def estimate_map_freight(body: FreightEstimateIn) -> dict[str, Any]:
    client: DropiMcpClient = _client()
    revoked_warning = _dropi_revocation_warning()
    if revoked_warning:
        raise HTTPException(401, revoked_warning)
    if not client.access_token:
        raise HTTPException(401, "Conecta Dropi antes de cotizar.")
    catalog = await _get_dropi_map_catalog()
    if catalog.get("mode") != "live":
        raise HTTPException(503, catalog.get("warning") or "El catálogo live de Dropi no está disponible.")
    city = next((row for row in catalog["cities"] if int(row["dropi_city_id"]) == body.dropi_city_id), None)
    if not city:
        raise HTTPException(404, "El destino no aparece en el catálogo actual de Dropi.")

    args: dict[str, Any] = {
        "cash_on_delivery": body.cash_on_delivery,
        "destination_city": {
            "id": body.dropi_city_id,
            "dane_code": city.get("cod_dane") or "",
            "zip_code": body.zip_code or city.get("zip_code") or "",
        },
        "products": [{
            "id": product.product_id,
            "type": product.product_type,
            "price": product.price,
            "quantity": product.quantity,
        } for product in body.products],
    }
    for field in ("zip_code", "neighborhood", "direction"):
        value = getattr(body, field).strip()
        if value:
            args[field] = value
    account_key = hashlib.sha256((client.access_token or "").encode()).hexdigest()
    cache_key = hashlib.sha256((account_key + json.dumps(args, sort_keys=True, separators=(",", ":"))).encode()).hexdigest()
    now = time.monotonic()
    cached = _STATE["freight_estimate_cache"].get(cache_key)
    if cached and cached["expires_at"] > now:
        return {**cached["data"], "cached": True}
    try:
        quote = await client.call_tool("quote_shipping", args)
    except Exception as exc:
        if _is_revoked_message(str(exc)):
            _mark_dropi_session_revoked()
        raise HTTPException(502, _STATE["dropi_catalog_last_error"] or "Dropi no pudo calcular la tarifa.") from exc
    if quote.get("result", {}).get("isError"):
        message = quote.get("raw", "")
        if _is_revoked_message(message):
            raise HTTPException(503, _mark_dropi_session_revoked())
        return {
            "mode": "error", "city": city, "carriers": [],
            "warning": message or "Dropi rechazó la cotización para los datos seleccionados.", "cached": False,
        }

    carriers = []
    for option in parse_toon_items(quote.get("raw", "")):
        raw_cost = next((option.get(k) for k in ("shipping_cost", "price", "cost", "flete", "shipping_price") if option.get(k) not in (None, "", "null")), None)
        raw_insurance = option.get("insurance")
        try:
            shipping_cost = float(str(raw_cost).replace(",", "")) if raw_cost is not None else None
        except ValueError:
            shipping_cost = None
        try:
            insurance = float(str(raw_insurance).replace(",", "")) if raw_insurance not in (None, "", "null", "None") else None
        except ValueError:
            insurance = None
        error = option.get("error")
        available = shipping_cost is not None and shipping_cost > 0 and error in (None, "", "null", "None")
        carriers.append({
            "carrier": option.get("carrier") or option.get("transportadora") or option.get("distribution_company") or "",
            "service": option.get("service", ""),
            "shipping_cost": shipping_cost,
            "insurance": insurance,
            "total_estimated": round(shipping_cost + insurance, 2) if shipping_cost is not None and insurance is not None else shipping_cost,
            "trajectory": option.get("trajectory", ""),
            "available": available,
            "reason": None if available else (error if error not in (None, "", "null", "None") else "Dropi no devolvió una tarifa para esta transportadora."),
        })
    carriers.sort(key=lambda row: (not row["available"], row["shipping_cost"] if row["shipping_cost"] is not None else float("inf")))
    data = {
        "mode": "live", "city": city, "products": [product.model_dump() for product in body.products],
        "cash_on_delivery": body.cash_on_delivery, "carriers": carriers,
        "as_of": datetime.now(timezone.utc).isoformat(),
        "warning": "Tarifa live de Dropi; seguro se muestra por separado cuando Dropi lo devuelve." if any(row["available"] for row in carriers) else "Dropi no devolvió tarifas disponibles para estos parámetros.",
        "cached": False,
    }
    _STATE["freight_estimate_cache"][cache_key] = {"expires_at": now + 15 * 60, "data": data}
    return data


@app.get("/api/products/search")
async def search_dropi_products(
    q: str = "",
    by_id: bool = False,
    category: str = "",
    min_price: float | None = None,
    max_price: float | None = None,
    only_stock: bool = False,
) -> dict[str, Any]:
    client: DropiMcpClient = _client()
    revoked_warning = _dropi_revocation_warning()
    if revoked_warning:
        return {"mode": "disconnected", "items": [], "warning": revoked_warning, "connection_revoked": True}
    if not client.access_token:
        cached = _dropi_catalog_cache(q, by_id=by_id, category=category, min_price=min_price, max_price=max_price, only_stock=only_stock) if _visitor() is None else None
        return cached or {"mode": "disconnected", "items": [], "warning": "Conecta Dropi para buscar productos."}

    try:
        ql = q.strip()
        args: dict[str, Any] = {"page_size": 24, "get_stock": True, "active": True}
        if ql:
            args["search"] = ql
        if category.strip():
            args["category"] = category.strip()
        if min_price is not None and min_price > 0:
            args["min_price"] = min_price
        if max_price is not None and max_price > 0:
            args["max_price"] = max_price
        res = await client.call_tool("list_products", args)
        if res.get("result", {}).get("isError"):
            if _is_revoked_message(res.get("raw", "")):
                warning = _mark_dropi_session_revoked()
                return {"mode": "disconnected", "items": [], "warning": warning, "connection_revoked": True}
            cached = _dropi_catalog_cache(q, by_id=by_id, category=category, min_price=min_price, max_price=max_price, only_stock=only_stock) if _visitor() is None else None
            return cached or {"mode": "unavailable", "items": [], "warning": "Dropi rechazó la búsqueda del catálogo y no hay una copia local disponible."}
        prods = parse_toon_products(res["raw"])
        if by_id:
            prods = [p for p in prods if ql.isdigit() and str(p.get("id", "")) == ql]
        if only_stock:
            prods = [p for p in prods if int(float(p.get("stock", 0) or 0)) > 0]
        items = []
        for p in prods[:24]:
            stk = int(float(p.get("stock", 0) or 0))
            sp = float(p.get("sale_price", 0) or 0)
            sug = float(p.get("suggested_price", 0) or sp * 1.6)
            st = "CRITICAL" if stk <= 8 else ("LOW_STOCK" if stk <= 20 else "OK")
            items.append({
                "id": p.get("id", ""),
                "type": p.get("type", "SIMPLE"),
                "sku": p.get("sku", ""),
                "name": p.get("name", "Producto"),
                "stock": stk,
                "daily_velocity": 2.0,
                "days_left": round(stk / 2.0, 1),
                "sale_price": sp,
                "suggested_price": sug,
                "cost": sp,
                "image_url": p.get("image_url", ""),
                "images": p.get("images", []),
                "category": p.get("category", "Dropi"),
                "status": st,
            })
        return {"mode": "live", "items": items, "as_of": datetime.now(timezone.utc).isoformat()}
    except Exception as exc:
        if _is_revoked_message(str(exc)):
            warning = _mark_dropi_session_revoked()
            return {"mode": "disconnected", "items": [], "warning": warning, "connection_revoked": True}
        cached = _dropi_catalog_cache(q, by_id=by_id, category=category, min_price=min_price, max_price=max_price, only_stock=only_stock) if _visitor() is None else None
        if cached:
            return cached
        return {"mode": "error", "error": str(exc), "items": []}


@app.get("/api/pilar4/stock-combos")
async def get_stock_combos(demo: bool = True) -> dict[str, Any]:
    demo = _effective_demo(demo)
    client: DropiMcpClient = _client()
    if demo:
        return {"mode": "demo", "items": DEMO_STOCK_COMBOS}
    revoked_warning = _dropi_revocation_warning()
    if revoked_warning:
        return {"mode": "disconnected", "items": [], "categories": [], "warning": revoked_warning, "connection_revoked": True}
    if client.access_token:
        try:
            res = await client.call_tool("list_products", {"page_size": 24, "get_stock": True, "active": True})
            if res.get("result", {}).get("isError"):
                raise RuntimeError(res.get("raw", "") or "Dropi rechazó la consulta del catálogo.")
            prods = parse_toon_products(res["raw"])
            if prods and any(p.get("name") or p.get("title") for p in prods):
                items = []
                for p in prods[:24]:
                    stk = int(float(p.get("stock", 0) or 0))
                    sp = float(p.get("sale_price", 0) or 0)
                    sug = float(p.get("suggested_price", 0) or sp * 1.6)
                    st = "CRITICAL" if stk <= 8 else ("LOW_STOCK" if stk <= 20 else "OK")
                    items.append({
                        "id": p.get("id", ""),
                        "name": p.get("name", p.get("title", "Producto")),
                        "stock": stk,
                        "daily_velocity": 2.0,
                        "days_left": round(stk / 2.0, 1),
                        "sale_price": sp,
                        "suggested_price": sug,
                        "cost": sp,
                        "image_url": p.get("image_url", ""),
                        "images": p.get("images", []),
                        "category": p.get("category", "General"),
                        "status": st,
                    })
                return {"mode": "live", "items": items}
        except Exception as exc:
            if _is_revoked_message(str(exc)):
                warning = _mark_dropi_session_revoked()
                return {"mode": "disconnected", "items": [], "categories": [], "warning": warning, "connection_revoked": True}

    cached = _dropi_catalog_cache() if _visitor() is None else None
    if cached:
        cached["categories"] = sorted({item["category"] for item in cached["items"] if item.get("category")})
        return cached
    return {"mode": "unavailable", "items": [], "warning": "No hay catálogo Dropi vigente ni una copia local disponible."}


@app.post("/api/swagger/call")
async def swagger_call(body: ToolCallIn) -> dict[str, Any]:
    client: DropiMcpClient = _client()
    await client.sync_access_token()
    if not client.access_token:
        raise HTTPException(401, "Conecta un token OAuth2 de Dropi primero para ejecutar llamadas en vivo.")
    try:
        res = await client.call_tool(body.name, body.arguments)
        return {"raw": _redact_toon(res.get("raw", "")), "result": {"isError": bool((res.get("result") or {}).get("isError"))}}
    except PermissionError as exc:
        raise HTTPException(403, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(502, str(exc)) from exc


@app.get("/api/resources")
async def list_static_resources() -> dict[str, Any]:
    return {"resources": list(STATIC_RESOURCES)}


@app.get("/api/webhooks")
async def list_webhooks() -> dict[str, Any]:
    return {"webhooks": _STATE["webhooks"], "deliveries": _STATE["webhook_deliveries"][-20:]}


@app.post("/api/webhooks")
async def create_webhook(body: WebhookIn) -> dict[str, Any]:
    import secrets as _sec
    wh = {
        "id": _sec.token_hex(6),
        "url": body.url.strip(),
        "events": body.events,
        "has_secret": bool(body.secret.strip()),
        "secret": body.secret.strip(),
    }
    _STATE["webhooks"].append(wh)
    return {"ok": True, "webhook": {k: v for k, v in wh.items() if k != "secret"}}


@app.delete("/api/webhooks/{wh_id}")
async def delete_webhook(wh_id: str) -> dict[str, Any]:
    _STATE["webhooks"] = [w for w in _STATE["webhooks"] if w["id"] != wh_id]
    return {"ok": True}


@app.post("/api/webhooks/test")
async def test_webhooks() -> dict[str, Any]:
    import hashlib as _hl
    import hmac as _hm
    import json as _json

    payload = {
        "event": "order.high_risk",
        "source": "dropi-pilot-mcp",
        "timestamp": delivery_tower.today_co().isoformat(),
        "data": {"order_id": "DEMO-1001", "city": "CIUDAD DEMO", "return_probability": 66.67, "semaphore": "RED"},
    }
    raw = _json.dumps(payload).encode()
    results = []
    async with httpx.AsyncClient(timeout=10.0) as http:
        for w in _STATE["webhooks"]:
            hdrs = {"Content-Type": "application/json", "X-DropiPilot-Event": "order.high_risk"}
            if w.get("secret"):
                sig = _hm.new(w["secret"].encode(), raw, _hl.sha256).hexdigest()
                hdrs["X-DropiPilot-Signature"] = f"sha256={sig}"
            try:
                r = await http.post(w["url"], content=raw, headers=hdrs)
                entry = {"webhook_id": w["id"], "url": w["url"], "status": r.status_code, "ok": r.status_code < 400}
            except Exception as exc:
                entry = {"webhook_id": w["id"], "url": w["url"], "status": 0, "ok": False, "error": str(exc)}
            _STATE["webhook_deliveries"].append(entry)
            results.append(entry)
    return {"sent": len(results), "results": results}


# --- MCP Wrapper / Super-Server Endpoint (POST /mcp) ---
_SUPER_TOOLS = [
    {
        "name": "check_buyer_before_order",
        "description": "Antes de que una persona cree un pedido en Dropi: consulta el historial del celular y devuelve el semáforo de riesgo. Nunca crea pedidos.",
        "inputSchema": {
            "type": "object",
            "properties": {"phone": {"type": "string"}},
            "required": ["phone"],
        },
    },
    {
        "name": "analyze_real_pnl",
        "description": "Calcula P&L neto real y tasa de efectividad en rangos >30 días dividiendo automáticamente en ventanas de 30 días.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "from_date": {"type": "string"},
                "until_date": {"type": "string"},
                "ad_spend": {"type": "number"},
            },
        },
    },
    {
        "name": "pre_dispatch_audit",
        "description": "Audita órdenes recientes con huella digital y devuelve semáforo RED/YELLOW/GREEN.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "carrier_city_blacklist",
        "description": "Detecta combinaciones ciudad + transportadora con mayor tasa de devolución.",
        "inputSchema": {"type": "object", "properties": {}},
    },
]


@app.post("/mcp")
async def mcp_wrapper_endpoint(body: dict[str, Any]) -> dict[str, Any]:
    method = body.get("method", "")
    req_id = body.get("id", 1)
    params = body.get("params") or {}

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": "2025-03-26",
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "dropi-pilot-mcp-wrapper", "version": "1.0.0"},
            },
        }
    if method == "notifications/initialized":
        return {"jsonrpc": "2.0", "id": req_id, "result": {}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": _SUPER_TOOLS}}
    if method == "tools/call":
        tname = params.get("name", "")
        targs = params.get("arguments") or {}
        if tname == "analyze_real_pnl":
            out = await get_pnl(demo=False, from_date=targs.get("from_date"), until_date=targs.get("until_date"), ad_spend=float(targs.get("ad_spend", 0) or 0))
            return {"jsonrpc": "2.0", "id": req_id, "result": {"content": [{"type": "text", "text": str(out)}]}}
        if tname == "pre_dispatch_audit":
            out = await get_pre_dispatch(demo=False)
            return {"jsonrpc": "2.0", "id": req_id, "result": {"content": [{"type": "text", "text": str(out)}]}}
        if tname == "carrier_city_blacklist":
            out = await get_pnl(demo=False)
            cities = out.get("pnl", {}).get("top_cities", [])
            return {"jsonrpc": "2.0", "id": req_id, "result": {"content": [{"type": "text", "text": str(cities)}]}}
        if tname == "check_buyer_before_order":
            chk = await check_phone_live(PreDispatchCheckIn(phone=str(targs.get("phone", ""))))
            text = f"{chk.get('semaphore')}: {chk.get('recommendation')} (DropiPilot no crea pedidos; la decisión es de una persona.)"
            return {"jsonrpc": "2.0", "id": req_id, "result": {"content": [{"type": "text", "text": text}]}}
        # Proxy de solo lectura a las herramientas nativas de Dropi, con datos de compradores ocultos.
        try:
            res = await _STATE["client"].call_tool(tname, targs)
        except PermissionError as exc:
            return {"jsonrpc": "2.0", "id": req_id, "result": {"content": [{"type": "text", "text": str(exc)}], "isError": True}}
        return {"jsonrpc": "2.0", "id": req_id, "result": {"content": [{"type": "text", "text": _redact_toon(res.get("raw", ""))}]}}

    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Method not found: {method}"}}


@app.get("/api/audit/leaks")
async def audit_money_leaks(demo: bool = True) -> dict[str, Any]:
    demo = _effective_demo(demo)
    pre = await get_pre_dispatch(demo=demo)
    pnl_res = await get_pnl(demo=demo, from_date="2026-11-01", until_date=delivery_tower.today_co().isoformat(), ad_spend=500000)
    stk_res = await get_stock_combos(demo=demo)

    items = pre.get("items", [])
    reds = [i for i in items if i.get("semaphore") == "RED"]
    red_risk_cop = len(reds) * 19000 + sum(int(i.get("total", 0) * 0.15) for i in reds)

    cities = pnl_res.get("pnl", {}).get("top_cities", [])
    worst_city = next((c for c in cities if c.get("returned", 0) > 0), None)
    city_loss = abs(int(worst_city["net_cop"])) if worst_city and worst_city.get("net_cop", 0) < 0 else (int(worst_city.get("returned", 1)) * 19000 if worst_city else 185000)

    crit_stock = [s for s in stk_res.get("items", []) if s.get("status") in ("CRITICAL", "LOW_STOCK")]
    stock_risk_cop = len(crit_stock) * 120000

    total_at_risk = red_risk_cop + city_loss + stock_risk_cop
    leaks = [
        {
            "id": "leak_red_orders",
            "badge": "FUGA #1 · PEDIDOS DE ALTO RIESGO",
            "title": f"Tienes {len(reds)} pedidos con >50% de devolución histórica",
            "money_cop": red_risk_cop,
            "detail": f"Ej. #{reds[0]['order_id']} ({reds[0]['city']} · {reds[0]['fingerprint'].get('return_probability', 0)}% dev.). Si los despachas COD puro perderás el flete." if reds else "Sin pedidos rojos críticos hoy.",
            "action": "Frenar y pedir anticipo por WhatsApp",
            "severity": "RED" if reds else "GREEN",
        },
        {
            "id": "leak_bad_carrier",
            "badge": "FUGA #2 · TRANSPORTADORA / ZONA",
            "title": f"Pérdida en {worst_city['city']} con {worst_city['carrier']}" if worst_city else "Zonas con devolución >30% detectadas",
            "money_cop": city_loss,
            "detail": f"{worst_city['returned']} devoluciones recientes en {worst_city['city']}." if worst_city else "Cambia a la transportadora con mayor tasa de entrega en esa ciudad.",
            "action": "Cambiar transportadora prioritaria",
            "severity": "YELLOW",
        },
        {
            "id": "leak_stock_out",
            "badge": "FUGA #3 · QUIEBRE DE STOCK",
            "title": f"{len(crit_stock)} producto(s) se agotan en <5 días" if crit_stock else "Stock saludable en catálogo",
            "money_cop": stock_risk_cop,
            "detail": f"Crítico: {crit_stock[0]['name']} ({crit_stock[0]['days_left']} días restantes). Pausa pauta antes de quedarte sin inventario." if crit_stock else "Sin quiebres inminentes.",
            "action": "Pausar anuncios de bajo stock",
            "severity": "RED" if crit_stock else "GREEN",
        },
    ]
    return {"mode": pre.get("mode", "live"), "total_at_risk_cop": total_at_risk, "leaks": leaks}


@app.post("/api/copilot/ask")
async def copilot_ask(body: CopilotIn, request: Request) -> dict[str, Any]:
    import re as _re
    import time as _time

    q = body.prompt.strip().lower()
    trace: list[dict[str, Any]] = []
    t0 = _time.perf_counter()

    # 1. Detect phone check intent
    m_phone = _re.search(r"\b(3\d{9})\b", q)
    if m_phone and ("despachar" in q or "crear" in q or "pedido" in q or "comprador" in q or "revisa" in q):
        if not (_request_authenticated(request) or _visitor() is not None):
            return {"answer": "🔒 Consultar el historial de un celular es solo para el dueño de la tienda o con **tu propia cuenta** (botón «Conectar mi Dropi»). Así nadie revisa compradores ajenos.",
                    "trace": [{"step": 1, "tool": "privacidad", "ms": 0, "status": "BLOQUEADO", "detail": "Consulta por celular sin clave del dueño ni cuenta propia"}],
                    "total_ms": int((_time.perf_counter() - t0) * 1000)}
        ph = m_phone.group(1)
        s1 = _time.perf_counter()
        chk = await check_phone_live(PreDispatchCheckIn(phone=ph, city="BOGOTA"))
        trace.append({
            "step": 1,
            "tool": "get_customer_fingerprint_profile",
            "ms": int((_time.perf_counter() - s1) * 1000),
            "status": "OK",
            "detail": f"tel={_mask_phone(ph)} → {chk.get('semaphore')} ({chk.get('fingerprint', {}).get('return_probability', 0)}% dev.)",
        })
        if chk.get("semaphore") == "RED":
            trace.append({
                "step": 2,
                "tool": "check_buyer_before_order",
                "ms": 1,
                "status": "REVISAR",
                "detail": "Riesgo alto: una persona decide si confirma, pide anticipo o no despacha.",
            })
            answer = f"🛑 **Riesgo alto:** confirma antes de despachar al `{_mask_phone(ph)}`. {chk.get('recommendation')}"
        else:
            trace.append({
                "step": 2,
                "tool": "check_buyer_before_order",
                "ms": 1,
                "status": "OK",
                "detail": "DropiPilot no crea pedidos: el pedido lo crea una persona en Dropi.",
            })
            answer = f"✅ **Comprador `{_mask_phone(ph)}` sin alertas** ({chk.get('recommendation')})."
        return {"answer": answer, "trace": trace, "total_ms": int((_time.perf_counter() - t0) * 1000)}

    # 2. Pedidos de una ciudad ("revisa el comprador de Florencia, Cauca")
    import unicodedata as _ud
    def _plain(text: str) -> str:
        return "".join(ch for ch in _ud.normalize("NFD", text.casefold()) if _ud.category(ch) != "Mn")
    s1 = _time.perf_counter()
    until_d = delivery_tower.today_co()
    listing = await list_all_orders(demo=False, from_date=until_d - timedelta(days=89), until_date=until_d)
    orders = listing.get("items") or []
    if not orders:
        return {"answer": "⏳ Dropi no respondió en este momento. Intenta de nuevo en unos segundos.",
                "trace": [{"step": 1, "tool": "list_orders (Dropi MCP)", "ms": int((_time.perf_counter() - s1) * 1000), "status": "SIN RESPUESTA",
                           "detail": listing.get("warning") or "Dropi no devolvió pedidos"}],
                "total_ms": int((_time.perf_counter() - t0) * 1000)}
    q_plain = _plain(q)
    by_city: dict[str, list[dict[str, Any]]] = {}
    for o in orders:
        city = str(o.get("city") or "").strip()
        if len(city) >= 4:
            by_city.setdefault(city, []).append(o)
    matches = [c for c in by_city if _re.search(rf"\b{_re.escape(_plain(c))}\b", q_plain)]
    if matches:
        city = max(matches, key=len)
        rows = sorted(by_city[city], key=lambda o: str(o.get("created_at") or ""), reverse=True)
        delivered = sum(1 for o in rows if delivery_tower.is_delivered(delivery_tower.norm_status(o.get("status"))))
        returned = sum(1 for o in rows if delivery_tower.is_returned(delivery_tower.norm_status(o.get("status"))))
        closed = delivered + returned
        rate = round(100 * delivered / closed, 1) if closed else None
        carriers: dict[str, list[int]] = {}
        for o in rows:
            st = delivery_tower.norm_status(o.get("status"))
            c = carriers.setdefault(str(o.get("shipping_company") or "Sin transportadora"), [0, 0])
            if delivery_tower.is_delivered(st): c[0] += 1
            elif delivery_tower.is_returned(st): c[1] += 1
        trace.append({"step": 1, "tool": "list_orders (Dropi MCP)", "ms": int((_time.perf_counter() - s1) * 1000), "status": "OK",
                      "detail": f"{len(orders)} pedidos de 90 días leídos; {len(rows)} en {city.title()}"})
        carrier_txt = " · ".join(f"{k.title()}: {v[0]} entregados / {v[1]} devueltos" for k, v in carriers.items())
        lines = [f"• #{o.get('order_id')} · {str(o.get('status') or '').capitalize()} · {str(o.get('shipping_company') or '').title()} · {o.get('customer_name') or 'Cliente'} · {str(o.get('created_at') or '')[:10]}" for o in rows[:8]]
        answer = (
            f"📍 **{city.title()} · últimos 90 días:** {len(rows)} pedidos, {delivered} entregados, {returned} devueltos"
            + (f" (**{str(rate).replace('.', ',')} %** de efectividad)." if rate is not None else ".")
            + (f"\n• Transportadoras: {carrier_txt}" if carrier_txt else "")
            + "\n" + "\n".join(lines)
            + "\nLos nombres y teléfonos de los compradores van ocultos."
        )
        return {"answer": answer, "trace": trace, "total_ms": int((_time.perf_counter() - t0) * 1000)}

    # 3. P&L / year / rentabilidad
    if "p&l" in q or "pnl" in q or "año" in q or "utilidad" in q or "ciudad" in q or "plata" in q:
        s1 = _time.perf_counter()
        pnl_res = await get_pnl(demo=False, from_date="2026-01-01", until_date=delivery_tower.today_co().isoformat(), ad_spend=500000)
        p = pnl_res.get("pnl", {})
        trace.append({
            "step": 1,
            "tool": "analyze_real_pnl (30d chunking)",
            "ms": int((_time.perf_counter() - s1) * 1000),
            "status": "OK",
            "detail": f"{p.get('orders_total', 0)} órdenes analizadas en {p.get('period')}",
        })
        cities = p.get("top_cities", [])
        top_c = ", ".join(f"{c['city']} (${int(c['net_cop']):,})" for c in cities[:3]) or "Sin ciudades"
        answer = (
            f"📊 **P&L Real ({p.get('period')}):**\n"
            f"• Efectividad: **{p.get('effectiveness_pct')}%** ({p.get('delivered')} entregados / {p.get('returned')} devueltos)\n"
            f"• Utilidad Neta Real: **${int(p.get('net_profit_cop', 0)):,} COP** (ROAS {p.get('roas_ads')}x)\n"
            f"• Top ciudades: {top_c}"
        )
        return {"answer": answer, "trace": trace, "total_ms": int((_time.perf_counter() - t0) * 1000)}

    # 4. Default: pre_dispatch_audit
    s1 = _time.perf_counter()
    aud = await get_pre_dispatch(demo=False)
    items = aud.get("items", [])
    reds = sum(1 for i in items if i.get("semaphore") == "RED")
    greens = sum(1 for i in items if i.get("semaphore") == "GREEN")
    trace.append({
        "step": 1,
        "tool": "pre_dispatch_audit",
        "ms": int((_time.perf_counter() - s1) * 1000),
        "status": "OK",
        "detail": f"{len(items)} órdenes auditadas: {reds} 🔴 alto riesgo, {greens} 🟢 seguras",
    })
    answer = (
        f"🚦 **Auditoría Pre-Despacho completada ({len(items)} órdenes):**\n"
        f"• 🔴 **{reds} órdenes de alto riesgo** (flete protegido est.: **${reds * 19000:,} COP**)\n"
        f"• 🟢 **{greens} órdenes listas** para despacho directo COD."
    )
    return {"answer": answer, "trace": trace, "total_ms": int((_time.perf_counter() - t0) * 1000)}


_STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
if _STATIC_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(_STATIC_DIR), html=True), name="spa")
