"""Capture live COD freight quotes for every city in the Dropi catalog.

The output is a point-in-time, product-specific scan. It never creates orders.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT = Path(os.getenv(
    "DROPI_COD_COVERAGE_PATH",
    str(ROOT / "backend" / "data" / "dropi_cod_coverage_scan.json"),
))


def fetch_json(url: str, body: dict[str, Any] | None = None, timeout: int = 60) -> dict[str, Any]:
    headers = {"Accept": "application/json"}
    # La cuenta real de DropiPilot exige la clave de acceso.
    if os.getenv("DROPIPILOT_ACCESS_KEY"):
        headers["X-DropiPilot-Key"] = os.environ["DROPIPILOT_ACCESS_KEY"]
    data = None
    method = "GET"
    if body is not None:
        method = "POST"
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def load_previous(path: Path, scenario: dict[str, Any]) -> dict[int, dict[str, Any]]:
    if not path.exists():
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
        previous = payload.get("scenario", {})
        scenario_keys = ("product_id", "product_type", "unit_price_cop", "quantity", "cash_on_delivery")
        if any(previous.get(key) != scenario.get(key) for key in scenario_keys):
            return {}
        return {
            int(row["city"]["dropi_city_id"]): row
            for row in payload.get("results", [])
            if row.get("city", {}).get("dropi_city_id") is not None
            and row.get("status") != "unknown"
        }
    except (OSError, ValueError, TypeError, KeyError):
        return {}


def save(path: Path, scenario: dict[str, Any], catalog_as_of: str | None,
         results: dict[int, dict[str, Any]], expected: int) -> None:
    statuses = {name: sum(row.get("status") == name for row in results.values())
                for name in ("cod_confirmed", "no_cod", "unknown")}
    payload = {
        "source": "Dropi quote_shipping live scan",
        "captured_at": datetime.now(timezone.utc).isoformat(),
        "catalog_as_of": catalog_as_of,
        "expected_destinations": expected,
        "completed_destinations": len(results),
        "status_counts": statuses,
        "scenario": scenario,
        "results": sorted(results.values(), key=lambda row: (
            str(row["city"].get("department", "")),
            str(row["city"].get("name", "")),
            int(row["city"]["dropi_city_id"]),
        )),
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, path)


def quote_city(base_url: str, city: dict[str, Any], scenario: dict[str, Any]) -> dict[str, Any]:
    city_id = int(city["dropi_city_id"])
    body = {
        "dropi_city_id": city_id,
        "products": [{
            "product_id": scenario["product_id"],
            "product_type": scenario["product_type"],
            "price": scenario["unit_price_cop"],
            "quantity": scenario["quantity"],
        }],
        "cash_on_delivery": True,
    }
    error = ""
    for attempt in range(3):
        try:
            quote = fetch_json(f"{base_url}/api/freight/estimate", body)
            if quote.get("mode") != "live":
                error = str(quote.get("warning") or quote.get("mode") or "Dropi no completó la cotización")
                explicit_rows = parse_error_carriers(error)
                if explicit_rows and all(
                    not row["available"] and "transportadora" in str(row.get("reason", "")).casefold()
                    for row in explicit_rows
                ):
                    return {
                        "city": {
                            "dropi_city_id": city_id,
                            "name": city.get("name", ""),
                            "department": city.get("department", ""),
                            "municipality_code": city.get("municipality_code", ""),
                            "cod_dane": city.get("cod_dane", ""),
                        },
                        "status": "no_cod",
                        "carriers": explicit_rows,
                        "as_of": datetime.now(timezone.utc).isoformat(),
                        "warning": "Dropi cotizó la ciudad, pero ninguna transportadora ofrece COD para este envío.",
                        "error": "",
                    }
                if quote.get("mode") == "error":
                    break
            else:
                carrier_rows = []
                for item in quote.get("carriers", []):
                    carrier_rows.append({
                        "carrier": str(item.get("carrier") or "").strip(),
                        "available": bool(item.get("available")),
                        "shipping_cost": item.get("shipping_cost"),
                        "insurance": item.get("insurance"),
                        "total_estimated": item.get("total_estimated"),
                        "reason": item.get("reason"),
                    })
                available = [item for item in carrier_rows if item["carrier"] and item["available"]]
                return {
                    "city": {
                        "dropi_city_id": city_id,
                        "name": city.get("name", ""),
                        "department": city.get("department", ""),
                        "municipality_code": city.get("municipality_code", ""),
                        "cod_dane": city.get("cod_dane", ""),
                    },
                    "status": "cod_confirmed" if available else "no_cod",
                    "carriers": carrier_rows,
                    "as_of": quote.get("as_of"),
                    "warning": quote.get("warning"),
                    "error": "",
                }
        except urllib.error.HTTPError as exc:
            try:
                message = exc.read().decode("utf-8", errors="replace")
                error = json.loads(message).get("detail", message)
            except Exception:
                error = f"HTTP {exc.code}"
            if exc.code in (401, 403):
                break
        except Exception as exc:  # Network or temporary server error; retry twice.
            error = str(exc)[:400]
        if attempt < 2:
            time.sleep(1 + attempt * 2)
    return {
        "city": {
            "dropi_city_id": city_id,
            "name": city.get("name", ""),
            "department": city.get("department", ""),
            "municipality_code": city.get("municipality_code", ""),
            "cod_dane": city.get("cod_dane", ""),
        },
        "status": "unknown",
        "carriers": [],
        "as_of": None,
        "warning": "No se pudo confirmar la cotización live para esta localidad.",
        "error": error,
    }


def parse_error_carriers(text: str) -> list[dict[str, Any]]:
    header = re.search(r"carriers\[\d+\]\{([^}]+)\}:\s*", text)
    if not header:
        return []
    columns = [item.strip() for item in header.group(1).split(",")]
    if "carrier" not in columns or "error" not in columns:
        return []
    rows: list[dict[str, Any]] = []
    for line in text[header.end():].splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith(("count:", "currency:")):
            break
        try:
            values = next(csv.reader([stripped]))
        except (csv.Error, StopIteration):
            continue
        if len(values) < len(columns):
            continue
        row = dict(zip(columns, values))
        reason = row.get("error", "").strip().strip('"')
        cost = row.get("shipping_cost")
        try:
            amount = float(str(cost).replace(",", "")) if cost not in (None, "", "null", "None") else None
        except ValueError:
            amount = None
        rows.append({
            "carrier": row.get("carrier", "").strip().strip('"'),
            "available": amount is not None and amount > 0 and not reason,
            "shipping_cost": amount,
            "insurance": None,
            "total_estimated": amount,
            "reason": reason or "Sin tarifa disponible para este envío.",
        })
    return rows


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="https://dropipilot.cerebria.co")
    parser.add_argument("--product-id", type=int, default=2290943)
    parser.add_argument("--product-type", default="SIMPLE")
    parser.add_argument("--unit-price-cop", type=float, default=89910)
    parser.add_argument("--quantity", type=int, default=1)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    base_url = args.base_url.rstrip("/")
    scenario = {
        "product_id": args.product_id,
        "product_type": args.product_type.upper(),
        "product_name": "HER LOSS FEROMONAS 100ML - PURPLE MUJER",
        "unit_price_cop": args.unit_price_cop,
        "quantity": args.quantity,
        "cash_on_delivery": True,
        "basis_note": "Dropi no expone el catálogo live para esta cuenta SELLER; se usa la referencia guardada Her Loss y el valor de venta de un pedido real. Cada tarifa se pidió en vivo a quote_shipping.",
    }
    catalog = fetch_json(f"{base_url}/api/map/catalog?demo=false")
    cities = catalog.get("cities", [])
    if catalog.get("mode") != "live" or not cities:
        print(f"No se pudo cargar el catálogo live: {catalog.get('warning') or catalog.get('mode')}", file=sys.stderr)
        return 2

    results = load_previous(args.output, scenario)
    city_by_id = {int(city["dropi_city_id"]): city for city in cities}
    results = {city_id: row for city_id, row in results.items() if city_id in city_by_id}
    pending = [city for city in cities if int(city["dropi_city_id"]) not in results]
    print(f"Catálogo: {len(cities)} localidades; ya procesadas: {len(results)}; por consultar: {len(pending)}; simultáneas: {args.workers}", flush=True)

    completed = len(results)
    with ThreadPoolExecutor(max_workers=max(1, min(args.workers, 8))) as pool:
        futures = {pool.submit(quote_city, base_url, city, scenario): city for city in pending}
        for future in as_completed(futures):
            city = futures[future]
            try:
                row = future.result()
            except Exception as exc:
                city_id = int(city["dropi_city_id"])
                row = {
                    "city": {
                        "dropi_city_id": city_id,
                        "name": city.get("name", ""),
                        "department": city.get("department", ""),
                        "municipality_code": city.get("municipality_code", ""),
                        "cod_dane": city.get("cod_dane", ""),
                    },
                    "status": "unknown", "carriers": [], "as_of": None,
                    "warning": "No se pudo confirmar la cotización live para esta localidad.",
                    "error": str(exc)[:400],
                }
            results[int(row["city"]["dropi_city_id"])] = row
            completed += 1
            if completed % 25 == 0 or completed == len(cities):
                save(args.output, scenario, catalog.get("catalog_as_of"), results, len(cities))
                counts = {name: sum(item.get("status") == name for item in results.values())
                          for name in ("cod_confirmed", "no_cod", "unknown")}
                print(f"Avance {completed}/{len(cities)} · COD {counts['cod_confirmed']} · sin COD {counts['no_cod']} · desconocidas {counts['unknown']}", flush=True)

    save(args.output, scenario, catalog.get("catalog_as_of"), results, len(cities))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
