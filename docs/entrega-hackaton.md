# Entrega Hackatón by Dropi 2026 · DropiPilot

Cifras de nuestra tienda (perfumes contraentrega en Colombia), leídas con consultas de solo lectura:
- Antes de usar el MCP (pedidos del 14 sep al 3 oct): 56,5 % de entrega (26 entregados / 20 devueltos).
- Desde el 6 nov, pedidos despachados y seguidos con el MCP (validación antes del despacho, guía y seguimiento): 59,0 % (62 / 43, de 147 pedidos). Pedidos que no pasaron por el MCP: 51,5 % (17 / 16, de 39). Diferencia: +7,5 puntos.
- El hueco: 117 pedidos con novedad o entrega fallida. De los 108 cerrados, solo 15 se entregaron (13,9 %) y 93 se devolvieron. Ninguno recibió contacto proactivo.
- Hoy: 22 pedidos para rescatar, $2.224.840 en recaudo; efectividad de 90 días 58,4 %.
Actualiza las cifras de "hoy" el lunes antes de grabar o subir.

## Solución

- **Nombre:** DropiPilot · Torre de entregas
- **Tipo:** Código (aplicación web conectada al MCP oficial de Dropi) + Skill de Claude «Torre de entregas» para usar con el conector oficial de Dropi
- **Enlace público:** https://dropipilot.cerebria.co (el modo demo es público y usa datos ficticios; la cuenta real exige clave). Skill: https://dropipilot.cerebria.co/api/skill/torre-de-entregas.zip
- **Descripción (≤ 300 caracteres):** Cada día DropiPilot lee tus pedidos con el MCP de Dropi y encuentra los que se van a devolver: en oficina, con novedad, intento fallido o guía quieta. Tu propio Claude, con el conector de Dropi, arma el plan del día y el WhatsApp de cada pedido. Solo lectura, sin datos de compradores.

## Cuestionario (una respuesta por criterio, ≤ 800 caracteres)

**1. Impacto en pedidos entregados**
En nuestra tienda (perfumes contraentrega), desde el 6 de noviembre los pedidos despachados y seguidos con el MCP de Dropi (validación antes del despacho y seguimiento de guía) se entregaron en un 59,0 % (62 de 105 cerrados). Los que no pasaron por el MCP, en un 51,5 % (17 de 33): +7,5 puntos. Antes del MCP estábamos en 56,5 %. Queda un hueco grande: de 108 pedidos con novedad o entrega fallida ya cerrados, solo 15 se entregaron (13,9 %), y ninguno recibió contacto a tiempo. La Torre ataca justo eso: hoy encontró 22 pedidos para rescatar ($2.224.840 en recaudo) y mide cuántos se salvan entre contactados y no contactados. Más entregados al mes también es subir en Leyendas.

**2. Problema operativo real**
En contraentrega, una devolución cuesta dos fletes y la venta. En nuestra tienda, 117 pedidos tuvieron novedad o entrega fallida: de los 108 ya cerrados, 93 volvieron y solo 15 se entregaron (13,9 %). A ninguno le escribimos a tiempo. El cliente no sabía que el paquete estaba en la oficina, o nadie resolvió la novedad. Dropi muestra el estado de cada pedido, pero hay que revisarlos uno por uno y la prioridad no se ve. DropiPilot hace esa revisión cada mañana: ordena por urgencia, propone la acción y deja listo el WhatsApp para cada cliente, según su novedad y su transportadora.

**3. Innovación y creatividad**
No predecimos devoluciones: rescatamos pedidos que ya están en riesgo y medimos cuántos se salvan. Cada pedido rescatable queda en seguimiento, y se compara la tasa de entrega de contactados frente a no contactados. La transportadora por ciudad sale de lo que de verdad entregó cada una en los pedidos de la tienda, no de la tarifa. Y no hace falta pagar API: la Torre se lleva con un clic al Claude de cada dropshipper, o corre completa como Skill de Claude sobre el conector oficial de Dropi. Cualquier tienda con Claude y el conector de Dropi puede usar la Skill hoy.

**4. Uso de la IA y del MCP**
Usamos solo el MCP oficial de Dropi. La app usa list_orders para la Torre, get_customer_fingerprint_profile antes de despachar, y quote_shipping, search_cities y list_products para fletes y catálogo. Claude trabaja de dos formas, siempre con el Claude del propio usuario: (1) «Llévalo a tu Claude» copia el resumen de la Torre, sin datos de compradores, con un prompt que devuelve el plan por urgencia, el WhatsApp de cada pedido y la transportadora por ciudad; (2) la Skill «Torre de entregas» hace que Claude lea list_orders con el conector de Dropi y arme todo solo. Ambas son de solo lectura y nunca llaman create_order. El código lo hicimos con Claude Code.

**5. Viabilidad, claridad y demostración**
Está en producción en dropipilot.cerebria.co, conectada a nuestra cuenta real de Dropi. Funciona hoy: la Torre con datos reales, la transportadora por ciudad, «Llévalo a tu Claude», la Skill con el conector de Dropi, el semáforo antes de despachar y el mapa de fletes. Son estimaciones los escenarios y los costos de la rentabilidad. Simulado: solo el modo demo, marcado. Honestidad: las cifras de impacto son de una sola tienda, con muestras pequeñas; es una correlación, no un experimento, y el tramo reciente aún tiene pedidos abiertos. La medición controlada (contactados vs. no contactados) arrancó este fin de semana. No requiere clave de API.

## Video de 60 segundos (español, sin música con derechos)

Graba la pantalla en 1080p. Revisa que no aparezca ningún nombre, teléfono ni dirección (el servidor ya los oculta) y que el navegador no muestre pestañas ni marcadores personales.

| Tiempo | Toma | Voz en off |
|---|---|---|
| 0–6 s | Tú a cámara, o el logo sobre una caja que vuelve devuelta | "Cada devolución en contraentrega te cuesta dos fletes y la venta." |
| 6–14 s | Torre de entregas: tarjeta de efectividad y "22 en riesgo hoy" | "Con el MCP de Dropi subimos al 59 % de entregas. Pero de los pedidos con novedad, solo se entregaba el 14 %. Hoy hay 22 en riesgo." |
| 14–26 s | Bajar por la lista: Reclame en oficina, Intento de entrega, Novedad. Clic en "Copiar mensaje" | "DropiPilot lee tus pedidos con el MCP oficial de Dropi y te dice cuáles salvar primero, qué hacer y qué escribirle al cliente." |
| 26–40 s | Clic en "Llévalo a tu Claude"; corte a claude.ai con el conector de Dropi activo, se pega y aparece el plan con los WhatsApp | "Con un clic lo llevas a tu propio Claude, o usas nuestra Skill con el conector de Dropi: plan del día y mensaje para cada cliente, sin datos de tus compradores." |
| 40–48 s | Tarjeta "Bogotá: usa Veloces 80 % en vez de Envía 43 %" | "Y te dice qué transportadora entrega más en cada ciudad, con tus propios pedidos." |
| 48–55 s | Marcar "Contactado"; tarjeta de medición | "Cada pedido rescatado se mide. Más entregados, más Leyendas." |
| 55–60 s | Logo, enlace y "Solo lectura · no crea pedidos" | "DropiPilot. Más pedidos entregados con Dropi y Claude." |

## Guion para la gala (3 minutos en vivo)

Antes de salir: la app abierta en la Cuenta Real (pestaña Torre de entregas) y, en otra pestaña, claude.ai de Juan con el conector de Dropi conectado y la Skill «Torre de entregas» instalada. Prueba ambas una hora antes. No compartas ninguna otra pestaña.

1. **(25 s) Problema y evidencia.** "En contraentrega no gana el que más vende, gana el que más entrega. Desde que despachamos y seguimos los pedidos con el MCP de Dropi, entregamos el 59 % contra el 51,5 % de los que no pasan por él. Pero de los pedidos con novedad o entrega fallida solo se entregó el 14 %, porque nadie le escribió al cliente a tiempo. Eso resuelve la Torre."
2. **(50 s) Torre en vivo, cuenta real.** Abre la Torre: efectividad, pedidos en riesgo de hoy y el primer pedido "Reclame en oficina", con su acción y su mensaje. "Esto lo leyó ahora mismo el MCP de Dropi. Los datos de los compradores no salen del servidor."
3. **(60 s) Tu Claude con la Skill.** Cambia a claude.ai y escribe: "Arma mi torre de entregas de hoy". Mientras corre: "Este es mi Claude, con el conector oficial de Dropi y nuestra Skill. Lee mis pedidos, solo lectura, nunca crea pedidos". Muestra el plan por urgencia y lee un mensaje de WhatsApp. "Cualquier dropshipper lo instala hoy, sin pagar API."
4. **(30 s) Transportadora por ciudad.** "En Bogotá, Veloces nos entrega el 80 % y Envía el 43 %. Cambiar eso son entregados que no cuestan pauta."
5. **(20 s) Medición y cierre.** Muestra la tarjeta de contactados vs. no contactados. "No prometemos, medimos. Más entregados, más Leyendas. DropiPilot."

Plan B: si la Skill tarda, vuelve a la app y usa «Llévalo a tu Claude» (pegar el texto da el plan en segundos). Si falla el internet o el MCP, pasa a "Modo Demo", que funciona sin conexión a Dropi.

## Pendientes antes de subir

- Instalar la Skill en el Claude de Juan y activar el conector de Dropi; probar «Arma mi torre de entregas de hoy» y revisar que no muestre datos de compradores.
- No hace falta `ANTHROPIC_API_KEY`: sin ella, la app muestra «Llévalo a tu Claude».
- Marcar como "Contactado" los pedidos que se gestionen el sábado y el domingo, para tener resultados de medición el lunes.
- Completar el desacople (sesión Dropi propia) y entregar con `scripts/export_entrega.sh`, sin historial de git.
- Confirmar la autoría y el perfil de Dropi que presenta la entrega.
