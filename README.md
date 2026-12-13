# DropiPilot MCP

**Más pedidos entregados con el MCP oficial de Dropi y Claude.** Construido para la Hackatón Dropi 2026.

En contraentrega, cada devolución cuesta el flete de ida y el de vuelta. Muchas se pueden evitar si alguien actúa a tiempo: el pedido que espera en oficina, el intento de entrega fallido, la novedad sin resolver, la guía quieta en bodega. DropiPilot los encuentra cada día en la cuenta real y dice qué hacer.

1. **Torre de entregas:** lee `list_orders` y arma la lista de pedidos para rescatar hoy, por urgencia, con la acción y el mensaje para el cliente. Muestra la efectividad de 90 y 30 días y los escenarios si se rescatan.
2. **Transportadora por ciudad:** compara la tasa de entrega de cada transportadora en cada ciudad con los pedidos cerrados de la tienda y recomienda el cambio cuando la diferencia es de 15 puntos o más (muestra mínima de 3 pedidos cerrados por opción).
3. **Plan de hoy con tu Claude:** el botón «Llévalo a tu Claude» copia el resumen de la Torre (estados, ciudades, transportadoras, días, valores y números de pedido, sin datos de compradores) junto con un prompt listo para pegar en claude.ai: Claude devuelve el plan por urgencia, el WhatsApp de cada pedido y la transportadora por ciudad. Cada usuario usa su propio Claude, sin clave de API. Si el servidor tiene `ANTHROPIC_API_KEY`, aparece además «Generar aquí» (modelo `claude-opus-5-5`, cambiable con `CLAUDE_MODEL`).
4. **Medición de impacto:** cada pedido en riesgo queda en seguimiento (solo número y estado, en `/app/persistent/delivery_watch.json`). Al marcarlo como contactado, la Torre compara cuántos se entregan entre contactados y no contactados.
5. **Antes de despachar:** `get_customer_fingerprint_profile` da el historial de entregas del celular antes de generar la guía.
6. **Rentabilidad estimada, mapa de fletes y catálogo**, con `quote_shipping`, `search_cities`, `list_departments` y `list_products`.

## Skill «Torre de entregas» para tu Claude

`skills/torre-de-entregas/SKILL.md` es una Agent Skill que hace la Torre completa dentro del Claude de cada usuario, con el conector oficial de Dropi (`https://mcp.dropi.co/mcp`):

- lee `list_orders` de 90 días (ventanas de 30 días, paginado de 100), y `get_customer_fingerprint_profile` para pedidos pendientes;
- arma los pedidos para rescatar hoy por urgencia, con el WhatsApp de cada uno según su estado y transportadora;
- recomienda transportadora por ciudad con el historial de la tienda (≥ 3 pedidos cerrados por opción, diferencia ≥ 15 puntos);
- lleva un registro de contactados y compara la tasa de entrega de contactados vs. no contactados.

Es de solo lectura (nunca `create_order`) y no muestra nombres, teléfonos ni direcciones; los mensajes usan `[nombre]`.

Cómo usarla:

1. Descárgala desde la app (Torre de entregas → «Skill "Torre de entregas" para Claude») o en `/api/skill/torre-de-entregas.zip`.
2. En Claude, activa el conector de Dropi e inicia sesión con tu cuenta Dropi.
3. Sube el .zip en la configuración de Skills de Claude y pide: «Arma mi torre de entregas de hoy».

Si no usas Skills, pega en un chat nuevo el prompt de `skills/prompt-torre-de-entregas.txt` (también en `/api/skill/prompt-torre-de-entregas.txt`).

## Reglas que cumple

- **Única fuente de datos:** el MCP oficial de Dropi (`https://mcp.dropi.co/mcp`). El historial de envíos solo muestra eventos guardados desde el MCP.
- **Única IA:** Claude.
- **Solo lectura:** el cliente MCP solo permite herramientas de consulta. `create_order` no se llama nunca; los pedidos los crea una persona en Dropi.
- **Sin datos de compradores:** nombres, teléfonos y direcciones se ocultan en el servidor antes de responder, también en la salida cruda del MCP. El texto que se lleva a Claude no los incluye, y la skill tiene prohibido mostrarlos.
- **Sesión con Dropi:** «Conectar con Dropi MCP» hace OAuth (PKCE) contra `mcp.dropi.co` y guarda la sesión cifrada (Fernet) con `DROPIPILOT_SECRET_KEY` en el volumen persistente (`/app/persistent/dropi_session.enc`). El token se renueva solo con el `refresh_token` cuando vence o Dropi responde 401. `POST /api/auth/disconnect` borra la sesión guardada. Genera la clave con `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`.
- **Acceso:** el modo demo es público y usa datos ficticios. La cuenta real exige `DROPIPILOT_ACCESS_KEY` (cookie de sesión, cabecera `X-DropiPilot-Key` o `Authorization: Bearer`). Sin esa variable, la cuenta real queda deshabilitada.

## Mapa de Fletes

- Los municipios se trazan con límites simplificados del [IGAC](https://mapas2.igac.gov.co/server/rest/services/ordenamiento/instrumentospot/FeatureServer/1); el mapa base usa OpenFreeMap y OpenStreetMap.
- El catálogo live consulta `list_departments` y `search_cities` de Dropi. El snapshot de respaldo se fecha y etiqueta como tal, y no habilita cotizaciones.
- Las tarifas actuales vienen de `quote_shipping` para el destino, producto, valor, cantidad y modalidad seleccionados. La cobertura guardada y el histórico de pedidos se muestran como fuentes separadas.
- `backend/data/dropi_cod_coverage_scan.json` guarda una cotización COD por cada localidad Dropi del último barrido. El mapa distingue COD confirmado, sin COD y sin respuesta; los valores corresponden al producto y precio de referencia registrados en el archivo.
- Para actualizarlo, ejecuta `DROPIPILOT_ACCESS_KEY=… python scripts/scan_dropi_cod_coverage.py --workers 4` con la sesión de producción conectada. El script retoma localidades conocidas del mismo escenario, vuelve a consultar las que quedaron sin respuesta y nunca crea órdenes.
- El escaneo está en el volumen nombrado `dropipilot-cod-coverage`, montado en `/app/persistent` en Docker Compose y Coolify Persistent Storage. Así sobrevive reinicios y recreaciones del contenedor. El arranque inicializa el volumen desde el JSON del commit y solo lo reemplaza si el commit trae un `captured_at` más reciente. En Coolify, conserva el storage `/app/persistent`; no borres el volumen ni uses `docker compose down -v`.
- `DROPI_COD_COVERAGE_PATH` dirige al volumen tanto la lectura del mapa como las escrituras del escáner dentro del contenedor; localmente el valor predeterminado sigue siendo `backend/data/dropi_cod_coverage_scan.json`.
- `GET /api/map/catalog`, `GET /api/map/history`, `GET /api/map/geometry/{layer}` y `POST /api/freight/estimate` alimentan la vista.
- Para compilar de forma reproducible, instala el frontend con `npm ci` usando `frontend/package-lock.json`.

## Quickstart

### Backend (FastAPI)
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
DROPIPILOT_ACCESS_KEY=una-clave-larga uvicorn app.main:app --reload --port 8080
```

### Frontend (React + Vite)
```bash
cd frontend
npm ci
npm run dev
```

## Entrega sin historial

`scripts/export_entrega.sh [ref] [carpeta]` exporta el árbol de un commit sin historial de git (carpeta y .zip) y la Skill como `torre-de-entregas.zip`. Se detiene si encuentra referencias a sistemas que no forman parte de la entrega.

## Licencia
MIT
