"""Historial propio de estados: lo que DropiPilot observa en list_orders del MCP de Dropi.

Guarda solo número de pedido, estado, transportadora y la hora en que se observó el cambio.
Sin datos de compradores.
"""
from __future__ import annotations

import json
import os
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

_lock = threading.Lock()


def history_path() -> Path:
    if os.getenv("STATUS_HISTORY_PATH"):
        return Path(os.environ["STATUS_HISTORY_PATH"])
    base = Path(os.getenv("DROPI_COD_COVERAGE_PATH", str(Path(__file__).resolve().parents[1] / "data" / "x.json"))).parent
    return base / "status_history.json"


def _load() -> dict[str, list[dict[str, Any]]]:
    try:
        data = json.loads(history_path().read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def record(orders: list[dict[str, Any]]) -> int:
    """Agrega un evento por cada pedido cuyo estado cambió desde la última lectura. Devuelve cuántos cambios hubo."""
    now = datetime.now(timezone.utc).isoformat()
    changes = 0
    with _lock:
        data = _load()
        for order in orders:
            oid = str(order.get("order_id") or order.get("id") or "").strip()
            status = str(order.get("status") or "").strip()
            if not oid or not status:
                continue
            events = data.setdefault(oid, [])
            if events and events[-1].get("status") == status:
                continue
            events.append({
                "status": status,
                "carrier": str(order.get("shipping_company") or ""),
                # El primer registro usa la fecha de creación del pedido.
                "seen_at": now if events else (str(order.get("created_at") or "") or now),
            })
            changes += 1
        if changes:
            path = history_path()
            path.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False, encoding="utf-8") as tmp:
                json.dump(data, tmp, ensure_ascii=False)
                tmp_name = tmp.name
            os.replace(tmp_name, path)
    return changes


def events_for(order_id: str) -> list[dict[str, Any]]:
    events = _load().get(str(order_id), [])
    return [{
        "status": e.get("status", ""),
        "label": e.get("status", "") or "Estado sin nombre",
        "tracking_code": "",
        "carrier": e.get("carrier", ""),
        "source": "dropipilot",
        "occurred_at": e.get("seen_at"),
        "baseline": index == 0,
    } for index, e in enumerate(events)]
