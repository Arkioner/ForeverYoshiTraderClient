# Datos (Supabase)

Proyecto Supabase `ForeverYoshiTradePlugin` (ref `epudjyptckzvhganqtsx`, URL `https://epudjyptckzvhganqtsx.supabase.co`).
La web usa solo la **clave publicable** (`src/config.ts`). Las tablas crudas (`hora`, `fyt.*`) no son legibles con ella.

Casas de subastas (ruleset PvP): **113 Horda** (comisión 5 %) y **116 Aguasnegras / goblin** (comisión 15 %).
Mover mercancía entre casas va por correo a un alt: 30 cobre por pila.
Los precios están en **cobre** (1 oro = 10000, 1 plata = 100).
Los datos llegan cada hora (Blizzard publica hacia el minuto :22). En Forever las subastas duran siempre 24 h.

## Lectura pública (anon)

### Tabla `resumen` (una fila por casa y objeto, se rehace cada vez que llega una foto nueva)
| columna | qué es |
|---|---|
| casa, item, tipo | casa (113/116), id del objeto, `c` commodity (se apila, se compra por unidades) o `i` objeto suelto |
| t_foto | última vez que cambió la foto del objeto |
| precio_min, p25, mediana | precio por unidad: el más barato, el del 25 % de unidades y el del 50 % de unidades en venta ahora |
| listadas, ofertas | unidades en venta y número de subastas |
| profundidad | unidades en venta a menos de precio_min × 1,1 (cuánto puedes comprar barato) |
| pub_24h, vend_24h, cad_24h, canc_24h, dud_24h | unidades publicadas, vendidas, caducadas, canceladas y dudosas en las últimas 24 h |
| oro_24h, venta_min_24h, venta_max_24h | cobre total vendido y rango de precio unitario de lo vendido en 24 h |
| *_tot | lo mismo sumado en todo el histórico guardado |
| of_vend_tot | número de subastas vendidas (no unidades): pocas = dato poco fiable |
| dias_con_venta | días distintos con alguna venta |
| precio_min_bajo/alto | rango del precio mínimo en el histórico |
| horas_tot | horas comparadas de esa casa: base para "ventas por día" = vend_tot / horas_tot × 24 |

"Dudosa" = desapareció y no se sabe si fue venta o cancelación.

### Tabla `objeto` (catálogo, español)
`id, nombre, calidad (POOR, COMMON, UNCOMMON, RARE, EPIC, LEGENDARY), clase, subclase, nivel, nivel_req, vendedor (precio de venta al vendedor, cobre), apilable, icono (URL jpg 56 px), estado (200 bien)`.
Se rellena poco a poco desde la API de Blizzard; un objeto puede no tener nombre todavía.

### RPC `web_estado()`
Filas `casa, tipo, ultima_foto, resumen, desde`: hora de la última foto, del último resumen y del primer dato guardado.

### RPC `web_historial(p_item int, p_dias int default 30)`
Filas horarias de las dos casas para un objeto: `casa, t, horas, pub, vend, cad, canc, dud, oro, venta_min, venta_max, listadas, ofertas, precio_min, p25, mediana, profundidad`.
Solo se guarda una fila cuando algo cambia: si falta una hora, el estado de la anterior sigue valiendo.
`horas` nulo = foto sin comparar (no cuenta movimientos).

El SQL está en `supabase/`.
