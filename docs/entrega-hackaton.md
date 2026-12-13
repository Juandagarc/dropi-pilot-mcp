# Entrega Hackatón by Dropi 2026 · DropiPilot

Cifras de nuestra tienda (perfumes contraentrega en Colombia), leídas del MCP de Dropi con las mismas reglas de la app. Desde el 20 de septiembre usamos este método:

| Tramo | Pedidos | Entregados | Devueltos | Cancelados | Abiertos | Efectividad | % cancelados |
|---|---|---|---|---|---|---|---|
| 23 ago–19 sep (antes del método) | 27 | 5 | 3 | 19 | 0 | 62,5 % (solo 8 cerrados, no concluyente) | 70,4 % |
| 20 sep–6 oct | 56 | 25 | 20 | 11 | 0 | 55,6 % | 19,6 % |
| 7–31 oct | 77 | 36 | 23 | 18 | 0 | 61,0 % | 23,4 % |
| 1–15 nov | 116 | 60 | 41 | 13 | 2 | 59,4 % | 11,2 % |
| 16–30 nov | 54 | 23 | 27 | 0 | 4 | 46,0 % | 0 % |
| 1–13 dic | 26 | 9 | 3 | 0 | 14 | sin cifra (14 abiertos) | 0 % |

- Desde el 20 sep suman 329 pedidos, lo mismo que la ventana de 90 días de la app y de la Skill.
- Volumen: 3,3 pedidos por día (20 sep–6 oct) contra 7,7 (1–15 nov), más del doble.
- El hueco: 83 pedidos con novedad o entrega fallida (observados con el MCP de Dropi del 20 oct al 9 dic): solo el 15,4 % se entregó (12 de 78 cerrados; 66 devueltos y 5 abiertos), contra 57,3 % del total.
- Hoy (13 dic, app y Skill coinciden): 57,3 % en 90 días; 55,0 % en los últimos 30; 20 pedidos para rescatar por $2.060.050; escenarios 44,0 / 54,0 / 64,0 %.
Actualiza las cifras de "hoy" el lunes antes de grabar o subir.

## Solución

- **Nombre:** DropiPilot · Torre de entregas
- **Tipo:** Código (aplicación web conectada al MCP oficial de Dropi) + Skill de Claude «Torre de entregas» para usar con el conector oficial de Dropi
- **Enlace público:** https://dropipilot.cerebria.co (el modo demo es público y usa datos ficticios; la cuenta real exige clave). Skill: https://dropipilot.cerebria.co/api/skill/torre-de-entregas.zip
- **Descripción (≤ 300 caracteres):** Cada día DropiPilot lee tus pedidos con el MCP de Dropi y encuentra los que se van a devolver: en oficina, con novedad, intento fallido o guía quieta. Tu propio Claude, con el conector de Dropi, arma el plan del día y el WhatsApp de cada pedido. Solo lectura, sin datos de compradores.

## Cuestionario (una respuesta por criterio, ≤ 800 caracteres)

**1. Impacto en pedidos entregados**
En nuestra tienda (perfumes contraentrega), antes del 20 de septiembre se cancelaban 7 de cada 10 pedidos (19 de 27). Con el método, validando con el MCP de Dropi antes del despacho, bajaron a ~20 % y, desde mediados de noviembre, a 0 %, con más del doble de pedidos por día. La efectividad pasó de 55,6 % a 61,0 % en octubre y se sostuvo en 59,4 % en la primera quincena de noviembre. En la segunda cayó a 46 %, con pedidos en oficina y novedades. De 83 pedidos con novedad o entrega fallida, solo el 15,4 % se entregó (12 de 78 cerrados). Cuando un pedido cae en novedad, casi nunca se salva: por eso la Torre los detecta a tiempo (hoy, 20 por $2.060.050) y mide contactados vs. no contactados. Más entregados también es subir en Leyendas.

**2. Problema operativo real**
En contraentrega, una devolución cuesta dos fletes y la venta. Lo vivimos: antes se nos cancelaban 7 de cada 10 pedidos, y validando antes del despacho llegamos a 0 %. Pero en la segunda quincena de noviembre la efectividad cayó a 46 %, con pedidos en oficina y novedades. De 83 pedidos con novedad o entrega fallida, solo el 15,4 % se entregó (12 de 78 cerrados): cuando un pedido cae en novedad, casi nunca se salva. Dropi muestra el estado de cada pedido, pero hay que revisarlos uno por uno y la prioridad no se ve. DropiPilot hace esa revisión cada mañana: ordena por urgencia, propone la acción y deja listo el WhatsApp para cada cliente.

**3. Innovación y creatividad**
No predecimos devoluciones: rescatamos pedidos que ya están en riesgo y medimos cuántos se salvan. Cada pedido rescatable queda en seguimiento, y se compara la tasa de entrega de contactados frente a no contactados. La transportadora por ciudad sale de lo que de verdad entregó cada una en los pedidos de la tienda, no de la tarifa. Y no hace falta pagar API: la Torre se lleva con un clic al Claude de cada dropshipper, o corre completa como Skill de Claude sobre el conector oficial de Dropi. Cualquier tienda con Claude y el conector de Dropi puede usar la Skill hoy.

**4. Uso de la IA y del MCP**
Usamos solo el MCP oficial de Dropi. La app usa list_orders para la Torre, get_customer_fingerprint_profile antes de despachar, y quote_shipping, search_cities y list_products para fletes y catálogo. Claude trabaja de dos formas, siempre con el Claude del propio usuario: (1) «Llévalo a tu Claude» copia el resumen de la Torre, sin datos de compradores, con un prompt que devuelve el plan por urgencia, el WhatsApp de cada pedido y la transportadora por ciudad; (2) la Skill «Torre de entregas» hace que Claude lea list_orders con el conector de Dropi y arme todo solo. Ambas son de solo lectura y nunca llaman create_order. El código lo hicimos con Claude Code.

**5. Viabilidad, claridad y demostración**
Está en producción en dropipilot.cerebria.co, conectada a nuestra cuenta real de Dropi, y la Skill corre en Claude con el conector de Dropi: hoy ambas dieron las mismas cifras. Funciona hoy: la Torre, la transportadora por ciudad, «Llévalo a tu Claude», la Skill, el semáforo antes de despachar y el mapa de fletes. Son estimaciones los escenarios y la rentabilidad. Simulado: solo el modo demo, marcado. Honestidad: una sola tienda y muestras pequeñas; la evolución es una correlación, no un experimento. Las novedades se observaron con el MCP de Dropi desde el 20 oct y su desenlace es el estado actual de list_orders; diciembre aún no tiene cifra (14 de 26 abiertos). La medición controlada (contactados vs. no contactados) arrancó este fin de semana. No requiere clave de API.

## Video de 60 segundos (español, sin música con derechos)

Graba la pantalla en 1080p. Revisa que no aparezca ningún nombre, teléfono ni dirección (el servidor ya los oculta) y que el navegador no muestre pestañas ni marcadores personales.

| Tiempo | Toma | Voz en off |
|---|---|---|
| 0–6 s | Tú a cámara, o el logo sobre una caja que vuelve devuelta | "Cada devolución en contraentrega te cuesta dos fletes y la venta." |
| 6–14 s | Gráfica simple por tramo (cancelados 70 % → 20 % → 0 %; efectividad 55,6 → 61 → 46 %), luego la Torre con "20 en riesgo hoy" | "Se nos cancelaban 7 de cada 10 pedidos; validando con el MCP de Dropi llegamos a cero. Pero a fin de noviembre la entrega cayó al 46 %. Cuando un pedido cae en novedad, casi nunca se salva: solo el 15 % se entrega. Hoy hay 20 en riesgo." |
| 14–26 s | Bajar por la lista: Reclame en oficina, Intento de entrega, Novedad. Clic en "Copiar mensaje" | "DropiPilot lee tus pedidos con el MCP oficial de Dropi y te dice cuáles salvar primero, qué hacer y qué escribirle al cliente." |
| 26–40 s | Clic en "Llévalo a tu Claude"; corte a claude.ai con el conector de Dropi activo, se pega y aparece el plan con los WhatsApp | "Con un clic lo llevas a tu propio Claude, o usas nuestra Skill con el conector de Dropi: plan del día y mensaje para cada cliente, sin datos de tus compradores." |
| 40–48 s | Tarjeta "Bogotá: usa Veloces 80 % en vez de Envía 43 %" | "Y te dice qué transportadora entrega más en cada ciudad, con tus propios pedidos." |
| 48–55 s | Marcar "Contactado"; tarjeta de medición | "Cada pedido rescatado se mide. Más entregados, más Leyendas." |
| 55–60 s | Logo, enlace y "Solo lectura · no crea pedidos" | "DropiPilot. Más pedidos entregados con Dropi y Claude." |

## Guion para la gala (3 minutos en vivo)

Antes de salir: la app abierta en la Cuenta Real (pestaña Torre de entregas) y, en otra pestaña, claude.ai de Juan con el conector de Dropi conectado y la Skill «Torre de entregas» instalada. Prueba ambas una hora antes. No compartas ninguna otra pestaña.

1. **(30 s) Problema y evidencia.** "En contraentrega no gana el que más vende, gana el que más entrega. Antes del 20 de septiembre se nos cancelaban 7 de cada 10 pedidos. Validando con el MCP de Dropi antes del despacho bajamos a 20 % y luego a cero, con más del doble de pedidos por día, y subimos la efectividad de 55,6 % a 61 %. Pero en la segunda quincena de noviembre caímos al 46 %. De 83 pedidos con novedad o entrega fallida, solo se entregó el 15 %: cuando un pedido cae en novedad, casi nunca se salva. La Torre los detecta a tiempo y mide cuántos se salvan si les escribimos."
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
