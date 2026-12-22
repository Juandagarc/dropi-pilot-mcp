"""Foto diaria del catálogo de Dropi leída con el MCP oficial (list_products).

El MCP solo entrega el stock y el precio de HOY. Para ver qué se está vendiendo hay que guardar una foto cada día
y comparar: si el stock de un producto baja de un día a otro, alguien lo vendió. Esta rutina recorre el catálogo
completo con un límite de consultas por minuto, guarda stock y precios por producto y día en SQLite (volumen
persistente) y responde las búsquedas de oportunidades sin volver a consultar Dropi.
"""
from __future__ import annotations

import asyncio
import logging
import os
import re
import sqlite3
import time
import unicodedata
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable
from urllib.parse import urlencode

from . import delivery_tower

logger = logging.getLogger(__name__)

PAGE_SIZE = 100
RATE_PER_MIN = int(os.getenv("CATALOG_RATE_PER_MIN", "45"))  # Dropi tolera ~100/min; dejamos margen para otras apps
MAX_PAGES = int(os.getenv("CATALOG_MAX_PAGES", "6000"))
RUN_HOUR_CO = int(os.getenv("CATALOG_RUN_HOUR_CO", "1"))  # 1:30 a. m. hora Colombia
RUN_MINUTE_CO = 30

STATUS: dict[str, Any] = {"running": False, "pages": 0, "products": 0, "started_at": None, "last_error": None}


def _db_path() -> Path:
    return Path(os.getenv("CATALOG_DB_PATH", "/app/persistent/catalog.db"))


def plain(text: str) -> str:
    """Minúsculas, sin tildes y con espacios simples (para buscar «limpiador» y «LIMPIADOR» igual)."""
    t = unicodedata.normalize("NFD", str(text or "").casefold())
    t = "".join(ch for ch in t if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9ñ ]+", " ", t)).strip()


def ads_library_url(product_name: str) -> str:
    """Construye una búsqueda canónica de palabras clave para Meta Ads Library."""
    query = plain(product_name)[:100]
    params = urlencode({
        "active_status": "active",
        "ad_type": "all",
        "country": "CO",
        "media_type": "all",
        "q": query,
        "search_type": "keyword_unordered",
    })
    return f"https://www.facebook.com/ads/library/?{params}"


def connect() -> sqlite3.Connection:
    path = _db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=30, check_same_thread=False)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS products (
            id INTEGER PRIMARY KEY, name TEXT, name_plain TEXT, name_key TEXT, categories TEXT,
            supplier_id INTEGER, sale_price REAL, suggested_price REAL, image_url TEXT,
            variations INTEGER, first_day TEXT, last_day TEXT);
        CREATE TABLE IF NOT EXISTS snapshots (
            product_id INTEGER, day TEXT, stock INTEGER, sale_price REAL, suggested_price REAL,
            PRIMARY KEY (product_id, day));
        CREATE INDEX IF NOT EXISTS ix_snap_day ON snapshots(day);
        CREATE INDEX IF NOT EXISTS ix_prod_key ON products(name_key);
        CREATE TABLE IF NOT EXISTS runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT, started_at TEXT, finished_at TEXT,
            pages INTEGER, products INTEGER, status TEXT, error TEXT);
        """
    )
    cols = {r[1] for r in conn.execute("PRAGMA table_info(runs)")}
    if "next_start" not in cols:
        conn.execute("ALTER TABLE runs ADD COLUMN next_start INTEGER DEFAULT 0")
    if "complete" not in cols:
        conn.execute("ALTER TABLE runs ADD COLUMN complete INTEGER DEFAULT 0")
    conn.commit()
    return conn


_ITEM = re.compile(r"^  - id: (\d+)\s*$")
_VAR = re.compile(r"^\s{6,}- id: \d+")
_FIELD = re.compile(r"^\s{4}([a-z_]+): (.*)$")
_VSTOCK = re.compile(r"^\s{8,}stock: (-?\d+)")
_CATS = re.compile(r"^\s{4}categories\[\d+\]: (.*)$")
_URL = re.compile(r'^\s{6,}"(https?://[^"]+)"')


def parse_products(raw: str) -> list[dict[str, Any]]:
    """Lee la salida TOON de list_products, sumando el stock de las variaciones."""
    items: list[dict[str, Any]] = []
    cur: dict[str, Any] | None = None
    in_var = False
    for line in raw.splitlines():
        m = _ITEM.match(line)
        if m:
            cur = {"id": int(m.group(1)), "var_stock": 0, "variations": 0, "categories": "", "image_url": ""}
            items.append(cur)
            in_var = False
            continue
        if cur is None:
            continue
        if _VAR.match(line):
            in_var = True
            cur["variations"] += 1
            continue
        if in_var:
            v = _VSTOCK.match(line)
            if v:
                cur["var_stock"] += max(0, int(v.group(1)))
            continue
        c = _CATS.match(line)
        if c:
            cur["categories"] = c.group(1).strip()
            continue
        u = _URL.match(line)
        if u and not cur["image_url"]:
            cur["image_url"] = u.group(1)
            continue
        f = _FIELD.match(line)
        if f:
            key, val = f.group(1), f.group(2).strip().strip('"')
            cur[key] = None if val == "null" else val
    out = []
    for p in items:
        def num(k: str) -> float:
            try:
                return float(p.get(k) or 0)
            except ValueError:
                return 0.0
        stock = p["var_stock"] if p["variations"] else int(num("stock"))
        out.append({
            "id": p["id"], "name": p.get("name") or "", "categories": p.get("categories") or "",
            "supplier_id": int(num("supplier_id")) or None, "sale_price": num("sale_price"),
            "suggested_price": num("suggested_price"), "stock": int(stock), "image_url": p.get("image_url") or "",
            "variations": p["variations"],
        })
    return out


def _save_page(conn: sqlite3.Connection, day: str, products: list[dict[str, Any]]) -> None:
    rows_p, rows_s = [], []
    for p in products:
        np_ = plain(p["name"])
        rows_p.append((p["id"], p["name"], np_, np_, p["categories"], p["supplier_id"], p["sale_price"],
                       p["suggested_price"], p["image_url"], p["variations"], day, day))
        rows_s.append((p["id"], day, p["stock"], p["sale_price"], p["suggested_price"]))
    conn.executemany(
        """INSERT INTO products (id,name,name_plain,name_key,categories,supplier_id,sale_price,suggested_price,image_url,variations,first_day,last_day)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET name=excluded.name, name_plain=excluded.name_plain, name_key=excluded.name_key,
             categories=excluded.categories, supplier_id=excluded.supplier_id, sale_price=excluded.sale_price,
             suggested_price=excluded.suggested_price, image_url=CASE WHEN excluded.image_url<>'' THEN excluded.image_url ELSE products.image_url END,
             variations=excluded.variations, last_day=excluded.last_day""", rows_p)
    conn.executemany(
        "INSERT OR REPLACE INTO snapshots (product_id,day,stock,sale_price,suggested_price) VALUES (?,?,?,?,?)", rows_s)
    conn.commit()


async def crawl(call_tool: Callable[[str, dict[str, Any]], Awaitable[dict[str, Any]]], *, max_pages: int | None = None) -> dict[str, Any]:
    """Recorre el catálogo completo. Una sola corrida a la vez."""
    if STATUS["running"]:
        return {"started": False, "reason": "Ya hay una corrida en curso."}
    STATUS.update(running=True, pages=0, products=0, started_at=datetime.now(timezone.utc).isoformat(), last_error=None)
    day = delivery_tower.today_co().isoformat()
    conn = connect()  # todas las escrituras en el mismo hilo: un corte nunca deja una escritura a medias
    # Si un reinicio cortó la foto de hoy, se retoma desde la última página guardada en vez de empezar de cero.
    prev = conn.execute("SELECT id, next_start, pages, products FROM runs WHERE day=? AND complete=0 AND next_start>0 ORDER BY id DESC LIMIT 1", (day,)).fetchone()
    if prev:
        run_id, start, pages, total = prev[0], int(prev[1] or 0), int(prev[2] or 0), int(prev[3] or 0)
        conn.execute("UPDATE runs SET status='running' WHERE id=?", (run_id,))
    else:
        run_id = conn.execute("INSERT INTO runs (day, started_at, status) VALUES (?,?,?)", (day, STATUS["started_at"], "running")).lastrowid
        start, pages, total = 0, 0, 0
    conn.commit()
    STATUS.update(pages=pages, products=total)
    interval = 60.0 / max(1, RATE_PER_MIN)
    status, error, empty, complete = "ok", None, 0, False
    limit = max_pages or MAX_PAGES
    try:
        while pages < limit:
            t0 = time.monotonic()
            for attempt in range(4):
                res = await call_tool("list_products", {"page_size": PAGE_SIZE, "start_data": start, "get_stock": True})
                if not (res.get("result") or {}).get("isError"):
                    break
                await asyncio.sleep(20 * (attempt + 1))  # espera creciente si Dropi limita
            else:
                raise RuntimeError("Dropi rechazó varias veces la misma página del catálogo.")
            products = parse_products(res.get("raw") or "")
            retries = 0
            while not products and empty < 3 and retries < 3:  # si Dropi limita, devuelve páginas vacías un rato: esperar y reintentar
                retries += 1
                STATUS["last_error"] = f"Página vacía en {start}; reintento {retries}: {(res.get('raw') or '')[:80]}"
                await asyncio.sleep(20 * retries)
                res = await call_tool("list_products", {"page_size": PAGE_SIZE, "start_data": start, "get_stock": True})
                products = parse_products(res.get("raw") or "")
            if products:
                _save_page(conn, day, products)
            pages += 1
            total += len(products)
            STATUS.update(pages=pages, products=total)
            if not products:  # Dropi devuelve ~87 por página aunque se pidan 100: solo se para con una página vacía
                empty += 1
                if empty >= 10:  # el catálogo termina entre 300.000 y 400.000; solo se para con muchas vacías seguidas
                    complete = True
                    break
            else:
                empty = 0
            start += PAGE_SIZE
            conn.execute("UPDATE runs SET next_start=?, pages=?, products=? WHERE id=?", (start, pages, total, run_id))
            conn.commit()
            await asyncio.sleep(max(0.0, interval - (time.monotonic() - t0)))
        else:
            complete = True
    except Exception as exc:  # la corrida queda registrada como parcial; lo guardado sirve
        status, error = "partial", f"{type(exc).__name__}: {exc}"[:300]
        STATUS["last_error"] = error
        logger.warning("Corrida del catálogo incompleta: %s", error)
    finally:
        if not complete and status == "ok":
            status = "interrupted"  # reinicio o cancelación: se retoma en la próxima arrancada
        conn.execute("UPDATE runs SET finished_at=?, pages=?, products=?, status=?, error=?, complete=? WHERE id=?",
                     (datetime.now(timezone.utc).isoformat(), pages, total, status, error, 1 if complete else 0, run_id))
        conn.commit()
        conn.close()
        STATUS["running"] = False
    return {"started": True, "day": day, "pages": pages, "products": total, "status": status}


def _seconds_until_next_run() -> float:
    now = datetime.now(timezone.utc) - timedelta(hours=5)  # hora Colombia (sin horario de verano)
    target = now.replace(hour=RUN_HOUR_CO, minute=RUN_MINUTE_CO, second=0, microsecond=0)
    if target <= now:
        target += timedelta(days=1)
    return (target - now).total_seconds()


async def nightly_loop(get_call_tool: Callable[[], Callable[[str, dict[str, Any]], Awaitable[dict[str, Any]]] | None]) -> None:
    """Corre la foto todas las madrugadas. Si hoy aún no hay foto, la toma al arrancar."""
    await asyncio.sleep(60)
    try:
        if not await asyncio.to_thread(has_day, delivery_tower.today_co().isoformat()):
            for _ in range(60):  # la sesión de Dropi puede tardar en cargar después de un reinicio
                call = get_call_tool()
                if call:
                    await crawl(call)
                    break
                await asyncio.sleep(60)
    except Exception as exc:
        logger.warning("No se pudo tomar la foto inicial del catálogo: %s", type(exc).__name__)
    while True:
        await asyncio.sleep(_seconds_until_next_run())
        try:
            call = get_call_tool()
            if call:
                await crawl(call)
        except Exception as exc:
            logger.warning("Falló la foto nocturna del catálogo: %s", type(exc).__name__)


def has_day(day: str) -> bool:
    path = _db_path()
    if not path.exists():
        return False
    conn = connect()
    try:
        row = conn.execute("SELECT 1 FROM runs WHERE day=? AND complete=1 LIMIT 1", (day,)).fetchone()
        return bool(row)
    finally:
        conn.close()


def status() -> dict[str, Any]:
    info: dict[str, Any] = {"running": STATUS["running"], "progress": {"pages": STATUS["pages"], "products": STATUS["products"]},
                            "rate_per_min": RATE_PER_MIN, "days": [], "products": 0, "last_run": None}
    if not _db_path().exists():
        return info
    conn = connect()
    try:
        info["days"] = [r[0] for r in conn.execute("SELECT DISTINCT day FROM snapshots ORDER BY day")]
        info["products"] = conn.execute("SELECT COUNT(*) FROM products").fetchone()[0]
        r = conn.execute("SELECT day, started_at, finished_at, pages, products, status FROM runs ORDER BY id DESC LIMIT 1").fetchone()
        if r:
            info["last_run"] = dict(zip(["day", "started_at", "finished_at", "pages", "products", "status"], r))
    finally:
        conn.close()
    return info


def opportunities(q: str = "", include: list[str] | None = None, exclude: list[str] | None = None,
                  max_suppliers: int | None = None, min_stock: int = 0, only_moving: bool = False,
                  sort: str = "moved", days: int = 7, limit: int = 60) -> dict[str, Any]:
    """Productos ordenados por unidades movidas (bajas de stock entre fotos), con filtros tipo buscador."""
    st = status()
    if not st["days"]:
        return {"history_days": 0, "since": None, "items": [], "status": st}
    conn = connect()
    try:
        all_days = st["days"]
        window = all_days[-max(2, days + 1):]
        since = window[0]
        last_day = all_days[-1]
        where, params = ["s.day = ?"], [last_day]
        if q.strip():
            qp = plain(q)
            if qp.isdigit():
                where.append("p.id = ?")
                params.append(int(qp))
            else:
                for word in qp.split():
                    where.append("p.name_plain LIKE ?")
                    params.append(f"%{word}%")
        for cat in include or []:
            where.append("p.categories LIKE ?")
            params.append(f"%{cat}%")
        for cat in exclude or []:
            where.append("p.categories NOT LIKE ?")
            params.append(f"%{cat}%")
        if min_stock > 0:
            where.append("s.stock >= ?")
            params.append(min_stock)
        order = {"moved": "moved DESC, s.stock DESC", "stock": "s.stock DESC", "price": "p.sale_price ASC",
                 "margin": "(p.suggested_price - p.sale_price) DESC"}.get(sort, "moved DESC")
        sql = f"""
        WITH hist AS (
            SELECT product_id, day, stock, sale_price,
                   LAG(stock) OVER (PARTITION BY product_id ORDER BY day) AS prev_stock,
                   LAG(sale_price) OVER (PARTITION BY product_id ORDER BY day) AS prev_price
            FROM snapshots WHERE day >= ?),
        mv AS (
            SELECT product_id,
                   SUM(CASE WHEN prev_stock > stock THEN prev_stock - stock ELSE 0 END) AS moved,
                   SUM(CASE WHEN prev_price IS NOT NULL AND prev_price <> sale_price THEN 1 ELSE 0 END) AS price_changes,
                   COUNT(*) AS points
            FROM hist GROUP BY product_id),
        sup AS (SELECT name_key, COUNT(DISTINCT supplier_id) AS suppliers FROM products GROUP BY name_key)
        SELECT p.id, p.name, p.categories, p.supplier_id, p.sale_price, p.suggested_price, p.image_url, s.stock,
               COALESCE(mv.moved, 0) AS moved, COALESCE(mv.price_changes, 0), COALESCE(sup.suppliers, 1), COALESCE(mv.points, 1)
        FROM snapshots s JOIN products p ON p.id = s.product_id
        LEFT JOIN mv ON mv.product_id = p.id
        LEFT JOIN sup ON sup.name_key = p.name_key
        WHERE {' AND '.join(where)}
        {'AND COALESCE(mv.moved,0) > 0' if only_moving else ''}
        {'AND COALESCE(sup.suppliers,1) <= ' + str(int(max_suppliers)) if max_suppliers else ''}
        ORDER BY {order} LIMIT ?"""
        rows = conn.execute(sql, [since, *params, max(1, min(200, limit))]).fetchall()
        items = []
        for r in rows:
            items.append({
                "id": r[0], "name": r[1], "categories": r[2], "supplier_id": r[3], "sale_price": r[4],
                "suggested_price": r[5], "image_url": r[6], "stock": r[7], "moved": r[8], "price_changes": r[9],
                "suppliers": r[10], "points": r[11],
                "margin": max(0.0, (r[5] or 0) - (r[4] or 0)),
                "ads_url": ads_library_url(r[1]),
            })
        return {"history_days": len(all_days), "since": since, "last_day": last_day, "items": items, "status": st}
    finally:
        conn.close()


def product_history(product_id: int, days: int = 30) -> dict[str, Any] | None:
    """Serie histórica diaria de stock, movimientos, precios y proveedores alternativos de un producto."""
    if not _db_path().exists():
        return None
    conn = connect()
    try:
        prod = conn.execute(
            "SELECT id, name, categories, supplier_id, sale_price, suggested_price, image_url, name_key "
            "FROM products WHERE id = ?",
            (int(product_id),),
        ).fetchone()
        if prod is None:
            return None
        rows = conn.execute(
            "SELECT day, stock, sale_price FROM snapshots WHERE product_id = ? ORDER BY day DESC LIMIT ?",
            (int(product_id), max(1, min(90, int(days)))),
        ).fetchall()
        rows = list(reversed(rows))
        series: list[dict[str, Any]] = []
        total_moved = 0
        total_restocked = 0
        price_changes = 0
        prev_stock: int | None = None
        prev_price: float | None = None
        for day, stock, sale_price in rows:
            s_val = int(stock or 0)
            p_val = float(sale_price or 0)
            stock_delta = (s_val - prev_stock) if prev_stock is not None else 0
            moved = (prev_stock - s_val) if (prev_stock is not None and prev_stock > s_val) else 0
            restocked = (s_val - prev_stock) if (prev_stock is not None and s_val > prev_stock) else 0
            price_delta = (p_val - prev_price) if prev_price is not None else 0.0
            if prev_price is not None and p_val != prev_price:
                price_changes += 1
            total_moved += moved
            total_restocked += restocked
            series.append({
                "day": day,
                "stock": s_val,
                "sale_price": p_val,
                "stock_delta": stock_delta,
                "moved": moved,
                "restocked": restocked,
                "price_delta": price_delta,
            })
            prev_stock = s_val
            prev_price = p_val

        stocks = [x["stock"] for x in series]
        prices = [x["sale_price"] for x in series if x["sale_price"] > 0]
        obs_days = max(1, len(series) - 1) if len(series) > 1 else 1
        last_day = series[-1]["day"] if series else None
        alts: list[dict[str, Any]] = []
        if prod[7]:
            alt_rows = conn.execute(
                """SELECT p.id, p.name, p.supplier_id, COALESCE(s.sale_price, p.sale_price), COALESCE(s.stock, 0)
                   FROM products p
                   LEFT JOIN snapshots s ON s.product_id = p.id AND s.day = p.last_day
                   WHERE p.name_key = ? AND p.id <> ?
                   ORDER BY COALESCE(s.sale_price, p.sale_price) ASC LIMIT 10""",
                (prod[7], int(product_id)),
            ).fetchall()
            alts = [
                {"id": r[0], "name": r[1], "supplier_id": r[2], "sale_price": r[3], "stock": r[4]}
                for r in alt_rows
            ]

        return {
            "product": {
                "id": prod[0], "name": prod[1], "categories": prod[2], "supplier_id": prod[3],
                "sale_price": prod[4], "suggested_price": prod[5], "image_url": prod[6],
                "stock": stocks[-1] if stocks else 0,
                "ads_url": ads_library_url(prod[1]),
            },
            "summary": {
                "days": len(series),
                "last_day": last_day,
                "total_moved": total_moved,
                "total_restocked": total_restocked,
                "avg_daily_moved": round(total_moved / obs_days, 1) if len(series) > 1 else 0.0,
                "price_changes": price_changes,
                "min_stock": min(stocks) if stocks else 0,
                "max_stock": max(stocks) if stocks else 0,
                "min_price": min(prices) if prices else float(prod[4] or 0),
                "max_price": max(prices) if prices else float(prod[4] or 0),
            },
            "series": series,
            "alternatives": alts,
        }
    finally:
        conn.close()


def categories(limit: int = 40) -> list[str]:
    if not _db_path().exists():
        return []
    conn = connect()
    try:
        counts: dict[str, int] = {}
        for (cats,) in conn.execute("SELECT categories FROM products"):
            for c in (cats or "").split(","):
                c = c.strip()
                if c:
                    counts[c] = counts.get(c, 0) + 1
        return [c for c, _ in sorted(counts.items(), key=lambda kv: -kv[1])[:limit]]
    finally:
        conn.close()
