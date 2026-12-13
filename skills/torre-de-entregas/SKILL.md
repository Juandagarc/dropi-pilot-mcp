---
name: torre-de-entregas
description: Torre de entregas para tiendas contraentrega en Dropi. Lee los pedidos con el conector oficial de Dropi (mcp.dropi.co) y arma la lista de pedidos para rescatar hoy (reclame en oficina, intento de entrega, novedad, guías quietas), el mensaje de WhatsApp para cada uno, la transportadora que más entrega en cada ciudad según el historial de la tienda y un registro de contactados para medir cuántos se salvan. Úsala cuando el usuario pida su torre de entregas, qué pedidos rescatar hoy, cómo bajar devoluciones, qué transportadora usar por ciudad, o el seguimiento de pedidos contactados en Dropi.
---

# Torre de entregas (Dropi)

Meta: que la tienda **entregue más pedidos**. Cada devolución contraentrega cuesta el flete de ida, el de vuelta y la venta. Esta skill encuentra los pedidos que todavía se pueden salvar y le dice al dueño qué hacer hoy.

## Idioma

Todo lo que escribas va en **español de Colombia**, incluidos los mensajes de progreso mientras lees los pedidos (por ejemplo: "Leyendo pedidos del 15 de septiembre al 14 de octubre…", "Dos ventanas trajeron 100 pedidos; pido las páginas siguientes."). Nunca narres en inglés.

## Reglas (no negociables)

1. **Solo lectura.** Usa únicamente herramientas de consulta del conector de Dropi (`list_orders`, `get_order`, `get_customer_fingerprint_profile`). **Nunca** llames `create_order` ni ninguna herramienta que cree, edite o cancele algo. Si el usuario pide crear un pedido, dile que lo haga él en Dropi.
2. **Sin datos de compradores en la respuesta.** No muestres nombres, apellidos, teléfonos, direcciones, correos ni documentos, aunque el conector los entregue. Identifica cada pedido por su número, ciudad, transportadora, estado, días y valor. En los mensajes de WhatsApp escribe `[nombre]` para que el dueño lo complete al enviarlo. Así la respuesta se puede mostrar en pantalla o compartir sin exponer a nadie.
3. **No inventes.** Toda cifra sale de los pedidos leídos. Si una muestra es pequeña, dilo. Las proyecciones son estimaciones y se presentan así.
4. **No envíes nada.** La skill prepara los mensajes; el dueño decide si los envía.

## Paso 1 · Leer los pedidos (últimos 90 días)

Estas reglas son las mismas de la app DropiPilot: síguelas al pie de la letra para que los números coincidan.

- Si no ves herramientas de Dropi, dile al usuario que active el conector oficial de Dropi (`https://mcp.dropi.co/mcp`) en la configuración de conectores de Claude e inicie sesión con su cuenta Dropi. Luego para.
- **Hoy** es la fecha actual en Colombia (America/Bogotá). **Fecha de corte** = hoy. **Desde** = hoy − 89 días (90 días contando hoy). Ejemplo: si hoy es 13 de diciembre, *desde* es el 15 de septiembre (no el 14) y los «últimos 30 días» son los pedidos creados del 14 de noviembre al 13 de diciembre (no desde el 13 de noviembre).
- Llama `list_orders` por ventanas de 30 días: la primera va de *desde* a *desde* + 29 días, la siguiente empieza el día después, y la última termina en hoy (puede ser más corta). Usa `from` y `until` en formato `AAAA-MM-DD`, `result_number: 100` y `start` desde 0. Si una página trae 100 pedidos, pide la siguiente con `start` + 100 hasta que traiga menos de 100. No repitas pedidos (usa el número de pedido).
- De cada pedido usa solo: número, estado, ciudad, transportadora (`shipping_company`), valor (`total`) y fecha de creación (`created_at`). Ignora los demás campos.
- **Estado normalizado:** en mayúsculas, sin tildes y con un solo espacio entre palabras.
- **Días** de un pedido = fecha de corte − fecha de creación, en días de calendario (solo la fecha, sin horas).
- Si Dropi corta la lectura, sigue con lo que tengas y avisa que el resultado es parcial.

## Clasificación de estados (igual que la app)

- **Entregado:** ENTREGADO o ENTREGA EXITOSA.
- **Devuelto:** cualquier estado que empiece por DEVOLUCION o DEVUELTO, y RECHAZADO (el cliente no lo recibió y se pagan los dos fletes).
- **No cuentan para la efectividad:** CANCELADO y ANULADO (nunca salieron) y todos los estados abiertos.
- **Efectividad** = entregados ÷ (entregados + devueltos), con un decimal.
- **Últimos 30 días** = pedidos con 0 a 29 días. **30 días anteriores** = pedidos con 30 a 59 días.

## Paso 2 · Pedidos para rescatar hoy

Calcula los **días** desde la creación del pedido. Un pedido entra en la lista si su estado (sin tildes, en mayúsculas) es uno de estos y cumple los días mínimos:

| Estado | Días mín. | Urgencia | Acción |
|---|---|---|---|
| RECLAME EN OFICINA | 0 | 1 | Escribirle hoy: está en oficina y se devuelve si no lo reclama. |
| INTENTO DE ENTREGA | 0 | 1 | Confirmar dirección y horario; pedir en Dropi que reprogramen. |
| NOVEDAD | 0 | 1 | Resolver la novedad en Dropi hoy y confirmar datos con el cliente. |
| EN REPARTO | 0 | 1 | Avisar al cliente para que esté pendiente. |
| EN BODEGA TRANSPORTADORA | 4 | 2 | Abrir solicitud a la transportadora desde Dropi. |
| DESPACHADA / EN TRANSITO | 6 | 2 | Revisar la guía y pedir seguimiento a la transportadora. |
| PENDIENTE | 1 | 2 | Confirmar y despachar hoy. |
| EN PROCESAMIENTO | 2 | 3 | Revisar por qué no ha salido de bodega. |

Ningún otro estado entra en la lista (los entregados, devueltos, cancelados y anulados nunca entran). Si un pedido lleva 10 días o más, súbele un nivel de urgencia (mínimo 1). Ordena por urgencia y, dentro de cada nivel, por días (más viejo primero). Suma el valor en recaudo de la lista y cuenta cuántos pedidos hay de cada estado.

Opcional, solo para pedidos **PENDIENTE**: llama `get_customer_fingerprint_profile` con el celular del pedido para ver su historial de devoluciones en Dropi. Usa únicamente el porcentaje de devolución (≥ 50 %: confirmar antes de despachar o pedir anticipo; 20–49 %: confirmar dirección). No muestres el celular.

## Paso 3 · Mensaje de WhatsApp para cada pedido en riesgo

Escribe un mensaje corto y amable por pedido, adaptado a su estado y su transportadora, por ejemplo:

- Reclame en oficina: "Hola [nombre] 👋 Tu pedido ya llegó a la oficina de {transportadora} en {ciudad}. Tienes pocos días para reclamarlo antes de que se devuelva. ¿Te paso la dirección de la oficina?"
- Intento de entrega: "Hola [nombre] 👋 {transportadora} intentó entregarte tu pedido en {ciudad} y no pudo. ¿Nos confirmas la dirección exacta y un horario en que estés para reprogramarlo?"
- Novedad: "Hola [nombre] 👋 Tu pedido tiene una novedad con {transportadora}. ¿Nos confirmas tus datos para solucionarlo hoy y que te llegue?"
- Guía quieta: "Hola [nombre] 👋 Tu pedido va en camino con {transportadora} hacia {ciudad}. ¿Nos confirmas que vas a estar pendiente para recibirlo?"

No prometas descuentos, fechas ni cosas que el dueño no haya dicho.

## Paso 4 · Transportadora por ciudad

Con los pedidos de 90 días **entregados y devueltos** (según la clasificación de estados de arriba), calcula por ciudad y transportadora la tasa de entrega = entregados ÷ (entregados + devueltos).

- Considera solo combinaciones con **3 o más** pedidos cerrados.
- En cada ciudad con 2 o más transportadoras válidas, compara la de mejor tasa con la más usada. Si son distintas y la diferencia es de **15 puntos o más**, recomienda el cambio y estima los entregados extra = pedidos cerrados de la más usada × diferencia ÷ 100.
- Muestra también la tasa general de cada transportadora.

## Paso 5 · Registro de contactados (medición de impacto)

Entrega al final un **registro de seguimiento** en una tabla con: número de pedido, estado en riesgo, fecha en que entró a la lista, contactado (sí/no) y estado actual.

- Si en la conversación o en el proyecto ya hay un registro anterior, actualízalo: busca el estado actual de esos pedidos (en lo leído o con `get_order`), conserva las marcas de "contactado" que puso el dueño y agrega los pedidos nuevos.
- Calcula la tasa de entrega de los **contactados** y la de los **no contactados** entre los pedidos del registro que ya cerraron. Esa diferencia es el impacto medido.
- Sugiere guardar el registro como archivo del proyecto (o pegarlo en la próxima conversación) para que la medición continúe.

## Formato de la respuesta

1. **Resumen:** fecha de corte; efectividad de 90 días y de los últimos 30 (entregados, devueltos y tasa); pedidos en riesgo hoy, su valor en recaudo y cuántos hay de cada estado. **Escenarios** sobre los pedidos cerrados de los últimos 30 días (E entregados, D devueltos) y R pedidos en riesgo:
   - si no se rescata ninguno: E ÷ (E + D + R);
   - si se rescata la mitad: (E + R/2) ÷ (E + D + R), donde R/2 puede ser x,5; los entregados extra se muestran como R/2 redondeado hacia abajo;
   - si se rescatan todos: (E + R) ÷ (E + D + R).
2. **Plan de hoy, por urgencia:** máximo 6 acciones numeradas, agrupando pedidos parecidos.
3. **Pedidos para rescatar:** tabla con número, estado, días, ciudad, transportadora, valor y acción. Debajo, el mensaje de WhatsApp de cada pedido.
4. **Transportadora por ciudad:** las recomendaciones con su muestra.
5. **Registro de seguimiento** y, si hay datos, el impacto medido.

Escribe en español de Colombia, directo y sin relleno, también en los mensajes de progreso.
