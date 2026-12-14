"""Fictitious demo dataset (no real orders or buyers) for judges to test DropiPilot MCP in 1 click."""

DEMO_PRE_DISPATCH = [
    {
        "order_id": "DEMO-1011",
        "status": "PENDIENTE",
        "city": "MEDELLIN",
        "carrier": "INTERRAPIDISIMO",
        "phone_masked": "•••• ••11",
        "total": 129900,
        "fingerprint": {"buyer_type": "Recurrente", "risk_label": "Confiable", "delivery_probability": 100.0, "return_probability": 0.0},
        "city_delivery_rate": 66.7,
        "semaphore": "GREEN",
        "recommendation": "Riesgo histórico bajo.",
    },
    {
        "order_id": "DEMO-1012",
        "status": "PENDIENTE",
        "city": "BOGOTA",
        "carrier": "ENVIA",
        "phone_masked": "•••• ••12",
        "total": 99900,
        "fingerprint": {"buyer_type": "Sin registro", "risk_label": "Sin historial", "delivery_probability": None, "return_probability": None},
        "city_delivery_rate": 47.6,
        "semaphore": "UNKNOWN",
        "recommendation": "Sin historial en Dropi.",
    },
    {
        "order_id": "DEMO-1001",
        "status": "PENDIENTE",
        "city": "VILLAVICENCIO",
        "carrier": "INTERRAPIDISIMO",
        "phone_masked": "•••• ••01",
        "total": 251910,
        "fingerprint": {
            "buyer_type": "Esporádico",
            "risk_label": "Probable",
            "delivery_probability": 33.33,
            "return_probability": 66.67,
        },
        "city_delivery_rate": 72.0,
        "semaphore": "RED",
        "recommendation": "Pedir anticipo o confirmar por WhatsApp: 66.7% de devolución histórica.",
    },
    {
        "order_id": "DEMO-1002",
        "status": "NOVEDAD",
        "city": "CALI",
        "carrier": "VELOCES",
        "phone_masked": "•••• ••02",
        "total": 99900,
        "fingerprint": {
            "buyer_type": "Esporádico",
            "risk_label": "Probable",
            "delivery_probability": 0.0,
            "return_probability": 100.0,
        },
        "city_delivery_rate": 57.1,
        "semaphore": "RED",
        "recommendation": "Bloquear COD puro: 100% de devolución histórica + zona de alto riesgo.",
    },
    {
        "order_id": "DEMO-1003",
        "status": "ENTREGADO",
        "city": "BOGOTA",
        "carrier": "VELOCES",
        "phone_masked": "•••• ••03",
        "total": 99900,
        "fingerprint": {
            "buyer_type": "Esporádico",
            "risk_label": "Segura",
            "delivery_probability": 100.0,
            "return_probability": 0.0,
        },
        "city_delivery_rate": 89.5,
        "semaphore": "GREEN",
        "recommendation": "Despacho directo COD con Veloces (mayor tasa de entrega en Bogotá).",
    },
    {
        "order_id": "DEMO-1004",
        "status": "ENTREGADO",
        "city": "BUCARAMANGA",
        "carrier": "INTERRAPIDISIMO",
        "phone_masked": "•••• ••04",
        "total": 139900,
        "fingerprint": {
            "buyer_type": "Ocasional",
            "risk_label": "Probable",
            "delivery_probability": 66.67,
            "return_probability": 33.33,
        },
        "city_delivery_rate": 84.0,
        "semaphore": "YELLOW",
        "recommendation": "Confirmar dirección exacta por WhatsApp antes de generar guía.",
    },
]

DEMO_PNL = {
    "period": "2026-11-01 → 2026-11-30",
    "orders_total": 170,
    "delivered": 83,
    "returned": 19,
    "in_process": 68,
    "effectiveness_pct": 81.4,
    "return_pct": 18.6,
    "gross_revenue_cop": 11611700,
    "cogs_cop": 4150000,
    "shipping_cop": 1683000,
    "return_shipping_cop": 361000,
    "ad_spend_cop": 2850000,
    "net_profit_cop": 2567700,
    "roas_ads": 4.07,
    "real_net_margin_pct": 22.1,
    "top_cities": [
        {"city": "BOGOTA", "delivered": 31, "returned": 3, "carrier": "VELOCES", "net_cop": 1120000},
        {"city": "MEDELLIN", "delivered": 18, "returned": 2, "carrier": "INTERRAPIDISIMO", "net_cop": 640000},
        {"city": "CALI", "delivered": 9, "returned": 7, "carrier": "ENVIA", "net_cop": -185000},
    ],
}

DEMO_STOCK_COMBOS = [
    {
        "id": 2024557,
        "name": "Her Loss Feromonas (Glowtiva)",
        "stock": 45,
        "daily_velocity": 4.2,
        "days_left": 10.7,
        "sale_price": 22000,
        "suggested_price": 99900,
        "cost": 22000,
        "category": "Belleza",
        "image_url": "https://fapi.marketia.cerebria.co/api/v1/media/storefront/21/9ceca593221e4b85a277c43a3874353c.jpg?exp=2109366000&sig=c3ea0c30314353c2b6558114030a8be1b1a816e9fa202be0e35aa630ebb9fc68",
        "status": "OK",
    },
    {
        "id": 102,
        "name": "Combo Trío (Born in Roma + Asad + Club de Nuit)",
        "stock": 12,
        "daily_velocity": 2.8,
        "days_left": 4.3,
        "sale_price": 108000,
        "suggested_price": 279900,
        "cost": 108000,
        "category": "Belleza",
        "image_url": "https://fapi.marketia.cerebria.co/api/v1/media/storefront/21/d747cabc87844566b9db47347117fc91.jpg?exp=2109384000&sig=ea8df15b9b70f548fa7960923cd5eb6631ac9a51787e13cfbd25da2e5d307e88",
        "status": "LOW_STOCK",
    },
    {
        "id": 103,
        "name": "Asad Elixir 100ml",
        "stock": 6,
        "daily_velocity": 1.9,
        "days_left": 3.2,
        "sale_price": 46000,
        "suggested_price": 139900,
        "cost": 46000,
        "category": "Belleza",
        "image_url": "https://fapi.marketia.cerebria.co/api/v1/media/storefront/21/9ceca593221e4b85a277c43a3874353c.jpg?exp=2109366000&sig=c3ea0c30314353c2b6558114030a8be1b1a816e9fa202be0e35aa630ebb9fc68",
        "status": "CRITICAL",
    },
]


def demo_tower_orders() -> list[dict]:
    """Pedidos ficticios (semilla fija) para la Torre de entregas en modo demo."""
    import random
    from datetime import date, timedelta

    rng = random.Random(2026)
    plan = [
        # (ciudad, transportadora, entregados, devueltos)
        ("BOGOTA", "VELOCES", 12, 3), ("BOGOTA", "ENVIA", 10, 11), ("MEDELLIN", "INTERRAPIDISIMO", 12, 5),
        ("MEDELLIN", "VELOCES", 4, 5), ("CALI", "VELOCES", 5, 2), ("CALI", "ENVIA", 3, 7),
        ("BARRANQUILLA", "INTERRAPIDISIMO", 9, 6), ("BUCARAMANGA", "COORDINADORA", 5, 4), ("PEREIRA", "ENVIA", 6, 3),
    ]
    orders, n = [], 1000
    today = date.today()
    for city, carrier, ok, ko in plan:
        for status, count in (("ENTREGADO", ok), ("DEVOLUCION", ko)):
            for _ in range(count):
                n += 1
                orders.append({"order_id": f"DEMO-{n}", "status": status, "city": city, "shipping_company": carrier,
                               "total": rng.choice([89900, 99900, 129900, 159900]),
                               "created_at": (today - timedelta(days=rng.randint(12, 85))).isoformat() + "T10:00:00"})
    open_orders = [
        ("RECLAME EN OFICINA", "CALI", "ENVIA", 6), ("RECLAME EN OFICINA", "MONTERIA", "INTERRAPIDISIMO", 9),
        ("RECLAME EN OFICINA", "VILLAVICENCIO", "INTERRAPIDISIMO", 5), ("INTENTO DE ENTREGA", "SOACHA", "ENVIA", 7),
        ("NOVEDAD", "MEDELLIN", "VELOCES", 8), ("EN BODEGA TRANSPORTADORA", "PASTO", "INTERRAPIDISIMO", 14),
        ("DESPACHADA", "NEIVA", "COORDINADORA", 9), ("PENDIENTE", "BOGOTA", "VELOCES", 2),
        ("EN TRANSITO", "BOGOTA", "VELOCES", 2), ("EN TRANSITO", "CARTAGENA", "INTERRAPIDISIMO", 3),
    ]
    for status, city, carrier, age in open_orders:
        n += 1
        orders.append({"order_id": f"DEMO-{n}", "status": status, "city": city, "shipping_company": carrier,
                       "total": rng.choice([99900, 129900, 159900]),
                       "created_at": (today - timedelta(days=age)).isoformat() + "T10:00:00"})
    return orders


DEMO_TOWER_IMPACT = {
    "since": "ejemplo", "tracked": 24,
    "all": {"delivered": 14, "returned": 7, "open": 3, "rate": 66.7},
    "contacted": {"delivered": 11, "returned": 3, "open": 1, "rate": 78.6},
    "not_contacted": {"delivered": 3, "returned": 4, "open": 2, "rate": 42.9},
}
