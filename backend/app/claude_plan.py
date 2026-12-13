"""Plan del día con Claude: convierte la Torre de entregas en una lista de acciones para hoy.

A Claude solo le llegan estados, ciudades, transportadoras, días y valores de pedidos.
Nunca nombres, teléfonos ni direcciones de compradores.
"""
from __future__ import annotations

import json
import os
from typing import Any

import anthropic

MODEL = os.getenv("CLAUDE_MODEL", "claude-opus-5-5")

SYSTEM = """Eres el jefe de operaciones de una tienda de dropshipping contraentrega en Colombia que vende con Dropi.
Tu única meta es que se ENTREGUEN más pedidos hoy y en los próximos días (menos devoluciones).
Recibes datos reales leídos del MCP oficial de Dropi: pedidos abiertos en riesgo, efectividad por transportadora y ciudad, y escenarios.

Escribe en español de Colombia, directo y concreto, para alguien que lo va a ejecutar ya:
1. "Hoy, en este orden": máximo 6 acciones numeradas. Cada una dice qué pedidos (usa el número de pedido), qué hacer y por qué (días, estado, valor). Agrupa pedidos parecidos.
2. "Transportadoras": 1 a 3 cambios concretos por ciudad, solo si los datos los respaldan; menciona el tamaño de la muestra cuando sea pequeño.
3. "Lo que está en juego": una línea con cuántos entregados más y cuánta plata se protege si se cumple el plan, usando los escenarios dados (son estimaciones; dilo).
Reglas: no inventes datos ni pedidos que no estén en la entrada. No pidas ni menciones datos personales de compradores. Nunca propongas crear pedidos automáticamente: cualquier pedido nuevo lo crea una persona en Dropi. Máximo 220 palabras. Usa viñetas y negritas con Markdown, sin tablas."""


def plan_input(tower: dict[str, Any]) -> dict[str, Any]:
    return {
        "kpis": tower.get("kpis"),
        "pedidos_en_riesgo": [
            {k: item.get(k) for k in ("order_id", "status_label", "city", "carrier", "age", "total", "priority", "contacted")}
            for item in (tower.get("rescue") or [])[:25]
        ],
        "efectividad_por_transportadora": tower.get("carriers"),
        "recomendaciones_ciudad_transportadora": [
            {k: r.get(k) for k in ("city", "use", "instead_of", "best_rate", "current_rate", "sample", "extra_delivered_estimate")}
            for r in tower.get("recommendations") or []
        ],
        "escenarios": tower.get("projection"),
        "medicion_rescate": tower.get("impact"),
    }


def api_enabled() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY") or os.getenv("ANTHROPIC_AUTH_TOKEN"))


HANDOFF_PROMPT = """Eres mi jefe de operaciones. Tengo una tienda de dropshipping contraentrega en Colombia que vende con Dropi, y mi meta es que se ENTREGUEN más pedidos (menos devoluciones).
Abajo van los datos de mi Torre de entregas, leídos hoy del MCP oficial de Dropi. No incluyen nombres, teléfonos ni direcciones de compradores, y así debe seguir: no los pidas ni los inventes.

Dame, en español de Colombia y listo para ejecutar:
1. **Plan de hoy, por urgencia:** máximo 6 acciones numeradas. Cada una dice qué pedidos (por número), qué hacer en Dropi o con la transportadora y por qué (estado, días, valor). Primero lo que se devuelve si no actúo hoy (reclame en oficina, intento de entrega, novedad).
2. **Mensaje de WhatsApp para cada pedido en riesgo:** uno por pedido, corto y amable, según su estado y su transportadora (por ejemplo, para "reclame en oficina", que vaya a la oficina de esa transportadora en su ciudad antes de que se devuelva). Empieza con "Hola 👋" y deja [nombre] para que yo lo complete. Sin precios inventados ni promesas que yo no pueda cumplir.
3. **Transportadora por ciudad:** qué cambio haría en cada ciudad según mi historial real (los datos de "recomendaciones" y "efectividad_por_transportadora"). Si la muestra es pequeña, dilo.
4. **Lo que está en juego:** una línea con cuántos entregados más y cuánta plata protejo si cumplo el plan, usando los escenarios (son estimaciones).

Reglas: no inventes pedidos ni cifras que no estén en los datos. No me propongas crear pedidos: eso lo hago yo en Dropi.

Datos de la Torre (JSON):
"""


def handoff_text(tower: dict[str, Any]) -> str:
    data = json.dumps(plan_input(tower), ensure_ascii=False, default=str, indent=1)
    return HANDOFF_PROMPT + data + "\n"


async def daily_plan(tower: dict[str, Any]) -> dict[str, Any]:
    if not api_enabled():
        raise RuntimeError("Claude no está configurado en este servidor (falta ANTHROPIC_API_KEY).")
    client = anthropic.AsyncAnthropic(timeout=90.0)
    data = json.dumps(plan_input(tower), ensure_ascii=False, default=str)
    response = await client.beta.messages.create(
        model=MODEL,
        max_tokens=4000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        output_config={"effort": "medium"},
        system=SYSTEM,
        messages=[{"role": "user", "content": f"Datos de la Torre de entregas (JSON):\n{data}\n\nDame el plan de hoy."}],
    )
    if response.stop_reason == "refusal":
        raise RuntimeError("Claude no generó el plan para estos datos.")
    text = "".join(block.text for block in response.content if block.type == "text").strip()
    return {"plan": text, "model": response.model, "input_tokens": response.usage.input_tokens,
            "output_tokens": response.usage.output_tokens}
