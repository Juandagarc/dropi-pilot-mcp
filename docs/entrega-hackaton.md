# Entrega Hackatón by Dropi 2026 · DropiPilot

Cifras reales de la cuenta (leídas con el MCP de Dropi el 12 dic 2026, últimos 90 días): 332 pedidos, 154 entregados y 111 devueltos, una efectividad del 58,1 %. Hoy hay 20 pedidos abiertos en riesgo, que suman $2.045.020 en recaudo. Actualízalas el lunes antes de grabar o subir.

## Solución

- **Nombre:** DropiPilot · Torre de entregas
- **Tipo:** Código (aplicación web conectada al MCP oficial de Dropi) + Skill de Claude «Torre de entregas» para usar con el conector oficial de Dropi
- **Enlace público:** https://dropipilot.cerebria.co (el modo demo es público y usa datos ficticios; la cuenta real exige clave). Skill: https://dropipilot.cerebria.co/api/skill/torre-de-entregas.zip
- **Descripción (≤ 300 caracteres):** Cada día DropiPilot lee tus pedidos con el MCP de Dropi y encuentra los que se van a devolver: en oficina, con novedad, intento fallido o guía quieta. Tu propio Claude, con el conector de Dropi, arma el plan del día y el WhatsApp de cada pedido. Solo lectura, sin datos de compradores.

## Cuestionario (una respuesta por criterio, ≤ 800 caracteres)

**1. Impacto en pedidos entregados**
En la cuenta real, la efectividad es de 58,1 % (154 entregados y 111 devueltos en 90 días). Hoy la Torre encontró 20 pedidos abiertos que terminan en devolución si nadie actúa: 12 esperan en oficina, 3 tuvieron un intento de entrega fallido, 1 tiene novedad y 4 llevan días sin moverse. Si no se hace nada, la efectividad baja a 54,0 %. Si se rescata la mitad, sube a 57,5 %, y si se rescatan todos, a 61,1 %. Además, en Bogotá Veloces entregó el 80 % frente al 43 % de Envía, con nuestros propios pedidos. Hoy funciona: la lista, las cifras y la recomendación salen de datos reales. La medición de rescatados (contactados vs. no contactados) arrancó este fin de semana y aún no tiene resultados.

**2. Problema operativo real**
En contraentrega, una devolución cuesta dos fletes y la venta. Muchas se pierden por descuido: el cliente no sabe que el paquete está en la oficina, nadie resolvió la novedad o la guía lleva días quieta. Dropi muestra el estado de cada pedido, pero el dropshipper tiene que revisarlos uno por uno, y la prioridad no se ve. DropiPilot hace esa revisión cada mañana: ordena los pedidos por urgencia, propone la acción y deja listo el mensaje para el cliente. Es lo que hacemos a mano en nuestra tienda, que vende perfumes contraentrega en toda Colombia.

**3. Innovación y creatividad**
No predecimos devoluciones: rescatamos pedidos que ya están en riesgo y medimos cuántos se salvan. Cada pedido rescatable queda en seguimiento, y se compara la tasa de entrega de contactados frente a no contactados. La transportadora por ciudad sale de lo que de verdad entregó cada una en los pedidos de la tienda, no de la tarifa. Y no hace falta pagar API: la Torre se lleva con un clic al Claude de cada dropshipper, o corre completa como Skill de Claude sobre el conector oficial de Dropi. Cualquier tienda con Claude y el conector de Dropi puede usar la Skill hoy.

**4. Uso de la IA y del MCP**
Usamos solo el MCP oficial de Dropi. La app usa list_orders para la Torre, get_customer_fingerprint_profile antes de despachar, y quote_shipping, search_cities y list_products para fletes y catálogo. Claude trabaja de dos formas, siempre con el Claude del propio usuario: (1) «Llévalo a tu Claude» copia el resumen de la Torre, sin datos de compradores, con un prompt que devuelve el plan por urgencia, el WhatsApp de cada pedido y la transportadora por ciudad; (2) la Skill «Torre de entregas» hace que Claude lea list_orders con el conector de Dropi y arme todo solo. Ambas son de solo lectura y nunca llaman create_order. El código lo hicimos con Claude Code.

**5. Viabilidad, claridad y demostración**
Está en producción en dropipilot.cerebria.co, conectada a nuestra cuenta real de Dropi. Funciona hoy: la Torre con datos reales, la transportadora por ciudad, «Llévalo a tu Claude», la Skill con el conector de Dropi, el semáforo antes de despachar, la rentabilidad y el mapa de fletes. Son estimaciones: los escenarios de efectividad y los costos de la rentabilidad, que configura el usuario. Simulado: solo el modo demo, con datos ficticios y marcado. La medición de rescatados arrancó este fin de semana. No requiere clave de API: cada usuario usa su Claude. Los datos de compradores se ocultan y la cuenta real exige clave. La demo toma 3 minutos.

## Video de 60 segundos (español, sin música con derechos)

Graba la pantalla en 1080p. Revisa que no aparezca ningún nombre, teléfono ni dirección (el servidor ya los oculta) y que el navegador no muestre pestañas ni marcadores personales.

| Tiempo | Toma | Voz en off |
|---|---|---|
| 0–6 s | Tú a cámara, o el logo sobre una caja que vuelve devuelta | "Cada devolución en contraentrega te cuesta dos fletes y la venta." |
| 6–14 s | Torre de entregas: tarjetas de 58,1 % y "20 en riesgo hoy" | "En nuestra tienda entregamos el 58 %. Hoy hay 20 pedidos que se van a devolver si nadie hace nada." |
| 14–26 s | Bajar por la lista: Reclame en oficina, Intento de entrega, Novedad. Clic en "Copiar mensaje" | "DropiPilot lee tus pedidos con el MCP oficial de Dropi y te dice cuáles salvar primero, qué hacer y qué escribirle al cliente." |
| 26–40 s | Clic en "Llévalo a tu Claude"; corte a claude.ai con el conector de Dropi activo, se pega y aparece el plan con los WhatsApp | "Con un clic lo llevas a tu propio Claude, o usas nuestra Skill con el conector de Dropi: plan del día y mensaje para cada cliente, sin datos de tus compradores." |
| 40–48 s | Tarjeta "Bogotá: usa Veloces 80 % en vez de Envía 43 %" | "Y te dice qué transportadora entrega más en cada ciudad, con tus propios pedidos." |
| 48–55 s | Marcar "Contactado"; tarjeta de medición | "Cada pedido rescatado se mide. Más entregados, más Leyendas." |
| 55–60 s | Logo, enlace y "Solo lectura · no crea pedidos" | "DropiPilot. Más pedidos entregados con Dropi y Claude." |

## Guion para la gala (3 minutos en vivo)

Antes de salir: la app abierta en la Cuenta Real (pestaña Torre de entregas) y, en otra pestaña, claude.ai de Juan con el conector de Dropi conectado y la Skill «Torre de entregas» instalada. Prueba ambas una hora antes. No compartas ninguna otra pestaña.

1. **(20 s) Problema.** "En contraentrega no gana el que más vende, gana el que más entrega. Nuestra tienda entrega el 58 %: 4 de cada 10 pedidos vuelven y pagamos dos fletes."
2. **(50 s) Torre en vivo, cuenta real.** Abre la Torre: efectividad, pedidos en riesgo de hoy y el primer pedido "Reclame en oficina", con su acción y su mensaje. "Esto lo leyó ahora mismo el MCP de Dropi. Los datos de los compradores no salen del servidor."
3. **(60 s) Tu Claude con la Skill.** Cambia a claude.ai y escribe: "Arma mi torre de entregas de hoy". Mientras corre: "Este es mi Claude, con el conector oficial de Dropi y nuestra Skill. Lee mis pedidos, solo lectura, nunca crea pedidos". Muestra el plan por urgencia y lee un mensaje de WhatsApp. "Cualquier dropshipper lo instala hoy, sin pagar API."
4. **(30 s) Transportadora por ciudad.** "En Bogotá, Veloces nos entrega el 80 % y Envía el 43 %. Cambiar eso son entregados que no cuestan pauta."
5. **(20 s) Medición y cierre.** Muestra la tarjeta de contactados vs. no contactados. "No prometemos, medimos. Más entregados, más Leyendas. DropiPilot."

Plan B: si la Skill tarda, vuelve a la app y usa «Llévalo a tu Claude» (pegar el texto da el plan en segundos). Si falla el internet o el MCP, pasa a "Modo Demo", que funciona sin conexión a Dropi.

## Pendientes antes de subir

- Instalar la Skill en el Claude de Juan y activar el conector de Dropi; probar «Arma mi torre de entregas de hoy» y revisar que no muestre datos de compradores.
- No hace falta `ANTHROPIC_API_KEY`: sin ella, la app muestra «Llévalo a tu Claude».
- Marcar como "Contactado" los pedidos que se gestionen el sábado y el domingo, para tener resultados de medición el lunes.
- Revisar los T&C sobre la propiedad intelectual: el repositorio incluye la lectura del token desde la base de Market-IA (`_load_qilian_token`).
- Confirmar la autoría y el perfil de Dropi que presenta la entrega (todos los commits son de otra persona).
