"""Directorio de compradores a partir de los pedidos del MCP de Dropi.

Agrupa los pedidos por comprador con una llave que se calcula en el servidor a partir del celular (HMAC); la llave
nunca sale del servidor. Fuera solo viajan iniciales, los dos últimos dígitos, ciudad y cómo terminaron sus pedidos.
Sirve para entregar más: a quien siempre recibe se le despacha tranquilo; a quien ya devolvió se le confirma antes.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
from typing import Any

from . import delivery_tower

_SALT = (os.getenv("DROPIPILOT_SECRET_KEY") or secrets.token_hex(16)).encode()


def buyer_key(phone: Any) -> str | None:
    digits = re.sub(r"\D", "", str(phone or ""))
    if len(digits) < 7:
        return None
    digits = digits[-10:]  # sin el 57 del país
    return hmac.new(_SALT, digits.encode(), hashlib.sha256).hexdigest()[:20]


def _segment(delivered: int, returned: int, open_: int, orders: int) -> tuple[str, str]:
    if returned and returned >= delivered:
        return "devuelve", "Ya devolvió: confirma por WhatsApp antes de despachar"
    if returned:
        return "mixto", "Entrega y devuelve: confirma dirección y horario"
    if delivered >= 2:
        return "fiel", "Recibe siempre: despacha tranquilo y ofrécele recompra"
    if delivered == 1:
        return "recibio", "Ya recibió una vez: buen candidato para recompra"
    if orders >= 2:
        return "repite", "Pide seguido: confirma que sus pedidos salgan bien"
    return "nuevo", "Primer pedido: confirma antes de despachar"


def build_directory(orders: list[dict[str, Any]]) -> dict[str, Any]:
    groups: dict[str, dict[str, Any]] = {}
    for o in orders:
        key = o.get("buyer_key")
        if not key:
            continue
        g = groups.setdefault(key, {"orders": [], "cities": set()})
        g["orders"].append(o)
        if o.get("city"):
            g["cities"].add(str(o["city"]).title())
    buyers = []
    for key, g in groups.items():
        rows = sorted(g["orders"], key=lambda o: str(o.get("created_at") or ""), reverse=True)
        delivered = returned = open_ = cancelled = 0
        value = 0.0
        for o in rows:
            st = delivery_tower.norm_status(o.get("status"))
            if delivery_tower.is_delivered(st):
                delivered += 1
                try:
                    value += float(o.get("total") or 0)
                except (TypeError, ValueError):
                    pass
            elif delivery_tower.is_returned(st):
                returned += 1
            elif re.match(r"^(CANCELADO|ANULADO)", st):
                cancelled += 1
            else:
                open_ += 1
        seg, advice = _segment(delivered, returned, open_, len(rows))
        latest = rows[0]
        buyers.append({
            "id": key[:8],
            "name": latest.get("customer_name") or "Cliente",
            "phone": latest.get("customer_phone") or "",
            "cities": sorted(g["cities"]),
            "orders": len(rows), "delivered": delivered, "returned": returned, "open": open_, "cancelled": cancelled,
            "delivered_value": value,
            "last_order": str(latest.get("created_at") or "")[:10],
            "segment": seg, "advice": advice,
            "history": [{"order_id": o.get("order_id"), "status": o.get("status"), "date": str(o.get("created_at") or "")[:10],
                         "carrier": o.get("shipping_company"), "city": o.get("city")} for o in rows[:8]],
        })
    order_rank = {"devuelve": 0, "mixto": 1, "fiel": 2, "repite": 3, "recibio": 4, "nuevo": 5}
    buyers.sort(key=lambda b: b["last_order"], reverse=True)
    buyers.sort(key=lambda b: (order_rank.get(b["segment"], 9), -b["orders"]))
    total = len(buyers)
    repeat = [b for b in buyers if b["orders"] >= 2]
    summary = {
        "buyers": total,
        "repeat": len(repeat),
        "repeat_pct": round(100 * len(repeat) / total, 1) if total else 0.0,
        "loyal": sum(1 for b in buyers if b["segment"] == "fiel"),
        "returners": sum(1 for b in buyers if b["segment"] in ("devuelve", "mixto")),
        "new": sum(1 for b in buyers if b["segment"] == "nuevo"),
        "repeat_delivered_value": sum(b["delivered_value"] for b in repeat),
        "delivered_value": sum(b["delivered_value"] for b in buyers),
    }
    return {"summary": summary, "buyers": buyers}
