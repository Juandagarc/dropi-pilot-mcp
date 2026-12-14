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

Inversión en pauta de la tienda (contexto del pitch; la app no la usa como fuente de datos), cruzada con los mismos tramos:

| Tramo | Días con pauta | Gasto (COP) | Pedidos/día | Efectividad | Costo por pedido | Costo por entregado |
|---|---|---|---|---|---|---|
| 20 sep–6 oct | 12 de 16 | 597.239 | 3,3 | 55,6 % | 10.665 | 23.890 |
| 7–31 oct | 17 (sin datos de pauta del 6 al 14 oct) | 1.165.223 (incompleto) | 3,1 | 61,0 % | no calcular | no calcular |
| **1–15 nov (mejor momento)** | 15 de 15, continua (~77.700/día) | 1.165.829 | 7,7 | 59,4 % | 10.050 | 19.430 (−19 %) |
| 16–30 nov | 6 de 15 días (pausada 19–20 y 24–29 nov; sin dato el 30) | 395.029 | 3,6 | 46,0 % | — | — |
| 1–12 dic | 8 de 11 (pausas el 4, 5 y 12 dic) | 1.141.663 | 2,2 | sin cifra | no concluir | — |

- Costo por entregado = gasto del tramo ÷ entregados de los pedidos creados en ese tramo.
- Desde el 20 sep suman 329 pedidos, lo mismo que la ventana de 90 días de la app y de la Skill.
- Volumen: 3,3 pedidos por día (20 sep–6 oct) contra 7,7 (1–15 nov), más del doble.
- El hueco: 83 pedidos con novedad o entrega fallida (observados con el MCP de Dropi del 20 oct al 9 dic): solo el 15,4 % se entregó (12 de 78 cerrados; 66 devueltos y 5 abiertos), contra 57,3 % del total.
- Hoy (13 dic, app y Skill coinciden; días con la pauta pausada): 57,3 % en 90 días; 55,0 % en los últimos 30; 20 pedidos para rescatar por $2.060.050; escenarios 44,0 / 54,0 / 64,0 %.
Actualiza las cifras de "hoy" el lunes antes de grabar o subir.

## Solución

- **Nombre:** DropiPilot · Torre de entregas
- **Tipo:** Código (aplicación web conectada al MCP oficial de Dropi) + Skill de Claude «Torre de entregas» para usar con el conector oficial de Dropi
- **Qué entregamos:** el módulo MCP de nuestro software de ventas. En producción, DropiPilot usa la sesión de Dropi de nuestro software; para la hackatón separamos solo la parte del MCP, que se conecta con su propio OAuth a mcp.dropi.co y cualquier usuario de Dropi puede correr con su cuenta. El resto de nuestro software no forma parte de la entrega.
- **Enlace público:** https://dropipilot.cerebria.co (abre en nuestra tienda real en vivo, de solo lectura y con los clientes ocultos; cualquiera puede ver la suya con «Conectar mi Dropi», o usar el modo demo). Skill: https://dropipilot.cerebria.co/api/skill/torre-de-entregas.zip
- **Descripción (≤ 300 caracteres):** Cada día DropiPilot lee tus pedidos con el MCP de Dropi y encuentra los que se van a devolver: en oficina, con novedad, intento fallido o guía quieta. Tu propio Claude, con el conector de Dropi, arma el plan del día y el WhatsApp de cada pedido. Solo lectura, sin datos de compradores.

## Cuestionario (una respuesta por criterio, ≤ 800 caracteres)

**1. Impacto en pedidos entregados**
Nuestro mejor momento fue la primera quincena de noviembre: con pauta continua y validando con el MCP de Dropi antes del despacho, pasamos de 3,3 a 7,7 pedidos por día, sostuvimos 59,4 % de efectividad y el costo por pedido entregado bajó de $23.890 a $19.430 (−19 %). Los cancelados, que antes del método eran 7 de cada 10, bajaron a 11 % y luego a 0 %. Desde el 16 nov la pauta estuvo pausada varios días y bajó el volumen; esa quincena la efectividad cayó a 46 % por pedidos en oficina y novedades: de 83 con novedad, solo 15,4 % se entregó. Ese hueco ataca la Torre: hoy prioriza 18 pedidos por rescatar ($1.885.240) con WhatsApp listo y revela qué transportadora entrega más por ciudad (80 % Veloces vs. 42,9 % Envía en Bogotá).

**2. Problema operativo real**
En contraentrega, una devolución cuesta dos fletes y la venta. Lo vivimos: antes se nos cancelaban 7 de cada 10 pedidos, y validando antes del despacho llegamos a 0 %. Pero en la segunda quincena de noviembre la efectividad cayó a 46 %, con pedidos en oficina y novedades. De 83 pedidos con novedad o entrega fallida, solo el 15,4 % se entregó (12 de 78 cerrados): cuando un pedido cae en novedad, casi nunca se salva. Dropi muestra el estado de cada pedido, pero hay que revisarlos uno por uno y la prioridad no se ve. DropiPilot hace esa revisión cada mañana: ordena por urgencia, propone la acción y deja listo el WhatsApp para cada cliente.

**3. Innovación y creatividad**
No predecimos devoluciones: actuamos antes y durante el despacho con datos reales de la propia tienda. En la Torre priorizamos pedidos que ya están en riesgo (oficina, novedad, intento fallido o guía quieta) con la acción y el WhatsApp listos. La transportadora recomendada por ciudad sale de lo que de verdad entregó cada una en los pedidos cerrados de la tienda, no de la tarifa teórica. Y no hace falta pagar API: la Torre se lleva en un clic al Claude de cada dropshipper, o corre completa como Skill de Claude sobre el conector oficial de Dropi. Además, cada pedido pendiente trae una decisión (sale hoy, confirmar o frenar) según su comprador, dirección y transportadora, y una foto diaria del catálogo avisa si falta stock o sube el precio.

**4. Uso de la IA y del MCP**
Usamos solo el MCP oficial de Dropi. La app usa list_orders para la Torre, get_customer_fingerprint_profile antes de despachar, y quote_shipping, search_cities y list_products para fletes y catálogo. Claude trabaja de dos formas, siempre con el Claude del propio usuario: (1) «Llévalo a tu Claude» copia el resumen de la Torre, sin datos de compradores, con un prompt que devuelve el plan por urgencia, el WhatsApp de cada pedido y la transportadora por ciudad; (2) la Skill «Torre de entregas» hace que Claude lea list_orders con el conector de Dropi y arme todo solo. Ambas son de solo lectura y nunca llaman create_order. El código lo hicimos con Claude Code.

**5. Viabilidad, claridad y demostración**
En producción (dropipilot.cerebria.co) conectado a nuestro software y cuenta real de Dropi; entregamos solo su módulo MCP, con OAuth propio; la Skill corre en Claude con el conector de Dropi y da las mismas cifras que la app. Funciona hoy: Torre, transportadora real por ciudad, decisión sale/confirmar/frenar, compradores, tus productos, «Llévalo a tu Claude», Skill y fletes; la foto diaria del catálogo arrancó el 13 dic. Simulado: solo el modo demo. Honestidad: una sola tienda y muestras pequeñas; es una correlación operativa, no un experimento aislado. La pauta cambia el volumen; no hay datos del 6 al 14 oct. Las cifras de hoy son de días con pauta pausada; diciembre sigue abierto y no se usa como resultado. Las novedades se observaron con el MCP desde el 20 oct.

## Video de 60 segundos (para el jurado: criterio por criterio)

**Enfoque:** no es un comercial. Cada bloque nombra un criterio de la rúbrica con su peso y muestra la evidencia, con una etiqueta fija «n/5 · criterio · peso» y una barra de progreso de los 5 criterios.
Video armado: entrega/video/out/dropipilot_60s_jurado_sin_voz.mp4 (y la versión con voz guía). Solo falta su voz y su cara.

| Tiempo | Criterio | En pantalla | Voz en off |
|---|---|---|---|
| 0–5 s | Presentación | «Una tienda real. Cada criterio, con evidencia.» y los 5 criterios con su peso | "Somos una tienda real en Dropi. Así cumple DropiPilot cada criterio de la hackatón." |
| 5–17,5 s | 1/5 · Impacto en pedidos entregados · 35 % | Cancelados 7/10 → 0; pedidos/día 3,3 → 7,7; costo por entregado −19 %; medición contactados vs. sin contactar | "Impacto en entregas: los cancelados pasaron de siete de cada diez a cero, los pedidos diarios se duplicaron y el costo por entregado bajó diecinueve por ciento. Y lo medimos: contactados contra no contactados." |
| 17,5–26 s | 2/5 · Problema operativo real · 20 % | Pedidos en novedad: 15 % vs. 57 %; la Torre en vivo con los pedidos por salvar | "Problema real: un pedido en novedad solo se entrega el quince por ciento de las veces. Hoy la Torre nos muestra diecinueve pedidos por salvar." |
| 26–38 s | 3/5 · Innovación · 20 % | Sale hoy / Confirmar / Frenar con razones; Tus productos (stock y precio del proveedor) | "Innovación: no predecimos, decidimos. Cada pedido pendiente sale con sale hoy, confirmar o frenar, y una foto diaria del catálogo avisa si al proveedor se le acaba el stock o sube el precio." |
| 38–48 s | 4/5 · Uso de la IA y el MCP · 15 % | La Skill en claude.ai con el conector de Dropi; herramientas del MCP usadas y reglas cumplidas | "IA y MCP: solo Claude y solo el MCP oficial de Dropi. La misma Torre corre como Skill en el Claude de cada dropshipper y da las mismas cifras que la app." |
| 48–55 s | 5/5 · Viabilidad y demostración · 10 % | En producción; cualquier usuario la prueba; sin programar; modo demo para el jurado | "Viabilidad: está en producción, cualquier usuario la prueba con su cuenta y solo lee: nunca crea pedidos." |
| 55–60 s | Cierre | Los 5 criterios marcados, Pili y el logo | "Vender ya lo sabes hacer. DropiPilot te ayuda a entregar." |

**Antes de grabar (lunes):** cambiar «diecinueve» por los pedidos que muestre la Torre ese día. Si hubo rescates, en el bloque 1 decir "y este fin de semana rescatamos [X] pedidos que se iban a devolver" (solo si es verdad).

## Guion para la gala (3 minutos en vivo)

Antes de salir: la app abierta en la tienda en vivo (pestaña Torre de entregas) y, en otra pestaña, claude.ai de Juan con el conector de Dropi conectado y la Skill «Torre de entregas» instalada. Prueba ambas una hora antes. No compartas ninguna otra pestaña.

1. **(35 s) Mejor momento y evidencia.** "En contraentrega no gana el que más vende, gana el que más entrega. En la primera quincena de noviembre, con pauta continua, más que duplicamos los pedidos diarios con 59 % de efectividad y bajamos 19 % el costo por pedido entregado. Validando con el MCP de Dropi antes del despacho, los cancelados pasaron de 7 de cada 10 a cero. Cuando pausamos la pauta, se nos acumularon pedidos en oficina y novedades y la entrega cayó al 46 %: de 83 pedidos con novedad solo se entregó el 15 %. Ese hueco lo cierra la Torre."
2. **(50 s) Torre en vivo, cuenta real.** Abre la Torre: efectividad, pedidos en riesgo de hoy y el primer pedido "Reclame en oficina", con su acción y su mensaje. "Esto lo leyó ahora mismo el MCP de Dropi. Los datos de los compradores no salen del servidor."
3. **(60 s) Tu Claude con la Skill.** Cambia a claude.ai y escribe: "Arma mi torre de entregas de hoy". Mientras corre: "Este es mi Claude, con el conector oficial de Dropi y nuestra Skill. Lee mis pedidos, solo lectura, nunca crea pedidos". Muestra el plan por urgencia y lee un mensaje de WhatsApp. "Cualquier dropshipper lo instala hoy, sin pagar API."
4. **(30 s) Transportadora por ciudad.** "En Bogotá, Veloces nos entrega el 80 % y Envía el 43 %. Cambiar eso son entregados que no cuestan pauta."
5. **(20 s) Antes de despachar y cierre.** Muestra «Sale hoy / Confirmar / Frenar» y «Tus productos» (días de stock y subida de precio). "Vender ya lo sabes hacer. DropiPilot te ayuda a entregar."

Plan B: si la Skill tarda, vuelve a la app y usa «Llévalo a tu Claude» (pegar el texto da el plan en segundos). Si falla el internet o el MCP, pasa a "Modo Demo", que funciona sin conexión a Dropi.

## Preguntas probables del jurado

- **¿Y diciembre?** Diciembre tuvo pausas en la pauta y 14 de los 26 pedidos siguen abiertos; todavía no está cerrado, por eso no lo usamos como resultado.
- **¿El costo bajó por el método o por la pauta?** Coincide con la pauta continua; lo presentamos con transparencia como correlación operativa, respaldada por la caída de cancelados de 70 % a 0 % al validar antes del despacho.
- **¿De dónde salen los datos?** Pedidos y estados: solo del MCP oficial de Dropi (la app y la Skill dan las mismas cifras). La inversión en pauta es contexto y no entra en la app.
- **¿Ven datos de mis compradores?** No: la app los oculta en el servidor y a Claude no le llegan. La vista es 100 % de solo lectura; las herramientas administrativas piden la clave del dueño. Cada visitante puede conectar su propio Dropi, que solo ve él en su navegador.

## Pendientes antes de subir

- Hecho: la Skill v2 está instalada en el Claude de Juan y dio las mismas cifras que la app, sin datos de compradores.
- No hace falta `ANTHROPIC_API_KEY`: sin ella, la app muestra «Llévalo a tu Claude».
- Marcar como "Contactado" los pedidos que se gestionen el sábado y el domingo, para tener resultados de medición el lunes.
- Entregar el código desde la rama `entrega-limpia` (solo el módulo MCP, sin nuestro software interno) con `scripts/export_entrega.sh entrega-limpia`, sin historial de git. Producción sigue conectada a nuestro software.
- Confirmar la autoría y el perfil de Dropi que presenta la entrega.
