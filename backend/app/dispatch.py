"""«Sale hoy / Confirmar / Frenar»: una decisión por pedido pendiente antes de generar la guía.

Junta lo que ya sabe DropiPilot: cómo terminaron los pedidos anteriores de ese comprador (directorio), la huella
de Dropi, la calidad de la dirección (se revisa en el servidor y nunca se muestra) y la transportadora que más
entrega en esa ciudad según los pedidos de la tienda.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any

_STREET = re.compile(r"\b(calle|cl|cll|carrera|cra|cr|kr|kra|carera|avenida|av|avda|diagonal|dg|diag|transversal|tv|tr|trans|"
                     r"autopista|circular|manzana|mz|mza|casa|cs|lote|lt|vereda|vda|finca|kilometro|km|torre|apto|apartamento|"
                     r"conjunto|bloque|bq|sector|etapa|barrio|br|urbanizacion|urb)\b")
_VAGUE = re.compile(r"\b(frente|cerca|al lado|diagonal a|por donde|detras|atras|esquina de|a dos cuadras|donde|preguntar|llamar)\b")


def _plain(text: str) -> str:
    t = unicodedata.normalize("NFD", str(text or "").casefold())
    return "".join(ch for ch in t if unicodedata.category(ch) != "Mn")


def check_address(address: str) -> dict[str, Any]:
    """Banderas sobre la dirección, sin devolverla. level: ok | revisar | mala."""
    a = _plain(address).strip()
    flags: list[str] = []
    if not a:
        return {"level": "mala", "flags": ["Sin dirección"]}
    if len(a) < 12:
        flags.append("Dirección muy corta")
    if not re.search(r"\d", a):
        flags.append("Sin número de casa o placa")
    if not _STREET.search(a):
        flags.append("Sin tipo de vía (calle, carrera, manzana…)")
    if _VAGUE.search(a):
        flags.append("Usa referencias en vez de dirección")
    if not re.search(r"\b(barrio|br|b/|urb|urbanizacion|conjunto|sector|vereda|vda|etapa)\b", a):
        flags.append("Sin barrio")
    severe = {"Sin dirección", "Sin número de casa o placa", "Dirección muy corta"}
    level = "mala" if any(f in severe for f in flags) and len(flags) >= 2 else ("revisar" if flags else "ok")
    return {"level": level, "flags": flags}


def decide(*, segment: str | None, buyer_orders: int, fingerprint_sem: str, address: dict[str, Any],
           carrier: str, recommended: dict[str, Any] | None) -> dict[str, Any]:
    """Devuelve decision (sale | confirmar | frenar) y las razones en lenguaje simple."""
    reasons: list[str] = []
    score = 0  # >=3 frenar, >=1 confirmar
    if segment == "devuelve":
        score += 3
        reasons.append("Este comprador ya te devolvió pedidos y nunca recibió")
    elif segment == "mixto":
        score += 1
        reasons.append("Este comprador ha recibido y también devuelto")
    elif segment in ("fiel", "recibio"):
        score -= 1
        reasons.append("Ya recibió pedidos tuyos")
    elif buyer_orders <= 1:
        reasons.append("Primer pedido de este comprador")
    if fingerprint_sem == "RED":
        score += 2
        reasons.append("La huella de Dropi muestra muchas devoluciones")
    elif fingerprint_sem == "YELLOW":
        score += 1
        reasons.append("La huella de Dropi muestra algunas devoluciones")
    elif fingerprint_sem == "UNKNOWN" and segment not in ("fiel", "recibio"):
        score += 1
        reasons.append("Dropi no tiene historial de este celular")
    if address["level"] == "mala":
        score += 3
        reasons.append("Dirección incompleta: " + ", ".join(address["flags"][:2]).lower())
    elif address["level"] == "revisar":
        score += 1
        reasons.append("Revisa la dirección: " + ", ".join(address["flags"][:2]).lower())
    carrier_tip = None
    if recommended and carrier and str(recommended.get("use", "")).upper() != str(carrier).upper() \
            and str(recommended.get("instead_of", "")).upper() == str(carrier).upper():
        carrier_tip = (f"En {str(recommended.get('city', '')).title()} {str(recommended['use']).title()} entrega "
                       f"{str(recommended.get('best_rate')).replace('.', ',')} % frente a {str(recommended.get('current_rate')).replace('.', ',')} % de {str(carrier).title()}")
        reasons.append("Cambia de transportadora: " + carrier_tip)  # recomendación, no suma riesgo del comprador
    decision = "frenar" if score >= 3 else ("confirmar" if score >= 1 else "sale")
    action = {
        "frenar": "No generes la guía todavía: confirma por WhatsApp (dirección completa y que va a recibir) o pide anticipo.",
        "confirmar": "Confirma por WhatsApp antes de despachar.",
        "sale": "Despáchalo hoy.",
    }[decision]
    return {"decision": decision, "action": action, "reasons": reasons, "carrier_tip": carrier_tip}
