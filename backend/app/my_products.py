"""«Tus productos»: lo que vendes cruzado con la foto diaria del catálogo.

Para cada producto de tus pedidos de los últimos 30 días calcula unidades por día, días de stock que le quedan al
proveedor, si el proveedor cambió el precio y si otro proveedor tiene el mismo producto más barato. Los productos
de cada pedido se leen con get_order (MCP) una sola vez y se guardan en la base del catálogo.
"""
from __future__ import annotations

import asyncio
import time
from datetime import date, timedelta
from typing import Any, Awaitable, Callable

from . import catalog_snapshot as cs
from .mcp_client import parse_toon_items

SYNC: dict[str, Any] = {"running": False, "done": 0, "pending": 0}
_SYNC_BY_ACCOUNT: dict[str, dict[str, Any]] = {}


def sync_state(account_key: str = "store") -> dict[str, Any]:
    if account_key == "store":
        return SYNC
    return _SYNC_BY_ACCOUNT.setdefault(account_key, {"running": False, "done": 0, "pending": 0})


def _ensure(conn) -> None:
    conn.execute("""CREATE TABLE IF NOT EXISTS order_items (
        order_id TEXT, product_id INTEGER, product_name TEXT, qty INTEGER, unit_price REAL, created_at TEXT,
        PRIMARY KEY (order_id, product_id))""")
    conn.execute("CREATE TABLE IF NOT EXISTS order_items_done (order_id TEXT PRIMARY KEY, created_at TEXT)")
    conn.execute("""CREATE TABLE IF NOT EXISTS visitor_order_items (
        account_key TEXT, order_id TEXT, product_id INTEGER, product_name TEXT, qty INTEGER, unit_price REAL, created_at TEXT,
        PRIMARY KEY (account_key, order_id, product_id))""")
    conn.execute("""CREATE TABLE IF NOT EXISTS visitor_order_items_done (
        account_key TEXT, order_id TEXT, created_at TEXT,
        PRIMARY KEY (account_key, order_id))""")
    conn.commit()


def missing(orders: list[dict[str, Any]], account_key: str = "store") -> list[dict[str, Any]]:
    conn = cs.connect()
    try:
        _ensure(conn)
        if account_key == "store":
            done = {r[0] for r in conn.execute("SELECT order_id FROM order_items_done")}
        else:
            done = {r[0] for r in conn.execute("SELECT order_id FROM visitor_order_items_done WHERE account_key=?", (account_key,))}
    finally:
        conn.close()
    return [o for o in orders if str(o.get("order_id")) not in done]


async def sync(call: Callable[[str, dict[str, Any]], Awaitable[dict[str, Any]]], orders: list[dict[str, Any]],
               rate_per_min: int = 40, account_key: str = "store") -> None:
    st = sync_state(account_key)
    if st["running"]:
        return
    todo = missing(orders, account_key=account_key)
    st.update(running=True, done=0, pending=len(todo))
    conn = cs.connect()
    try:
        _ensure(conn)
        interval = 60.0 / rate_per_min
        for o in todo:
            t0 = time.monotonic()
            oid = str(o.get("order_id"))
            try:
                res = await call("get_order", {"id": oid})
                if not (res.get("result") or {}).get("isError"):
                    for it in parse_toon_items(res.get("raw") or ""):
                        try:
                            pid = int(float(it.get("product_id") or 0))
                        except ValueError:
                            continue
                        if not pid:
                            continue
                        if account_key == "store":
                            conn.execute("INSERT OR REPLACE INTO order_items VALUES (?,?,?,?,?,?)",
                                         (oid, pid, it.get("product_name") or "", int(float(it.get("qty") or 1)),
                                          float(it.get("unit_price") or 0), str(o.get("created_at") or "")[:10]))
                        else:
                            conn.execute("INSERT OR REPLACE INTO visitor_order_items VALUES (?,?,?,?,?,?,?)",
                                         (account_key, oid, pid, it.get("product_name") or "", int(float(it.get("qty") or 1)),
                                          float(it.get("unit_price") or 0), str(o.get("created_at") or "")[:10]))
                    if account_key == "store":
                        conn.execute("INSERT OR REPLACE INTO order_items_done VALUES (?,?)", (oid, str(o.get("created_at") or "")[:10]))
                    else:
                        conn.execute("INSERT OR REPLACE INTO visitor_order_items_done VALUES (?,?,?)",
                                     (account_key, oid, str(o.get("created_at") or "")[:10]))
                    conn.commit()
            except Exception:
                pass
            st["done"] += 1
            await asyncio.sleep(max(0.0, interval - (time.monotonic() - t0)))
    finally:
        conn.close()
        st["running"] = False


def report(today: date, cancelled_ids: set[str] | None = None, account_key: str = "store") -> dict[str, Any]:
    cancelled_ids = cancelled_ids or set()
    conn = cs.connect()
    try:
        _ensure(conn)
        d30 = (today - timedelta(days=29)).isoformat()
        d7 = (today - timedelta(days=6)).isoformat()
        if account_key == "store":
            rows = conn.execute("""SELECT product_id, MAX(product_name), order_id, qty, created_at FROM order_items
                                   WHERE created_at >= ? GROUP BY order_id, product_id""", (d30,)).fetchall()
        else:
            rows = conn.execute("""SELECT product_id, MAX(product_name), order_id, qty, created_at FROM visitor_order_items
                                   WHERE account_key = ? AND created_at >= ? GROUP BY order_id, product_id""",
                                (account_key, d30)).fetchall()
        agg: dict[int, dict[str, Any]] = {}
        for pid, name, oid, qty, created in rows:
            if oid in cancelled_ids:
                continue
            a = agg.setdefault(pid, {"product_id": pid, "name": name, "units_30": 0, "units_7": 0, "orders": 0})
            a["units_30"] += qty or 1
            a["orders"] += 1
            if created >= d7:
                a["units_7"] += qty or 1
        days = [r[0] for r in conn.execute("SELECT DISTINCT day FROM snapshots ORDER BY day")]
        out = []
        for pid, a in agg.items():
            rate = max(a["units_7"] / 7.0, a["units_30"] / 30.0)
            snap = conn.execute("SELECT day, stock, sale_price FROM snapshots WHERE product_id=? ORDER BY day DESC LIMIT 8", (pid,)).fetchall()
            prod = conn.execute("SELECT name_key, supplier_id, sale_price, suggested_price, image_url FROM products WHERE id=?", (pid,)).fetchone()
            stock = snap[0][1] if snap else None
            price = snap[0][2] if snap else (prod[2] if prod else None)
            prev_price = next((s[2] for s in snap[1:] if s[2] != price), None) if snap else None
            alts = []
            if prod and price:
                alts = [{"id": r[0], "name": r[1], "sale_price": r[2], "stock": r[3], "supplier_id": r[4]} for r in conn.execute(
                    """SELECT p.id, p.name, s.sale_price, s.stock, p.supplier_id FROM products p
                       JOIN snapshots s ON s.product_id = p.id AND s.day = p.last_day
                       WHERE p.name_key = ? AND p.id <> ? AND s.stock > 0 AND s.sale_price < ? ORDER BY s.sale_price LIMIT 3""",
                    (prod[0], pid, price))]
            days_left = round(stock / rate, 1) if (stock is not None and rate > 0) else None
            alerts = []
            if days_left is not None and days_left <= 5:
                alerts.append("stock")
            if prev_price and price and price > prev_price:
                alerts.append("subio")
            if alts:
                alerts.append("mas_barato")
            out.append({**a, "per_day": round(rate, 2), "stock": stock, "days_left": days_left, "sale_price": price,
                        "prev_price": prev_price, "suggested_price": prod[3] if prod else None,
                        "image_url": prod[4] if prod else "", "in_catalog": bool(snap), "alternatives": alts, "alerts": alerts})
        out.sort(key=lambda p: (0 if p["alerts"] else 1, p["days_left"] if p["days_left"] is not None else 9999, -p["units_30"]))
        return {"history_days": len(days), "products": out}
    finally:
        conn.close()
