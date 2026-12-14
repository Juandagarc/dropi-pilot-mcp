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
Nuestro mejor momento fue la primera quincena de noviembre: con pauta continua y validando con el MCP de Dropi antes del despacho, pasamos de 3,3 a 7,7 pedidos por día, sostuvimos 59,4 % de efectividad y el costo por pedido entregado bajó de $23.890 a $19.430 (−19 %). Los cancelados, que antes del método eran 7 de cada 10, bajaron a 11 % y luego a 0 %. Desde el 16 nov la pauta estuvo pausada varios días y bajó el volumen; esa quincena la efectividad cayó a 46 % por pedidos en oficina y novedades: de 83 con novedad, solo 15,4 % se entregó. Ese hueco ataca la Torre: hoy encontró 20 pedidos por rescatar ($2.060.050) y mide contactados vs. no contactados.

**2. Problema operativo real**
En contraentrega, una devolución cuesta dos fletes y la venta. Lo vivimos: antes se nos cancelaban 7 de cada 10 pedidos, y validando antes del despacho llegamos a 0 %. Pero en la segunda quincena de noviembre la efectividad cayó a 46 %, con pedidos en oficina y novedades. De 83 pedidos con novedad o entrega fallida, solo el 15,4 % se entregó (12 de 78 cerrados): cuando un pedido cae en novedad, casi nunca se salva. Dropi muestra el estado de cada pedido, pero hay que revisarlos uno por uno y la prioridad no se ve. DropiPilot hace esa revisión cada mañana: ordena por urgencia, propone la acción y deja listo el WhatsApp para cada cliente.

**3. Innovación y creatividad**
No predecimos devoluciones: rescatamos pedidos que ya están en riesgo y medimos cuántos se salvan. Cada pedido rescatable queda en seguimiento, y se compara la tasa de entrega de contactados frente a no contactados. La transportadora por ciudad sale de lo que de verdad entregó cada una en los pedidos de la tienda, no de la tarifa. Y no hace falta pagar API: la Torre se lleva con un clic al Claude de cada dropshipper, o corre completa como Skill de Claude sobre el conector oficial de Dropi. Además, cada pedido pendiente trae una decisión (sale hoy, confirmar o frenar) según su comprador, su dirección y la transportadora, y una foto diaria del catálogo avisa si al proveedor se le acaba el stock o sube el precio.

**4. Uso de la IA y del MCP**
Usamos solo el MCP oficial de Dropi. La app usa list_orders para la Torre, get_customer_fingerprint_profile antes de despachar, y quote_shipping, search_cities y list_products para fletes y catálogo. Claude trabaja de dos formas, siempre con el Claude del propio usuario: (1) «Llévalo a tu Claude» copia el resumen de la Torre, sin datos de compradores, con un prompt que devuelve el plan por urgencia, el WhatsApp de cada pedido y la transportadora por ciudad; (2) la Skill «Torre de entregas» hace que Claude lea list_orders con el conector de Dropi y arme todo solo. Ambas son de solo lectura y nunca llaman create_order. El código lo hicimos con Claude Code.

**5. Viabilidad, claridad y demostración**
En producción (dropipilot.cerebria.co) conectado a nuestro software y cuenta real de Dropi; entregamos solo su módulo MCP, con OAuth propio; la Skill corre en Claude con el conector de Dropi y hoy dio las mismas cifras que la app. Funciona hoy: Torre, decisión sale/confirmar/frenar, compradores, tus productos, «Llévalo a tu Claude», Skill y fletes; la foto diaria del catálogo arrancó el 13 dic. Simulado: solo el modo demo. Honestidad: una sola tienda y muestras pequeñas; es una correlación, no un experimento. La pauta cambia el volumen; no hay datos del 6 al 14 oct. Las cifras de hoy son de días con pauta pausada; diciembre no se usa como resultado. Las novedades se observaron con el MCP desde el 20 oct. Medición contactados vs. no contactados: desde este fin de semana.

## Video de 60 segundos (español, sin música con derechos)

**Idea central que el jurado debe recordar:** "Vender ya lo sabes hacer. DropiPilot te ayuda a entregar."
Ritmo: unas 140 palabras en 60 s. Voz cercana y segura, como contándole a otro dropshipper. Sin música o con una pista libre de derechos muy baja.

| Tiempo | En pantalla | Texto en pantalla | Voz en off |
|---|---|---|---|
| 0–5 s | Cara a cámara o pantalla negra con el número grande "2 fletes" | **Cada devolución = 2 fletes perdidos** | "En contraentrega, cada pedido devuelto te cobra dos fletes y una venta." |
| 5–15 s | Gráfica simple por quincena: cancelados 70 % → 0 %; pedidos/día 3,3 → 7,7 | **Cancelados: 7 de 10 → 0** · **Pedidos/día ×2,3** | "En nuestra tienda se nos cancelaban siete de cada diez pedidos. Validando con el MCP de Dropi bajamos a cero, y en nuestro mejor mes más que duplicamos los pedidos diarios." |
| 15–21 s | La misma gráfica con la barra "novedad: 15 % entregado" en rojo | **Pedido en novedad: solo 15 % se entrega** | "Pero cuando un pedido cae en novedad, casi nunca se salva. El problema no es vender: es entregar." |
| 21–34 s | Abrir dropipilot en vivo: bloque naranja "Hoy puedes salvar [N] pedidos"; bajar a la lista; clic en **WhatsApp** | **Hoy puedes salvar [N] pedidos · $[valor]** | "DropiPilot lee tus pedidos con el MCP oficial de Dropi y cada mañana te dice cuáles salvar, por qué, y te deja el WhatsApp listo para cada cliente." |
| 34–39 s | Tarjeta "Bogotá: usa Veloces 80 % vs. Envía 43 %" | **Bogotá: Veloces 80 % vs. Envía 43 %** | "Y qué transportadora entrega más en cada ciudad, según tus propios pedidos." |
| 39–48 s | Clic en **Llévalo a tu Claude** → claude.ai con el conector de Dropi → aparece el plan con los mensajes | **Tu propio Claude + MCP de Dropi** | "Con un clic lo llevas a tu Claude, o instalas nuestra Skill y Claude lee tu Dropi solo: plan del día y mensaje para cada cliente." |
| 48–54 s | Marcar **Contactado**; tarjeta "Contactados vs. sin contactar"; candado "Solo lectura" | **Mide cuántos se salvan · Solo lectura · clientes ocultos** | "Mide cuántos pedidos se salvan. Solo lee: nunca crea pedidos y oculta a tus clientes." |
| 54–60 s | Pili guiñando + logo + dropipilot.cerebria.co | **DropiPilot · Más pedidos entregados** | "Vender ya lo sabes hacer. DropiPilot te ayuda a entregar." |

**Antes de grabar (lunes):**
- Cambia [N] y [valor] por lo que diga la Torre ese día.
- Si ya marcaste contactados y alguno se entregó, cambia la línea de 48–54 s por: "Este fin de semana rescatamos [X] pedidos que se iban a devolver." Es la frase más fuerte del video; úsala solo si es verdad.
- Graba en 1080p, navegador limpio (sin pestañas ni marcadores personales) y revisa que no aparezca ningún nombre ni teléfono completo.
- Graba primero la voz y luego las tomas al ritmo de la voz; corta cada toma en el momento del clic.

## Guion para la gala (3 minutos en vivo)

Antes de salir: la app abierta en la tienda en vivo (pestaña Torre de entregas) y, en otra pestaña, claude.ai de Juan con el conector de Dropi conectado y la Skill «Torre de entregas» instalada. Prueba ambas una hora antes. No compartas ninguna otra pestaña.

1. **(35 s) Mejor momento y evidencia.** "En contraentrega no gana el que más vende, gana el que más entrega. En la primera quincena de noviembre, con pauta continua, más que duplicamos los pedidos diarios con 59 % de efectividad y bajamos 19 % el costo por pedido entregado. Validando con el MCP de Dropi antes del despacho, los cancelados pasaron de 7 de cada 10 a cero. Cuando pausamos la pauta, se nos acumularon pedidos en oficina y novedades y la entrega cayó al 46 %: de 83 pedidos con novedad solo se entregó el 15 %. Ese hueco lo cierra la Torre."
2. **(50 s) Torre en vivo, cuenta real.** Abre la Torre: efectividad, pedidos en riesgo de hoy y el primer pedido "Reclame en oficina", con su acción y su mensaje. "Esto lo leyó ahora mismo el MCP de Dropi. Los datos de los compradores no salen del servidor."
3. **(60 s) Tu Claude con la Skill.** Cambia a claude.ai y escribe: "Arma mi torre de entregas de hoy". Mientras corre: "Este es mi Claude, con el conector oficial de Dropi y nuestra Skill. Lee mis pedidos, solo lectura, nunca crea pedidos". Muestra el plan por urgencia y lee un mensaje de WhatsApp. "Cualquier dropshipper lo instala hoy, sin pagar API."
4. **(30 s) Transportadora por ciudad.** "En Bogotá, Veloces nos entrega el 80 % y Envía el 43 %. Cambiar eso son entregados que no cuestan pauta."
5. **(20 s) Medición y cierre.** Muestra la tarjeta de contactados vs. no contactados. "No prometemos, medimos. Más entregados, más Leyendas. DropiPilot."

Plan B: si la Skill tarda, vuelve a la app y usa «Llévalo a tu Claude» (pegar el texto da el plan en segundos). Si falla el internet o el MCP, pasa a "Modo Demo", que funciona sin conexión a Dropi.

## Preguntas probables del jurado

- **¿Y diciembre?** Diciembre tuvo pausas en la pauta y 14 de los 26 pedidos siguen abiertos; todavía no está cerrado, por eso no lo usamos como resultado.
- **¿El costo bajó por el método o por la pauta?** Coincide con la pauta continua; lo presentamos como correlación. Lo que sí medimos de forma controlada desde este fin de semana es contactados vs. no contactados en la Torre.
- **¿De dónde salen los datos?** Pedidos y estados: solo del MCP oficial de Dropi (la app y la Skill dan las mismas cifras). La inversión en pauta es contexto y no entra en la app.
- **¿Ven datos de mis compradores?** No: la app los oculta en el servidor y a Claude no le llegan. La vista es de solo lectura; marcar contactados y las herramientas de desarrollo piden la clave del dueño. Cada visitante puede conectar su propio Dropi, que solo ve él en su navegador.

## Pendientes antes de subir

- Hecho: la Skill v2 está instalada en el Claude de Juan y dio las mismas cifras que la app, sin datos de compradores.
- No hace falta `ANTHROPIC_API_KEY`: sin ella, la app muestra «Llévalo a tu Claude».
- Marcar como "Contactado" los pedidos que se gestionen el sábado y el domingo, para tener resultados de medición el lunes.
- Entregar el código desde la rama `entrega-limpia` (solo el módulo MCP, sin nuestro software interno) con `scripts/export_entrega.sh entrega-limpia`, sin historial de git. Producción sigue conectada a nuestro software.
- Confirmar la autoría y el perfil de Dropi que presenta la entrega.
