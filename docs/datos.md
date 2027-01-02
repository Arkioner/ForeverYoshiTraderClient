# Datos (Supabase)

Desde el 2026-12-03 la base es un Supabase autoalojado en Docker en el PC (`local/`, API en `http://localhost:8000`).
En la nube (proyecto `ForeverYoshiTradePlugin`, ref `vkgvqngpykezkryhvmrn`) solo queda la caché de fotos crudas de Blizzard (`nube/`).
La web usa solo la **clave anon** de la instalación local (`src/config.ts`). Las tablas crudas (`hora`, `fyt.*`) no son legibles con ella.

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

### RPC `web_rebotes(p_dias int default 21, p_min_dias int default 7)`
Objetos cuyo precio baja y vuelve a subir dentro de una misma casa. Filas `casa, item, dias (días con dato), ciclos, bajo, alto, venta_media, vend_dia, venta_alta, vend_alta, ultimo_pmin, ultimo_dia, serie` (precios en cobre; `serie` = precio barato diario (media del p25 de las ofertas) en orden cronológico). `bajo` y `alto` son los percentiles 20 y 80 de ese precio barato diario; un ciclo es pasar del cuarto inferior al superior de ese recorrido. `venta_alta` y `vend_alta` = precio medio real y unidades por día de lo vendido en los días "arriba" (el precio, limitado a `alto`). Solo salen objetos con ≥ 2 ciclos, `alto ≥ bajo × 1,25` y `venta_alta` × (1 − comisión) > `bajo`. SQL en `supabase/web_rebotes.sql`; la web lo usa en Oportunidades → Vaivén (`src/vaiven.ts`).

El SQL está en `supabase/`.

## Tabla `buzon` (privada: cada usuario lee lo suyo)
Movimientos de subasta que el addon lee del buzón del juego (vendida, comprada, caducada, cancelada). El addon (0.10.1+) los deja en `ForeverYoshiTraderSubida.mov` (últimos 35 días, máx. 6000) y la Edge Function `subir` los guarda cuando la petición trae la clave personal (`x-clave-addon`, la `ORDENES_CLAVE` del config.txt del PC; se crea en Órdenes → "Conectar con el addon"). Con solo la clave compartida se omite. SQL en `supabase/web_buzon.sql`.
Trigger `buzon_quitar_n1` (`supabase/web_buzon_cantidad.sql`): hasta el addon 0.10.21 las ventas llegaban con `n = 1` aunque fueran más unidades; desde 0.10.22 el addon lee la cantidad de la factura y corrige las guardadas al releer el correo. Al insertarse una `vendida` con `n > 1`, se borra su gemela con `n = 1` (mismo usuario, pj, t, nombre y dinero).

| columna | qué es |
|---|---|
| usuario, pj | dueño (uuid) y personaje `Nombre Apellido-Reino` (reino vacío en Forever: `Ana Uno-`). Hasta el addon 0.10.35 era `Nombre-Reino`; `supabase/web_nombre_apellido.sql` pasa las filas antiguas a la clave nueva cuando llegan con apellido |
| t | momento aproximado del correo (el juego solo dice cuántos días le quedan) |
| tipo | `vendida`, `comprada`, `caducada`, `cancelada` |
| nombre, item | nombre del objeto en el correo; id solo si el correo traía adjunto (caducadas/canceladas), si no null |
| n | unidades |
| dinero | cobre que llegó (venta: precio - comisión + depósito devuelto) o que se pagó (compra); 0 en caducadas/canceladas |
| precio, deposito, comision | solo en vendidas (el resto null) |
| casa | 113, 116 o null si no se sabe |

Clave primaria `(usuario, pj, t, tipo, nombre, n, dinero)`: reenviar lo mismo no duplica. RLS: lectura solo de lo propio; escribe solo la función con la service key. La función resuelve el usuario con el RPC `usuario_de_clave(p_clave)` (solo service_role) y devuelve `buzon: {recibidos, validas, guardados}`, `{error}` o `{omitido}` sin romper la subida de escaneos.

Tipos de caja (addon 0.10.15, `Botin.lua`; SQL en `supabase/web_buzon_tipos.sql`, que amplía el CHECK de `tipo`): `botin_oro` (cobre looteado), `mision_oro` (oro de misión; `nombre` = título), `reparacion`, `entrenador` (gastos; `dinero` = coste), y los objetos "gratis" `drop` (botín de criaturas) y `recolecta` (hierbas, minerales, pesca, objetos de mundo), con `item` = id, `n` = unidades y `dinero` = 0 (la web los valora a precio de mercado). `botin_oro`, `drop` y `recolecta` son acumulados por personaje, objeto y hora (`t` = inicio de la hora; si se vuelve a anotar en la misma hora tras reloguear, `t` sube 1 s); misión, reparación y entrenador son una fila por evento. Las filas ya subidas no cambian nunca. El addon guarda hasta 6000 movimientos.

La web (Resultados → "Tu balance") calcula en `src/balance.ts`: ingresado, gastado, comisiones (informativas, ya descontadas), depósitos perdidos estimados (mediana de deposito/n de tus vendidas del mismo objeto y casa; si no, de cualquier casa; si no, "sin depósito conocido") y balance = ingresado - gastado - depósitos perdidos.

## Tabla `inventario` (privada: cada usuario lee lo suyo)
Existencias de cada personaje, que el addon (0.10.2+, `Existencias.lua`) deja en `ForeverYoshiTraderSubida.inv[pj]` = `{ bolsas = {t, i}, banco = {t, i}, correo = {t, i} }` (`i[itemID] = cantidad`, `t` = epoch de la foto; `pj` es el mismo `Nombre-Reino` que el buzón). El banco solo existe si se abrió alguna vez; el correo es lo adjunto en el buzón en el momento de la foto. La Edge Function `subir` las guarda cuando la petición trae `x-clave-addon`. SQL en `supabase/web_existencias.sql`.

| columna | significado |
|---|---|
| usuario, pj | dueño y personaje |
| sitio | `bolsas`, `banco` o `correo` |
| item, n | itemID y cantidad total (> 0) |
| t | cuándo se miró ese sitio en el juego |

Clave primaria `(usuario, pj, sitio, item)`. Para cada (pj, sitio) del fichero: si su `t` es más nueva que la guardada (o no hay nada) se borran las filas anteriores y se insertan las nuevas (una foto vacía también borra); si no, se ignora. Límites: 20 personajes, 5000 objetos por sitio, item 1..2147483646, n 1..10000000. La respuesta de `subir` lleva `inv: {pjs, filas, sin_cambios?}`, `{error}` o `{omitido}` sin romper la subida de escaneos. RLS: lectura solo de lo propio.

## Tabla `receta_sabida` (privada: cada usuario lee lo suyo)
Recetas (de todas las profesiones) que cada personaje tiene aprendidas (`usuario, pj, hechizo, t`); la rellena el addon 0.10.3 (`ns.CapturarRecetas` en `Subida.lua`, llamada al final de `ns.GuardarRecetas`: al abrir la ventana de profesión, al aprender una receta y al entrar al mundo). Lo deja en `ForeverYoshiTraderSubida.rec[pj]` = `{ t = epoch, r = { spellID, ... } }` (ordenado; solo el personaje actual, solo si sabe alguna; `t` cambia solo si la lista cambia). La Edge Function `subir` la guarda con `x-clave-addon`: por cada pj (máx. 20), si su `t` es más nueva que la guardada o no hay nada, borra las filas de ese (usuario, pj) e inserta las nuevas (hechizo 1..2147483646, sin duplicados, máx. 5000); una lista vacía se ignora y no borra. Clave primaria `(usuario, pj, hechizo)`, SQL en `supabase/web_recetas_sabidas.sql`. La respuesta de `subir` lleva `rec: {pjs, filas, sin_cambios?}`, `{error}` o `{omitido}` sin romper la subida. La web la lee en Fabricar (`cargarRecetasSabidas`, `src/sabidas.ts`): el ajuste manual "la tengo" manda siempre; sin ajuste, si hay filas, la receta se tiene solo si algún personaje la sabe; si la tabla está vacía (o no existe) se dan por sabidas las recetas que no se aprenden con objeto.

## Tabla `habilidad` (privada: cada usuario lee lo suyo)
Nivel de cada profesión de cada personaje (`usuario, pj, linea, nivel, maximo, nivel_pj, t`); la rellena el addon 0.10.14 (`ns.CapturarHabilidad` en `Subida.lua`, llamada al final de `ns.GuardarHabilidad`). Lo deja en `ForeverYoshiTraderSubida.hab[pj]` = `{ t = epoch, n = nivel del personaje (0.10.20), l = { {linea, nivel, maximo|false}, ... } }` (ordenado por línea; solo el personaje actual; `t` cambia solo si el contenido cambia). La Edge Function `subir` (v13 guarda `n` en `nivel_pj`, 1..200 o null) la guarda con `x-clave-addon`: por cada pj (máx. 20), si su `t` es más nueva que la guardada o no hay nada, borra las filas de ese (usuario, pj) e inserta las nuevas (linea 1..100000, nivel 0..1000, maximo 0..1000 o null); una lista sin filas válidas se ignora y no borra. Clave primaria `(usuario, pj, linea)`, SQL en `supabase/web_habilidad.sql` (RLS: lectura de lo propio y política `lector`; sin escritura desde el cliente). La respuesta de `subir` lleva `hab: {pjs, filas, sin_cambios?}`, `{error}` o `{omitido}` sin romper la subida. La web la lee en Fabricar (personaje, nivel, recetas) y para el aviso de siguiente rango (`src/rangos.ts`, datos en `src/rangos.json`).

## Tabla `nota_item` (sin uso desde 2026-11-30)
La web ya no muestra ni edita notas: el usuario no quiere datos a mano. La tabla sigue en la base.
## Tandas (`tanda`, `buzon_tanda`; privadas: cada usuario lo suyo)
SQL en `supabase/web_tandas.sql`. Una tanda es un plan de Fabricar que se siguió, con su previsión, para compararla con lo que pasó de verdad en el buzón.

- `tanda(id, usuario, creada, nombre, plan jsonb, cerrada)`: la crea la web al pulsar "Fijar este plan" (`creada` = cuándo se fijó). `cerrada` null = abierta (sigue recibiendo operaciones). Un plan fijado antes de que existieran las tandas crea la suya al abrir Fabricar o Resultados (`plan.aproximado = true`). "Nueva tanda vacía" crea una sin previsión (`plan.vacia = true`).
- `buzon.id`: identificador de cada fila del buzón.
- `buzon_tanda(usuario, buzon_id, tanda)`: asignaciones a mano antiguas; desde 2026-11-30 la web ya no las crea ni las lee (todo se asigna solo).

Formato de `plan` (tipo `PlanTanda` en `src/tandas.ts`; dinero en cobre, precios por unidad):

```
{ v: 1, t: <ms en que se fijó>,
  productos: [{ hechizo, item, nombre, casa, unidades, precioVenta, netoUnidad, costeUnidad, beneficio }],
  mats:      [{ item, nombre, necesaria, yaTenias, comprar, precioMedio, coste, noPagues }],
  inversion,    // oro a gastar en comprar lo que falta
  ingresoNeto,  // ventas previstas sin comisión
  beneficio,    // beneficio del plan (descuenta también el valor de lo que ya tenías)
  aproximado?: true, vacia?: true,
  modo?: 'salida', valorPropio? }  // "Dar salida a lo que tengo": inversion = solo lo que se compra; valorPropio = lo que valía (vendido suelto) el material propio que gasta; beneficio = ingreso - inversion - valorPropio
```
`precioVenta` es el precio antes de comisión, `netoUnidad` lo que queda tras la comisión, `precioMedio` el medio previsto por unidad comprada (con correo) y `beneficio` el de la fila entera.

Asignación automática (`asignar` en `src/tandas.ts`, se calcula en la web): primero mandan las manuales. Después, por orden de tiempo y empezando por la tanda más antigua: solo operaciones con `t >= creada - 10 min` (y `t <= cerrada` si está cerrada); una `comprada` de un material de la tanda cuenta hasta cubrir `comprar` unidades (una compra que solo cabe en parte se asigna entera, marcada como exceso); una `vendida` de un producto, hasta cubrir sus `unidades`; `caducada`/`cancelada` no gastan cupo y se asignan mientras queden unidades sin vender. Se empareja por `item` o, si falta, por nombre (español o inglés).


## Tabla `vendedor_item` (catálogo compartido)
`vendedor_item(item PK, precio cobre/unidad, limitado, nota, usuario, creado)`. Desde el addon 0.10.17 se rellena sola: al abrir un vendedor, `Vendedor.lua` (`ns.CapturarVendedor`) deja en `ForeverYoshiTraderSubida.vend[itemID] = { p, l, t, npc, z }` lo que vende (sin artículos de fichas/moneda), y la función `subir` (v12, solo con la clave personal) hace upsert por `item` (gana la última subida). La web ya no deja añadir ni confirmar a mano.

## Tabla `movimiento` (sin uso desde 2026-11-30)
Los apuntes a mano de Resultados y de "Marcar hecha" en Órdenes ya no existen. El progreso de cada orden se calcula del buzón (`src/progresoOrden.ts`) y la web, al abrir Órdenes, sube `orden.hecha` a ese valor (solo hacia arriba) y marca `estado = hecha` al completarla, para que `ordenes_addon` deje de enviarla.
## Perfil de precio y oferta por hora (`fyt.perfil_precio`)

Tabla acumulada para siempre (SQL en `supabase/perfil_precio.sql`), rellenada por `fyt.compactar_dias` con los días que compacta (más de 3 días de antigüedad). Por casa y hora de Madrid (0-23) guarda `n` observaciones y las sumas de `precio_min / media del día × 1000` y de `unidades en venta / media del día × 1000`. `web_perfil(p_item)` las devuelve en la clave `precios`: `[[casa, n[24], precio[24], oferta[24]], ...]`. El precio relativo medio de la hora h es `precio[h] / n[h] / 1000` (0,95 = un 5 % más barato que la media del día). La web suma a esto la misma razón calculada con las filas horarias recientes de `web_historial` (días con al menos 12 horas), en `src/perfilPrecio.ts`.
