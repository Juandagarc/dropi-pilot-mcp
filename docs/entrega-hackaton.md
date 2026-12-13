# Entrega Hackatón by Dropi 2026 · DropiPilot

Cifras reales de la cuenta (leídas con el MCP de Dropi el 12 dic 2026, últimos 90 días): 332 pedidos, 154 entregados y 111 devueltos, una efectividad del 58,1 %. Hoy hay 20 pedidos abiertos en riesgo, que suman $2.045.020 en recaudo. Actualízalas el lunes antes de grabar o subir.

## Solución

- **Nombre:** DropiPilot · Torre de entregas
- **Tipo:** Código (aplicación web conectada al MCP oficial de Dropi y a Claude)
- **Enlace público:** https://dropipilot.cerebria.co (el modo demo es público y usa datos ficticios; la cuenta real exige clave)
- **Descripción (≤ 300 caracteres):** Cada día DropiPilot lee tus pedidos con el MCP de Dropi y encuentra los que se van a devolver: en oficina, con novedad, intento fallido o guía quieta. Claude arma el plan del día y te dice qué transportadora entrega más en cada ciudad. Solo lectura y sin datos de compradores.

## Cuestionario (una respuesta por criterio, ≤ 800 caracteres)

**1. Impacto en pedidos entregados**
En la cuenta real, la efectividad es de 58,1 % (154 entregados y 111 devueltos en 90 días). Hoy la Torre encontró 20 pedidos abiertos que terminan en devolución si nadie actúa: 12 esperan en oficina, 3 tuvieron un intento de entrega fallido, 1 tiene novedad y 4 llevan días sin moverse. Si no se hace nada, la efectividad baja a 54,0 %. Si se rescata la mitad, sube a 57,5 %, y si se rescatan todos, a 61,1 %. Además, en Bogotá Veloces entregó el 80 % frente al 43 % de Envía, con nuestros propios pedidos. Hoy funciona: la lista, las cifras y la recomendación salen de datos reales. La medición de rescatados (contactados vs. no contactados) arrancó este fin de semana y aún no tiene resultados.

**2. Problema operativo real**
En contraentrega, una devolución cuesta dos fletes y la venta. Muchas se pierden por descuido: el cliente no sabe que el paquete está en la oficina, nadie resolvió la novedad o la guía lleva días quieta. Dropi muestra el estado de cada pedido, pero el dropshipper tiene que revisarlos uno por uno, y la prioridad no se ve. DropiPilot hace esa revisión cada mañana: ordena los pedidos por urgencia, propone la acción y deja listo el mensaje para el cliente. Es lo que hacemos a mano en nuestra tienda, que vende perfumes contraentrega en toda Colombia.

**3. Innovación y creatividad**
El enfoque no está en predecir devoluciones, sino en rescatar pedidos que ya están en riesgo y medir cuántos se salvan. Cada pedido rescatable queda en seguimiento y la Torre compara la tasa de entrega de los contactados frente a los no contactados. Así se mide el impacto con datos de la propia tienda. También recomienda transportadora por ciudad según lo que de verdad entregó cada una en los pedidos de la tienda, no por la tarifa. Funciona en la cuenta real y en un modo demo público con datos ficticios.

**4. Uso de la IA y del MCP**
Usamos solo el MCP oficial de Dropi: list_orders para la Torre y la efectividad, get_customer_fingerprint_profile antes de despachar, quote_shipping y search_cities para el mapa de fletes, y list_products para el catálogo. Claude recibe el resumen de la Torre (estados, ciudades, transportadoras, días y valores, sin datos de compradores) y escribe el plan del día en orden de urgencia, con el impacto esperado. El código lo construimos con Claude Code. La aplicación es de solo lectura: nunca llama create_order y no envía mensajes sola. Una persona decide y actúa en Dropi o en WhatsApp.

**5. Viabilidad, claridad y demostración**
Ya está en producción en dropipilot.cerebria.co y conectada a nuestra cuenta real de Dropi por OAuth. Lo que funciona hoy: la Torre, la transportadora por ciudad, el plan con Claude, el semáforo antes de despachar, la rentabilidad estimada y el mapa de fletes. Lo que es estimación: los escenarios de efectividad y el costo de producto y flete en la rentabilidad, que el usuario configura. Lo simulado: solo el modo demo, con datos ficticios marcados como tales. La medición de rescatados arrancó este fin de semana. Los datos de compradores se ocultan en el servidor y la cuenta real exige clave. La demo toma 2 minutos.

## Video de 60 segundos (español, sin música con derechos)

Graba la pantalla en 1080p. Revisa que no aparezca ningún nombre, teléfono ni dirección (el servidor ya los oculta) y que el navegador no muestre pestañas ni marcadores personales.

| Tiempo | Toma | Voz en off |
|---|---|---|
| 0–6 s | Tú a cámara, o el logo sobre una caja que vuelve devuelta | "Cada devolución en contraentrega te cuesta dos fletes y la venta." |
| 6–14 s | Torre de entregas: tarjetas de 58,1 % y "20 en riesgo hoy" | "En nuestra tienda entregamos el 58 %. Hoy hay 20 pedidos que se van a devolver si nadie hace nada." |
| 14–26 s | Bajar por la lista: Reclame en oficina, Intento de entrega, Novedad. Clic en "Copiar mensaje" | "DropiPilot lee tus pedidos con el MCP oficial de Dropi y te dice cuáles salvar primero, qué hacer y qué escribirle al cliente." |
| 26–38 s | Clic en "Generar plan con Claude"; aparece el plan | "Claude arma el plan del día, sin ver datos de tus compradores." |
| 38–48 s | Tarjeta "Bogotá: usa Veloces 80 % en vez de Envía 43 %" | "Y te dice qué transportadora entrega más en cada ciudad, con tus propios pedidos." |
| 48–55 s | Marcar "Contactado"; tarjeta de medición | "Cada pedido rescatado se mide. Más entregados, más Leyendas." |
| 55–60 s | Logo, enlace y "Solo lectura · no crea pedidos" | "DropiPilot. Más pedidos entregados con Dropi y Claude." |

## Guion para la gala (3 minutos en vivo)

1. **(20 s) Problema.** "En contraentrega no gana el que más vende, gana el que más entrega. Nuestra tienda entrega el 58 %: 4 de cada 10 pedidos vuelven y pagamos dos fletes."
2. **(60 s) Torre en vivo, cuenta real.** Abre la Torre: efectividad, pedidos en riesgo de hoy y el primer pedido "Reclame en oficina", con su acción y su mensaje. "Esto lo leyó ahora mismo el MCP de Dropi."
3. **(40 s) Claude.** "Generar plan con Claude." Lee en voz alta las dos primeras acciones. "Claude no ve nombres ni teléfonos, y no crea pedidos: decide una persona."
4. **(30 s) Transportadora por ciudad.** "En Bogotá, Veloces nos entrega el 80 % y Envía el 43 %. Cambiar eso son entregados que no cuestan pauta."
5. **(20 s) Medición y cierre.** Muestra la tarjeta de contactados vs. no contactados. "No prometemos, medimos. Más entregados, más Leyendas. DropiPilot."

Plan B si falla el internet o el MCP: cambia a "Modo Demo", que funciona sin conexión a Dropi y ya tiene el plan de Claude en caché.

## Pendientes antes de subir

- Configurar `DROPIPILOT_ACCESS_KEY` y `ANTHROPIC_API_KEY` en Coolify (aplicación dropi-pilot-mcp) y hacer el deploy.
- Marcar como "Contactado" los pedidos que se gestionen el sábado y el domingo, para tener resultados de medición el lunes.
- Revisar los T&C sobre la propiedad intelectual: el repositorio incluye la lectura del token desde la base de Market-IA (`_load_qilian_token`).
- Confirmar la autoría y el perfil de Dropi que presenta la entrega (todos los commits son de otra persona).
