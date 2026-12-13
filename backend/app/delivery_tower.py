"""Torre de entregas: convierte list_orders del MCP de Dropi en acciones que suben los pedidos entregados.

Solo usa estado, ciudad, transportadora, fecha y valor de cada pedido. No guarda ni muestra datos de compradores.
"""
from __future__ import annotations

import json
import os
import tempfile
import threading
import unicodedata
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

# Reglas compartidas con la Skill «Torre de entregas» (skills/torre-de-entregas/SKILL.md): si cambian aquí, cambian allá.
COLOMBIA = ZoneInfo("America/Bogota")
DELIVERED = {"ENTREGADO", "ENTREGA EXITOSA"}
# Devuelto: cualquier estado que empiece por DEVOLUCION o DEVUELTO, y RECHAZADO (el cliente no lo recibió: se pagan
# los dos fletes). CANCELADO y ANULADO nunca salieron: no cuentan para la efectividad.
RETURNED_PREFIXES = ("DEVOLUCION", "DEVUELTO")
RETURNED_EXACT = {"RECHAZADO"}
CLOSED_OTHER = {"CANCELADO", "ANULADO"}


def is_delivered(status: str) -> bool:
    return status in DELIVERED


def is_returned(status: str) -> bool:
    return status in RETURNED_EXACT or status.startswith(RETURNED_PREFIXES)


def today_co() -> date:
    """Fecha de hoy en Colombia (el servidor corre en UTC; Dropi fecha los pedidos en hora de Colombia)."""
    return datetime.now(COLOMBIA).date()

# Estados abiertos que terminan en devolución si nadie actúa. (prioridad, días mínimos, acción, mensaje)
RISK_RULES: dict[str, tuple[int, int, str, str]] = {
    "RECLAME EN OFICINA": (
        1, 0, "Escríbele hoy: el pedido está en oficina y se devuelve si no lo reclama.",
        "Hola 👋 Tu pedido ya llegó a la oficina de {carrier} en {city}. Tienes pocos días para reclamarlo antes de que se devuelva. ¿Te paso la dirección de la oficina?",
    ),
    "INTENTO DE ENTREGA": (
        1, 0, "Confirma dirección y horario, y pide en Dropi que reprogramen la entrega.",
        "Hola 👋 {carrier} intentó entregarte tu pedido en {city} y no pudo. ¿Nos confirmas la dirección exacta y un horario en que estés para reprogramarlo?",
    ),
    "NOVEDAD": (
        1, 0, "Resuelve la novedad en Dropi hoy y confirma los datos con el cliente.",
        "Hola 👋 Tu pedido tiene una novedad con {carrier}. ¿Nos confirmas tus datos para solucionarlo hoy y que te llegue?",
    ),
    "EN BODEGA TRANSPORTADORA": (
        2, 4, "Lleva varios días en bodega: abre una solicitud a la transportadora desde Dropi.",
        "Hola 👋 Tu pedido va en camino con {carrier} hacia {city}. ¿Nos confirmas que la dirección y el celular siguen iguales para que te llegue sin problema?",
    ),
    "DESPACHADA": (
        2, 6, "Sin movimiento hace días: revisa la guía y pide seguimiento a la transportadora.",
        "Hola 👋 Tu pedido va en camino con {carrier} hacia {city}. ¿Nos confirmas que vas a estar pendiente para recibirlo?",
    ),
    "EN TRANSITO": (
        2, 6, "Sin entrega hace días: revisa la guía y pide seguimiento a la transportadora.",
        "Hola 👋 Tu pedido va en camino con {carrier} hacia {city}. ¿Nos confirmas que vas a estar pendiente para recibirlo?",
    ),
    "EN REPARTO": (
        1, 0, "Sale a reparto: avísale al cliente para que esté pendiente.",
        "Hola 👋 Hoy sale a reparto tu pedido con {carrier}. ¿Vas a estar para recibirlo?",
    ),
    "PENDIENTE": (
        2, 1, "Lleva más de un día sin despachar: confírmalo y despáchalo hoy.",
        "Hola 👋 Recibimos tu pedido contraentrega. ¿Nos confirmas la dirección para despacharlo hoy?",
    ),
    "EN PROCESAMIENTO": (
        3, 2, "Revisa por qué no ha salido de bodega.",
        "Hola 👋 Estamos alistando tu pedido. ¿Nos confirmas la dirección para despacharlo?",
    ),
}
_lock = threading.Lock()


def norm_status(value: Any) -> str:
    text = " ".join(str(value or "").upper().split())
    return "".join(ch for ch in unicodedata.normalize("NFD", text) if unicodedata.category(ch) != "Mn")


def _age_days(created_at: Any, today: date) -> int | None:
    try:
        return (today - datetime.fromisoformat(str(created_at)[:19]).date()).days
    except ValueError:
        return None


def _rate(delivered: int, returned: int) -> float | None:
    closed = delivered + returned
    return round(delivered / closed * 100, 1) if closed else None


def watch_path() -> Path:
    base = Path(os.getenv("DROPI_COD_COVERAGE_PATH", str(Path(__file__).resolve().parents[1] / "data" / "x.json"))).parent
    return Path(os.getenv("DELIVERY_WATCH_PATH", str(base / "delivery_watch.json")))


def load_watch() -> dict[str, Any]:
    try:
        return json.loads(watch_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"started_at": None, "orders": {}}


def save_watch(data: dict[str, Any]) -> None:
    path = watch_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False, encoding="utf-8") as tmp:
        json.dump(data, tmp, ensure_ascii=False)
        tmp_path = tmp.name
    os.replace(tmp_path, path)


def mark_contacted(order_id: str, contacted: bool) -> dict[str, Any]:
    with _lock:
        watch = load_watch()
        entry = watch.setdefault("orders", {}).get(str(order_id))
        if entry is None:
            raise KeyError(order_id)
        entry["contacted_at"] = today_co().isoformat() if contacted else None
        save_watch(watch)
        return entry


def build_tower(orders: list[dict[str, Any]], today: date | None = None, *, track: bool = False) -> dict[str, Any]:
    today = today or today_co()
    rows = []
    for o in orders:
        rows.append({
            "order_id": str(o.get("order_id") or o.get("id") or ""),
            "status": norm_status(o.get("status")),
            "status_label": str(o.get("status") or ""),
            "city": str(o.get("city") or "SIN CIUDAD").upper(),
            "carrier": str(o.get("shipping_company") or "SIN DATO").upper(),
            "total": float(o.get("total") or 0),
            "age": _age_days(o.get("created_at"), today),
            "created_at": str(o.get("created_at") or "")[:10],
        })

    # 1. Efectividad: últimos 30 días vs. 30 anteriores (por fecha del pedido, solo pedidos cerrados).
    def window(lo: int, hi: int) -> dict[str, Any]:
        sel = [r for r in rows if r["age"] is not None and lo <= r["age"] < hi]
        d = sum(is_delivered(r["status"]) for r in sel)
        x = sum(is_returned(r["status"]) for r in sel)
        return {"orders": len(sel), "delivered": d, "returned": x, "rate": _rate(d, x),
                "open": sum(not (is_delivered(r["status"]) or is_returned(r["status"]) or r["status"] in CLOSED_OTHER) for r in sel)}

    total_d = sum(is_delivered(r["status"]) for r in rows)
    total_x = sum(is_returned(r["status"]) for r in rows)

    # 2. Pedidos para rescatar hoy.
    rescue = []
    for r in rows:
        rule = RISK_RULES.get(r["status"])
        if not rule or r["age"] is None or r["age"] < rule[1]:
            continue
        prio, _, action, message = rule
        if r["age"] >= 10:
            prio = max(1, prio - 1)
        rescue.append({
            **{k: r[k] for k in ("order_id", "status_label", "city", "carrier", "total", "age", "created_at")},
            "priority": prio,
            "action": action,
            "whatsapp_message": message.format(carrier=r["carrier"].title(), city=r["city"].title()),
        })
    rescue.sort(key=lambda i: (i["priority"], -(i["age"] or 0)))

    # 3. Transportadora recomendada por ciudad (90 días de pedidos cerrados).
    matrix: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(lambda: [0, 0]))
    carrier_tot: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for r in rows:
        if is_delivered(r["status"]) or is_returned(r["status"]):
            idx = 0 if is_delivered(r["status"]) else 1
            matrix[r["city"]][r["carrier"]][idx] += 1
            carrier_tot[r["carrier"]][idx] += 1
    carriers = sorted(
        ({"carrier": c, "delivered": v[0], "returned": v[1], "rate": _rate(*v)} for c, v in carrier_tot.items()),
        key=lambda c: (-(c["delivered"] + c["returned"])),
    )
    recommendations = []
    for city, per in matrix.items():
        options = [{"carrier": c, "delivered": v[0], "returned": v[1], "closed": v[0] + v[1], "rate": _rate(*v)} for c, v in per.items()]
        options = [o for o in options if o["closed"] >= 3]
        if len(options) < 2:
            continue
        options.sort(key=lambda o: (o["rate"] or 0), reverse=True)
        best = options[0]
        most_used = max(options, key=lambda o: o["closed"])
        gap = (best["rate"] or 0) - (most_used["rate"] or 0)
        if best["carrier"] != most_used["carrier"] and gap >= 15:
            extra = round(most_used["closed"] * gap / 100)
            recommendations.append({
                "city": city, "use": best["carrier"], "instead_of": most_used["carrier"],
                "best_rate": best["rate"], "current_rate": most_used["rate"], "gap_pts": round(gap, 1),
                "sample": f"{best['closed']} vs {most_used['closed']} pedidos cerrados",
                "extra_delivered_estimate": extra, "options": options,
            })
    recommendations.sort(key=lambda r: -r["extra_delivered_estimate"])

    # 4. Medición: pedidos vigilados desde que entraron en riesgo y cómo terminaron.
    impact = None
    if track:
        with _lock:
            watch = load_watch()
            watch.setdefault("orders", {})
            watch["started_at"] = watch.get("started_at") or today.isoformat()
            by_id = {r["order_id"]: r for r in rows if r["order_id"]}
            for item in rescue:
                watch["orders"].setdefault(item["order_id"], {
                    "first_seen": today.isoformat(), "status_at_risk": item["status_label"],
                    "city": item["city"], "carrier": item["carrier"], "contacted_at": None,
                })
            for oid, entry in watch["orders"].items():
                cur = by_id.get(oid)
                if cur:
                    entry["last_status"] = cur["status_label"]
            save_watch(watch)
        impact = summarize_watch(watch)
        contacted = {oid for oid, e in watch["orders"].items() if e.get("contacted_at")}
        for item in rescue:
            item["contacted"] = item["order_id"] in contacted

    last30, prev30 = window(0, 30), window(30, 60)
    open_value = sum(i["total"] for i in rescue)
    by_status: dict[str, int] = defaultdict(int)
    for item in rescue:
        by_status[item["status_label"]] += 1
    return {
        "kpis": {
            "orders": len(rows), "delivered": total_d, "returned": total_x, "rate": _rate(total_d, total_x),
            "last30": last30, "prev30": prev30,
            "rescue_count": len(rescue), "rescue_value_cop": round(open_value),
            "rescue_by_status": dict(sorted(by_status.items(), key=lambda kv: -kv[1])),
            "as_of": today.isoformat(),
        },
        "rescue": rescue,
        "carriers": carriers,
        "recommendations": recommendations[:8],
        "projection": _projection(last30["delivered"], last30["returned"], len(rescue)),
        "impact": impact,
    }


def _projection(delivered: int, returned: int, at_risk: int) -> dict[str, Any] | None:
    """Escenarios sobre los pedidos cerrados de los últimos 30 días (estimación, no predicción).

    Sin rescate, todos los pedidos en riesgo se suman a los devueltos; con la mitad, la mitad exacta (puede ser x,5)
    pasa a entregados; con todos, todos. «Entregados extra» muestra la mitad redondeada hacia abajo.
    """
    if not at_risk or not (delivered + returned):
        return None
    half = at_risk / 2
    none_rate = _rate(delivered, returned + at_risk)
    half_rate = _rate(delivered + half, returned + half)
    return {
        "base": "últimos 30 días",
        "at_risk": at_risk,
        "rate_if_none": none_rate,
        "rate_if_half": half_rate,
        "rate_if_all": _rate(delivered + at_risk, returned),
        "extra_delivered_half": int(half),
        "gain_pts_half": round((half_rate or 0) - (none_rate or 0), 1),
    }


def summarize_watch(watch: dict[str, Any]) -> dict[str, Any]:
    groups = {"contacted": [0, 0, 0], "not_contacted": [0, 0, 0]}
    for entry in watch.get("orders", {}).values():
        st = norm_status(entry.get("last_status") or entry.get("status_at_risk"))
        g = groups["contacted" if entry.get("contacted_at") else "not_contacted"]
        g[0 if is_delivered(st) else 1 if is_returned(st) else 2] += 1
    def fmt(v: list[int]) -> dict[str, Any]:
        return {"delivered": v[0], "returned": v[1], "open": v[2], "rate": _rate(v[0], v[1])}
    total = [a + b for a, b in zip(groups["contacted"], groups["not_contacted"])]
    return {"since": watch.get("started_at"), "tracked": sum(total),
            "all": fmt(total), "contacted": fmt(groups["contacted"]), "not_contacted": fmt(groups["not_contacted"])}
