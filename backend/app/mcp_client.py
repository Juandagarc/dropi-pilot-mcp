"""Standalone Dropi MCP Client (Streamable HTTP 2025-03-26 + TOON parser + Read-Only Lock)."""
from __future__ import annotations

import asyncio
import hashlib
import json
import re
import secrets
import time
from base64 import urlsafe_b64encode
from typing import Any, Callable

import httpx

DROPI_MCP_URL = "https://mcp.dropi.co/mcp"
DROPI_OAUTH_AUTHORIZE = "https://mcp.dropi.co/login/authorize"
DROPI_OAUTH_TOKEN = "https://mcp.dropi.co/oauth/token"
DROPI_OAUTH_REGISTER = "https://mcp.dropi.co/oauth/register"

STATIC_RESOURCES = (
    "dropi://logistic/carriers",
    "dropi://logistic/departments",
    "dropi://orders/statuses",
    "dropi://products/categories",
)

# Herramientas de solo lectura del MCP oficial de Dropi que DropiPilot puede usar.
READ_ONLY_TOOLS = frozenset({
    "list_orders", "get_order", "get_customer_fingerprint_profile", "quote_shipping",
    "search_cities", "list_products", "get_product", "list_carriers", "list_departments",
    "list_statuses", "list_categories",
})

_AUTH_FAILURE_MARKERS = (
    "token has been revoked", "token revoked", "invalid token", "expired token", "token expired",
    "invalid_grant", "unauthorized", "sesion mcp no valida", "sesión mcp no válida",
)


def _auth_failure_message(res: dict[str, Any]) -> str | None:
    error = res.get("error")
    if isinstance(error, dict):
        message = str(error.get("message") or "")
        if any(marker in message.casefold() for marker in _AUTH_FAILURE_MARKERS):
            return message
    result = res.get("result")
    if isinstance(result, dict) and result.get("isError"):
        content = result.get("content") or []
        message = str(content[0].get("text") or "") if content and isinstance(content[0], dict) else ""
        if any(marker in message.casefold() for marker in _AUTH_FAILURE_MARKERS):
            return message
    return None


def generate_pkce_pair() -> tuple[str, str]:
    """Generate (code_verifier, code_challenge) for OAuth2 PKCE."""
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


def parse_toon_items(text: str) -> list[dict[str, str]]:
    """Parse Dropi's compact TOON output (both tabular `items[N]{cols}:` and `- key: val` formats)."""
    import csv
    import io

    lines = text.splitlines()
    # 1. Check for tabular TOON header with >=2 columns: `items[N]{col1,col2,...}:`
    for idx, line in enumerate(lines):
        m_hdr = re.match(r'^\s*[a-zA-Z0-9_]+\[\d+\]\{([^}]+,[^}]+)\}:\s*$', line)
        if m_hdr:
            cols = [c.strip() for c in m_hdr.group(1).split(",")]
            items: list[dict[str, str]] = []
            for row_line in lines[idx + 1:]:
                s = row_line.strip()
                if not s or not (s.startswith('"') or s[0].isalnum()):
                    if items and ":" in s and not s.startswith('"'):
                        break
                    continue
                try:
                    vals = next(csv.reader(io.StringIO(s)))
                except Exception:
                    continue
                if len(vals) >= len(cols):
                    items.append({c: vals[i].strip() for i, c in enumerate(cols)})
            if items:
                return items

    # 2. Fallback: YAML-like `- key: val` list format (with gallery urlS3 & categories)
    items = []
    cur: dict[str, str] | None = None
    expect_gallery_url = False
    for line in lines:
        s = line.strip()
        if expect_gallery_url:
            expect_gallery_url = False
            if s.startswith("http") and cur is not None and not cur.get("image_url"):
                cur["image_url"] = s
                continue
        if re.match(r'^gallery\[\d+\]\{urlS3\}:$', s):
            expect_gallery_url = True
            continue
        m_cat = re.match(r'^categories\[\d+\]:\s*(.+)$', s)
        if m_cat and cur is not None:
            cur["category"] = m_cat.group(1).strip()
            continue
        m_start = re.match(r'^\s*-\s+([a-zA-Z0-9_]+):\s*(.*)$', line)
        if m_start:
            if cur:
                items.append(cur)
            cur = {m_start.group(1): m_start.group(2).strip().strip('"')}
            continue
        if cur is not None:
            m_kv = re.match(r'^\s+([a-zA-Z0-9_]+):\s*(.*)$', line)
            if m_kv:
                cur[m_kv.group(1)] = m_kv.group(2).strip().strip('"')
    if cur:
        items.append(cur)
    return items


def parse_toon_products(text: str) -> list[dict[str, Any]]:
    """Parse Dropi product TOON in both row and list formats, including image/gallery URL variants."""
    blocks = re.split(r'\r?\n\s*-\s+id:\s*', "\n" + text.strip())
    out: list[dict[str, Any]] = []

    def image_urls(block: str) -> list[str]:
        found: list[str] = []
        seen: set[str] = set()
        lines = block.splitlines()
        image_key = re.compile(r'(?:image|img|photo|foto|picture|thumbnail|thumb|cover|portada|gallery|galeria|urlS3)', re.I)
        url_pattern = re.compile(r'https?://[^\s"\'<>]+', re.I)
        for index, line in enumerate(lines):
            urls = url_pattern.findall(line)
            keyed = bool(image_key.search(line))
            if keyed and not urls:
                for candidate in lines[index + 1:index + 3]:
                    candidate = candidate.strip().strip('"\'')
                    if candidate.startswith(('https://', 'http://')):
                        urls.extend(url_pattern.findall(candidate))
                        break
                    if candidate and ':' in candidate:
                        break
            for url in urls:
                url = url.rstrip(',]})')
                if (url and url not in seen and (keyed or re.search(r'\.(?:jpe?g|png|webp|gif|avif)(?:[?#]|$)', url, re.I))):
                    seen.add(url)
                    found.append(url)
        return found[:30]

    for b in blocks[1:]:
        m_name = re.search(r'\r?\n\s*name:\s*(.+)', b)
        if not m_name:
            continue
        pid = b.splitlines()[0].strip().strip('"')
        sku = (re.search(r'\r?\n\s*(?:sku|reference|code):\s*(.+)', b) or [None, ""])[1].strip().strip('"')
        sale = (re.search(r'\r?\n\s*sale_price:\s*(\d+(?:\.\d+)?)', b) or [None, "0"])[1]
        sug = (re.search(r'\r?\n\s*suggested_price:\s*(\d+(?:\.\d+)?)', b) or [None, sale])[1]
        stk = (re.search(r'\r?\n\s*stock:\s*(\d+)', b) or [None, "0"])[1]
        cat = (re.search(r'\r?\n\s*categories\[\d+\]:\s*(.+)', b) or [None, "Dropi"])[1].strip()
        images = image_urls(b)
        img = images[0] if images else ""
        m_type = re.search(r'\r?\n\s*(?:type|product_type|ptype|tipo):\s*["\']?([A-Za-z_]+)', b)
        m_variations = re.search(r'\r?\n\s*variations\[(\d+)\]', b)
        product_type = m_type.group(1).upper() if m_type else (
            "VARIABLE" if m_variations and int(m_variations.group(1)) > 0 else "SIMPLE"
        )
        if product_type not in ("SIMPLE", "VARIABLE", "COMBO"):
            product_type = "VARIABLE" if m_variations and int(m_variations.group(1)) > 0 else "SIMPLE"
        out.append({
            "id": pid,
            "sku": "" if sku.lower() in ("null", "none") else sku,
            "name": m_name.group(1).strip().strip('"'),
            "sale_price": float(sale),
            "suggested_price": float(sug),
            "stock": int(stk),
            "category": cat,
            "type": product_type,
            "image_url": img,
            "images": images,
        })
    if out:
        return out

    # Some MCP responses use a flat TOON table instead of YAML-like product blocks.
    for row in parse_toon_items(text):
        values = {re.sub(r'[^a-z0-9]', '', str(key).lower()): value for key, value in row.items()}
        pid = values.get('id') or values.get('productid') or values.get('dropiproductid')
        name = values.get('name') or values.get('title')
        if not pid or not name:
            continue
        images = image_urls('\n'.join(f'{key}: {value}' for key, value in row.items()))
        try:
            sale = float(str(values.get('saleprice') or values.get('price') or 0).replace(',', ''))
        except (TypeError, ValueError):
            sale = 0.0
        try:
            suggested = float(str(values.get('suggestedprice') or sale).replace(',', ''))
        except (TypeError, ValueError):
            suggested = sale
        try:
            stock = int(float(str(values.get('stock') or 0).replace(',', '')))
        except (TypeError, ValueError):
            stock = 0
        out.append({
            'id': str(pid).strip().strip('"'),
            'sku': str(values.get('sku') or values.get('reference') or '').strip(),
            'name': str(name).strip().strip('"'),
            'sale_price': sale,
            'suggested_price': suggested,
            'stock': stock,
            'category': str(values.get('category') or values.get('categories') or 'Dropi').strip(),
            'type': str(values.get('type') or values.get('producttype') or 'SIMPLE').upper(),
            'image_url': images[0] if images else '',
            'images': images,
        })
    return out


def parse_toon_kv(text: str) -> dict[str, Any]:
    """Parse flat TOON key-value output (e.g. get_customer_fingerprint_profile)."""
    out: dict[str, Any] = {}
    for line in text.splitlines():
        m = re.match(r'^\s*([a-zA-Z0-9_]+):\s*(.+)$', line)
        if m:
            k, v = m.group(1), m.group(2).strip().strip('"')
            try:
                out[k] = float(v) if "." in v else int(v)
            except ValueError:
                out[k] = v
    return out


class DropiMcpClient:
    """Async client for Dropi's official MCP server with Read-Only Lock & resource cache."""

    def __init__(
        self,
        access_token: str | None = None,
        read_only_lock: bool = True,
        token_provider: Callable[[bool], str | None] | None = None,
        on_token_change: Callable[[str | None], None] | None = None,
    ) -> None:
        self.access_token = access_token
        self.read_only_lock = read_only_lock
        self.token_provider = token_provider
        self.on_token_change = on_token_change
        self.session_id: str | None = None
        self.last_error: str | None = None
        self._request_id = int(time.time() * 1000) % 100000
        self._resource_cache: dict[str, tuple[float, Any]] = {}
        self._cache_ttl = 86400.0  # 24h cache for static dropi:// resources

    def _next_request_id(self) -> int:
        self._request_id = (self._request_id + 1) % 100000
        return self._request_id

    async def sync_access_token(self, *, force: bool = False) -> bool:
        """Reload the shared OAuth token so a rotated token replaces the in-memory snapshot."""
        if not self.token_provider:
            return False
        try:
            token = await asyncio.to_thread(self.token_provider, force)
        except Exception:
            # A temporary database problem should not erase a token that may still work.
            return False
        if token == self.access_token:
            return False
        self.access_token = token
        self.session_id = None
        self._resource_cache.clear()
        self.last_error = None if token else "La conexión con Dropi no está activa. Vuelve a conectar tu cuenta Dropi."
        if self.on_token_change:
            self.on_token_change(token)
        return True

    def _headers(self) -> dict[str, str]:
        if not self.access_token:
            raise ValueError("No Dropi MCP access token configured.")
        h = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }
        if self.session_id:
            h["Mcp-Session-Id"] = self.session_id
        return h

    async def _post(self, body: dict[str, Any]) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(DROPI_MCP_URL, json=body, headers=self._headers())
            resp.raise_for_status()
            sid = resp.headers.get("Mcp-Session-Id") or resp.headers.get("mcp-session-id")
            if sid:
                self.session_id = sid
            raw = resp.text.strip()
            if raw.startswith("{"):
                return json.loads(raw)
            for line in raw.splitlines():
                if line.startswith("data:"):
                    try:
                        parsed = json.loads(line[5:].strip())
                        if "result" in parsed or "error" in parsed:
                            return parsed
                    except json.JSONDecodeError:
                        continue
            return {}

    async def initialize(self) -> dict[str, Any]:
        res = await self._post({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "dropi-pilot-mcp", "version": "1.0.0"},
            },
        })
        try:
            await self._post({"jsonrpc": "2.0", "method": "notifications/initialized"})
        except Exception:
            pass
        return res.get("result", {})

    async def call_tool(
        self,
        name: str,
        arguments: dict[str, Any] | None = None,
        *,
        confirm_write: bool = False,
    ) -> dict[str, Any]:
        if name not in READ_ONLY_TOOLS:
            # DropiPilot es de solo lectura: nunca crea, edita ni cancela pedidos en Dropi.
            # Un pedido real solo lo crea una persona desde Dropi, después de revisarlo.
            raise PermissionError(
                f"`{name}` no está permitido: DropiPilot solo consulta Dropi y nunca crea pedidos."
            )
        await self.sync_access_token()
        if not self.access_token:
            raise RuntimeError("Dropi no está conectado. Conecta tu cuenta Dropi.")

        async def request_tool() -> dict[str, Any]:
            if not self.session_id:
                await self.initialize()
            return await self._post({
                "jsonrpc": "2.0",
                "id": self._next_request_id(),
                "method": "tools/call",
                "params": {"name": name, "arguments": arguments or {}},
            })

        res: dict[str, Any] | None = None
        for attempt in range(2):
            try:
                res = await request_tool()
            except httpx.HTTPStatusError as exc:
                if (attempt == 0 and self.token_provider and exc.response.status_code in (401, 403)
                        and await self.sync_access_token(force=True) and self.access_token):
                    self.session_id = None
                    continue
                self.last_error = f"Dropi rechazó la sesión OAuth (HTTP {exc.response.status_code})."
                raise
            auth_error = _auth_failure_message(res)
            if attempt == 0 and auth_error and self.token_provider:
                changed = await self.sync_access_token(force=True)
                if changed and self.access_token:
                    self.session_id = None
                    continue
            if auth_error:
                self.last_error = "Dropi rechazó la sesión OAuth; se requiere una conexión vigente."
            break

        if res is None:
            raise RuntimeError("Dropi no respondió al consultar la herramienta MCP.")
        if "error" in res:
            raise RuntimeError(res["error"].get("message", "Error en Dropi MCP"))
        content = res.get("result", {}).get("content", [])
        text = content[0].get("text", "") if content else ""
        if name == "list_products" and res.get("result", {}).get("isError") and not _auth_failure_message(res):
            # Dropi can return a stale session bound to a different account role.
            # Re-initialize once before declaring the catalog unavailable.
            self.session_id = None
            await self.initialize()
            res = await self._post({
                "jsonrpc": "2.0",
                "id": self._next_request_id(),
                "method": "tools/call",
                "params": {"name": name, "arguments": arguments or {}},
            })
            if "error" in res:
                raise RuntimeError(res["error"].get("message", "Error en Dropi MCP"))
            content = res.get("result", {}).get("content", [])
            text = content[0].get("text", "") if content else ""
        self.last_error = text if res.get("result", {}).get("isError") else None
        return {"raw": text, "result": res.get("result", {})}

    async def read_resource(self, uri: str) -> Any:
        now = time.time()
        cached = self._resource_cache.get(uri)
        if cached and (now - cached[0]) < self._cache_ttl:
            return cached[1]
        await self.sync_access_token()
        if not self.access_token:
            raise RuntimeError("Dropi no está conectado. Conecta tu cuenta Dropi.")
        if not self.session_id:
            await self.initialize()
        res = await self._post({
            "jsonrpc": "2.0",
            "id": self._next_request_id(),
            "method": "resources/read",
            "params": {"uri": uri},
        })
        contents = res.get("result", {}).get("contents", [])
        self._resource_cache[uri] = (now, contents)
        return contents
