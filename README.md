# DropiPilot MCP

**El Copiloto Operativo, Antifraude y Financiero Open-Source para Dropi MCP** *(con Dev Hub Swagger & Guías Interactivas)*.

Construido para la **Hackatón Dropi 2026 (MCP)**, alineado con los 5 pilares oficiales:
1. **Seguridad y Gobierno MCP:** OAuth2 PKCE, interruptor físico **Read-Only Lock** (bloquea `create_order` salvo confirmación humana), caché de 24h para los 4 recursos `dropi://` y parser nativo del formato **TOON**.
2. **Radar de Efectividad & Semáforo Pre-Despacho (Anti-Devoluciones):** Cruza `get_customer_fingerprint_profile` + `quote_shipping` + tasa histórica por ciudad/transportadora antes de generar guía.
3. **P&L Real Post-Devolución:** Cruza `list_orders` (`ENTREGADO` vs `DEVOLUCION EXITOSA`), COGS, fletes de ida/vuelta y gasto en pauta para mostrar la utilidad neta real.
4. **Radar de Stock & Simulador de Combos:** Velocidad de venta diaria + alertas de quiebre + simulador de márgenes (*Paga 2, lleva 3*).
5. **Dev Hub Swagger & Guías Interactivas:** Consola estilo OpenAPI/Swagger para las 11 herramientas, 4 recursos `dropi://` y el prompt `analyze_sales`.
6. **Mapa de Fletes:** Mapa navegable de Colombia con departamentos y 1.123 municipios, enlazado al catálogo de localidades Dropi; explora cobertura, pedidos y efectividad por municipio y compara tarifas actuales por producto.

## Mapa de Fletes

- Los municipios se trazan con límites simplificados del [IGAC](https://mapas2.igac.gov.co/server/rest/services/ordenamiento/instrumentospot/FeatureServer/1); el mapa base usa OpenFreeMap y OpenStreetMap.
- El catálogo live consulta `list_departments` y `search_cities` de Dropi. El snapshot de respaldo se fecha y etiqueta como tal, y no habilita cotizaciones.
- Las tarifas actuales vienen de `quote_shipping` para el destino, producto, valor, cantidad y modalidad seleccionados. La cobertura guardada y el histórico de pedidos se muestran como fuentes separadas.
- `backend/data/dropi_cod_coverage_scan.json` guarda una cotización COD por cada localidad Dropi del último barrido. El mapa distingue COD confirmado, sin COD y sin respuesta; los valores corresponden al producto y precio de referencia registrados en el archivo.
- Para actualizarlo, ejecuta `python scripts/scan_dropi_cod_coverage.py --workers 4` con la sesión de producción conectada. El script retoma localidades conocidas del mismo escenario, vuelve a consultar las que quedaron sin respuesta y nunca crea órdenes.
- El escaneo está en el volumen nombrado `dropipilot-cod-coverage`, montado en `/app/persistent` en Docker Compose y Coolify Persistent Storage. Así sobrevive reinicios y recreaciones del contenedor. El arranque inicializa el volumen desde el JSON del commit y solo lo reemplaza si el commit trae un `captured_at` más reciente. En Coolify, conserva el storage `/app/persistent`; no borres el volumen ni uses `docker compose down -v`.
- `DROPI_COD_COVERAGE_PATH` dirige al volumen tanto la lectura del mapa como las escrituras del escáner dentro del contenedor; localmente el valor predeterminado sigue siendo `backend/data/dropi_cod_coverage_scan.json`.
- `GET /api/map/catalog`, `GET /api/map/history`, `GET /api/map/geometry/{layer}` y `POST /api/freight/estimate` alimentan la vista.
- Para compilar de forma reproducible, instala el frontend con `npm ci` usando `frontend/package-lock.json`.

## Quickstart

### Backend (FastAPI)
```bash
cd backend
python -m venv .venv && .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8080
```

### Frontend (React + Vite)
```bash
cd frontend
npm ci
npm run dev
```

## Licencia
MIT
