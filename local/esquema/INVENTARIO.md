# Inventario del esquema que hay en archivos

Qué objetos de base de datos se crean en los `.sql` del repo y cuáles se usan sin que su SQL esté en ningún archivo (HUECOS).
**Actualización (2026-12-03): la base ya se crea de cero con `crear_de_cero.ps1` / `crear_de_cero.sh` y se ha probado en Docker (sección 4).**
Lo que sigue describe qué hacía falta y por qué. Esto decide si la base se puede reconstruir **sin** una copia de la nube. Resumen original: **no del todo**. Las tablas de datos
`public.hora` y `public.dia`, la función `fyt.token()`, la tabla `fyt.cache`, el esquema `fyt`, las extensiones, los buckets,
los secretos de Vault y casi todas las tareas de cron no están en ningún archivo (sección 2). Con copia de la nube todo eso
viene en la copia; sin copia, `huecos_inferidos.sql` y `cron_inferido.sql` son una reconstrucción deducida y sin probar.

Archivos revisados: los 28 de `supabase/*.sql` y los 4 de `NUBE/` (= `/mnt/project-files/forever-yoshi-trader/subastas-api/nube/sql/`: `capa2`, `capa4_lua`, `limpieza`, `obs_juego`). `NUBE/capa2_edge_descartado.ts` no es SQL.
Cruzado con: `src/**` (`.rpc(` y `.from(`), `supabase/functions/{subir,archivo}`, `NUBE/recoger/index.ts`,
y el programa del PC (`NUBE/../pc/descargar.ps1` y la versión más nueva `instalar-0.6.7/descargar.ps1`).

## 1. Lo que sí se crea, y en qué archivo

Cuando un objeto se redefine en varios archivos, **la definición vigente es la última de la columna "vigente"** (por fecha del
archivo y por lo que dicen sus comentarios). Las demás están superadas y no hay que ejecutarlas después de la vigente.

### Esquemas y extensiones
| objeto | dónde |
|---|---|
| `create schema fyt` | **en ningún archivo** (HUECO) |
| extensiones `http`, `pg_cron`, `pg_net`, `supabase_vault` | **en ningún archivo** (HUECO). Las usa el código: `extensions.http(...)`, `cron.schedule`, `vault.decrypted_secrets` |

### Tablas
| tabla | archivo | notas |
|---|---|---|
| `fyt.activa` | NUBE/capa2.sql | + columnas `visto`, `fin_antes` (NUBE/obs_juego.sql); índice `activa_item` (supabase/web_historial_dia.sql); el índice `activa_pkey` se reindexa a diario (cron `fyt-reindex`) |
| `fyt.fuente`, `fyt.registro` | NUBE/capa2.sql | |
| `fyt.admin` | supabase/web_actividad.sql | siembra: inserta como admin al primer usuario de `auth.users` por fecha |
| `fyt.clave_addon` | supabase/web_fase2.sql | |
| `fyt.dia_horas`, `fyt.perfil_hora`, `fyt.perfil_dia`, `fyt.perfil_obs` | supabase/semana_y_perfil.sql | RLS activado, sin políticas |
| `fyt.perfil_precio` | supabase/perfil_precio.sql | |
| `fyt.fuentes_web` | supabase/web_fuentes.sql | |
| `fyt.lector` | supabase/web_lector.sql | RLS sin políticas |
| `fyt.limite` | supabase/web_existencias.sql | |
| `public.objeto` | supabase/web_fase1.sql | + `nombre_en`, `intento_en` (web_nombre_en.sql) |
| `public.resumen` | supabase/web_fase1.sql | |
| `public.orden` | supabase/web_fase2.sql | |
| `public.buzon` | supabase/web_buzon.sql | + `id identity` e índice `buzon_id` (web_tandas.sql); CHECK `buzon_tipo_check` redefinido en web_buzon_tipos.sql (vigente) |
| `public.buzon_oculto` | supabase/web_buzon.sql | |
| `public.inventario` | supabase/web_existencias.sql | |
| `public.receta_sabida` | supabase/web_recetas_sabidas.sql | |
| `public.habilidad` | supabase/web_habilidad.sql | + `nivel_pj` |
| `public.precio_juego`, `public.movimiento`, `public.vigilado` | supabase/web_mejoras.sql | |
| `public.nota_item` | supabase/web_nota_item.sql | |
| `public.vendedor_item` | supabase/web_vendedor.sql | |
| `public.tanda`, `public.buzon_tanda` | supabase/web_tandas.sql | |
| `public.obs_resumen`, `public.obs_libro_cab`, `public.obs_libro` | NUBE/obs_juego.sql | RLS activado, sin políticas, revoke a anon/authenticated |
| `public.subidas` | NUBE/obs_juego.sql | + `cuenta` (web_subidas_cuenta.sql) |

### Funciones
| función | archivos donde se define | vigente |
|---|---|---|
| `fyt.banda_lo(smallint)`, `fyt.banda_hi(smallint)` | NUBE/capa2.sql | capa2 |
| `fyt.procesar(smallint, char)` | NUBE/capa2.sql | capa2 |
| `fyt.lua(smallint, int)` | NUBE/capa4_lua.sql, supabase/fyt_lua_faltan.sql, supabase/fyt_lua_cuantiles.sql | **fyt_lua_cuantiles.sql** (incluye también lo de `faltan`) |
| `fyt.publicar_lua(smallint, boolean)` | NUBE/capa4_lua.sql | capa4_lua (**lleva la URL de la nube escrita dentro**) |
| `fyt.limpiar()` | NUBE/limpieza.sql, supabase/fyt_limpiar.sql | **fyt_limpiar.sql** (guarda 1 día de escaneos) |
| `fyt.lua_texto(text)` | supabase/ordenes_addon_lua.sql | |
| `fyt.rellenar_objetos(int)` | supabase/web_fase1.sql | |
| `fyt.rellenar_nombres_en(int)` | supabase/web_nombre_en.sql | |
| `fyt.refrescar_resumen(boolean)` | supabase/web_fase1.sql, supabase/semana_y_perfil.sql | **semana_y_perfil.sql** |
| `fyt.refrescar_fuentes()` | supabase/web_fuentes.sql | |
| `fyt.refrescar_precio_juego()` | supabase/web_mejoras.sql | |
| `fyt.compactar_dias(int, int)` | supabase/semana_y_perfil.sql, supabase/perfil_precio.sql | **perfil_precio.sql** |
| `fyt.sumar24(anyarray, anyarray)`, `fyt.acumular_perfil_precio(date)` | supabase/perfil_precio.sql | |
| `public.web_estado()` | supabase/web_fase1.sql | (permisos cambiados por web_cerrar_anon.sql) |
| `public.web_historial(int, int)` | supabase/web_fase1.sql, supabase/web_historial_dia.sql | **web_historial_dia.sql** |
| `public.web_perfil(int)` | supabase/semana_y_perfil.sql, supabase/perfil_precio.sql | **perfil_precio.sql** |
| `public.ordenes_addon(text)` | supabase/web_fase2.sql, supabase/ordenes_addon_lua.sql | **ordenes_addon_lua.sql** |
| `public.nueva_clave_addon()`, `public.estado_clave_addon()` | supabase/web_fase2.sql | |
| `public.usuario_de_clave(text)` | supabase/web_buzon.sql | |
| `public.cuenta_de_clave(text)` | supabase/web_subidas_cuenta.sql | |
| `public.web_actividad()` | supabase/web_actividad.sql, supabase/web_subidas_cuenta.sql | **web_subidas_cuenta.sql** (con `drop function` previo) |
| `public.web_soy_admin()` | supabase/web_actividad.sql | |
| `public.web_ocultar_pj(text)` | supabase/web_buzon.sql, supabase/web_existencias.sql | **web_existencias.sql** |
| `public.buzon_normalizar()` (trigger) | supabase/web_buzon.sql (2 veces), supabase/web_buzon_tipos.sql | **web_buzon_tipos.sql** |
| `public.buzon_filtrar_oculto()` (trigger) | supabase/web_buzon.sql | |
| `public.buzon_quitar_n1()` (trigger) | supabase/web_buzon_cantidad.sql | |
| `public.es_lector()` | supabase/web_lector.sql | |
| `public.fyt_aplicar_libros()` | NUBE/obs_juego.sql, supabase/fyt_aplicar_libros.sql | **fyt_aplicar_libros.sql** (versión rápida) |
| `public.objetos_del_juego(jsonb)` | supabase/objetos_del_juego.sql | |
| `public.web_refrescar_precios()`, `public.web_libro(int[])` | supabase/web_existencias.sql | |
| `public.web_fuentes()` | supabase/web_fuentes.sql | |
| `public.web_invitar(text)`, `public.web_cuentas()`, `public.web_quitar_cuenta(text)`, `public.web_chispas(smallint, int[])` | supabase/web_mejoras.sql | `web_invitar` inserta a mano en `auth.users` y `auth.identities` (depende de las columnas de GoTrue) |

### Vistas
Ninguna.

### Triggers
| trigger | tabla | archivo |
|---|---|---|
| `buzon_normalizar` (before insert) | public.buzon | supabase/web_buzon.sql (función vigente: web_buzon_tipos.sql) |
| `buzon_a_filtrar_oculto` (before insert) | public.buzon | supabase/web_buzon.sql |
| `buzon_quitar_n1` (after insert) | public.buzon | supabase/web_buzon_cantidad.sql |
| `inventario_filtrar_oculto` (before insert) | public.inventario | supabase/web_existencias.sql |
| `receta_sabida_filtrar_oculto` (before insert) | public.receta_sabida | supabase/web_recetas_sabidas.sql |

### Políticas RLS
| tabla | política (archivo) |
|---|---|
| objeto, resumen | `lectura`: web_fase1.sql (anon + authenticated); **vigente** web_cerrar_anon.sql (solo authenticated, y `revoke select ... from anon`) |
| precio_juego | `lectura` (web_mejoras.sql) |
| orden | `propias_leer/crear/cambiar/borrar` (web_fase2.sql) |
| buzon, buzon_oculto, inventario, movimiento, receta_sabida, tanda, buzon_tanda, vigilado, habilidad | `propios` (su archivo); habilidad además `lector` (web_habilidad.sql) |
| buzon, buzon_oculto, buzon_tanda, inventario, movimiento, orden, receta_sabida, tanda, vigilado | `lector` (bucle en web_lector.sql: solo afecta a las tablas que ya existan al ejecutarlo) |
| nota_item | `leer`, `escribir` (web_nota_item.sql) |
| vendedor_item | `leer`, `crear`, `cambiar`, `borrar` (web_vendedor.sql) |
| obs_*, subidas, fyt.dia_horas/perfil_*, fyt.lector | RLS activado y sin políticas: solo la service key |

### Índices
`activa_item` (fyt.activa), `buzon_id` (único) y `buzon_usuario_t` (buzon), `movimiento_usuario`, `orden_usuario`, `tanda_usuario`,
`obs_libro_aid`, `obs_libro_cab_t`, `obs_resumen_item`. Las claves primarias están en cada `create table`.

### Tareas de cron creadas en archivos
| nombre | horario | archivo |
|---|---|---|
| `fyt-limpiar` | `40 4 * * *` → `select fyt.limpiar()` | NUBE/limpieza.sql |
| `fyt-objetos` | `35 * * * *` → `fyt.rellenar_objetos(150)` y `fyt.rellenar_nombres_en(150)` | supabase/cron_mantenimiento.sql |
| `fyt-reindex` | `50 4 * * *` → `reindex index fyt.activa_pkey` | supabase/cron_mantenimiento.sql |

### Datos semilla
`insert into fyt.admin select id from auth.users order by created_at limit 1` (web_actividad.sql) y `select fyt.limpiar()` (limpieza.sql). Nada más.

### Orden de ejecución (el de `crear_de_cero.sh`, **comprobado** contra una base real recién creada)
Los `.sql` de `NUBE/` están copiados en `local/esquema/nube/` (el repo es autosuficiente). Cada archivo se aplica con `psql -v ON_ERROR_STOP=1`.
1. `esquema/00_extensiones_y_buckets.sql`, `esquema/secretos_vault.sql` (secretos de Vault desde variables de entorno).
2. `esquema/huecos_inferidos.sql` (**deducido**: `fyt`, `fyt.cache`, `public.hora`, `public.dia`, `fyt.token()`).
3. `nube/capa2.sql`, `nube/obs_juego.sql`.
4. `web_fase1.sql`, `web_fase2.sql`, `web_cerrar_anon.sql`.
5. `web_buzon.sql`, `web_buzon_tipos.sql`, `web_buzon_cantidad.sql`, `web_existencias.sql`.
6. `esquema/reaplicar_antes.sql` (solo al repetir: borra `web_actividad()`), `web_actividad.sql`, `web_subidas_cuenta.sql`, `web_mejoras.sql`, `web_fuentes.sql`, `web_nombre_en.sql`, `web_nota_item.sql`, `web_vendedor.sql`, `web_tandas.sql`, `web_recetas_sabidas.sql`.
7. `web_lector.sql`, `web_habilidad.sql`.
8. `semana_y_perfil.sql`, `perfil_precio.sql`, `web_historial_dia.sql`, `objetos_del_juego.sql`, `ordenes_addon_lua.sql`, `fyt_aplicar_libros.sql`.
9. `nube/capa4_lua.sql` (con la URL local), `fyt_lua_cuantiles.sql`.
10. `nube/limpieza.sql` y **después** `fyt_limpiar.sql` (si fuera al revés, `limpieza.sql` pisaría la versión nueva de `fyt.limpiar`), `cron_mantenimiento.sql`.
11. `esquema/cron_inferido.sql` (cron de recogida, ahora activo), `esquema/crear_admin.sql` (usuario administrador).

El orden deducido de antes (secciones 3 a 8) resultó correcto tal cual. Único cambio de orden: `limpieza.sql` antes que `fyt_limpiar.sql`.

## 2. HUECOS: objetos que el código usa y no se crean en ningún archivo

Ordenados por gravedad. "Evidencia" = dónde se usa.

| # | objeto | evidencia | qué se sabe | gravedad sin copia de la nube |
|---|---|---|---|---|
| 1 | tabla **`public.hora`** | `fyt.procesar` (insert), `refrescar_resumen`, `fyt.lua`, `web_historial`, `compactar_dias`, `web_chispas`... (42 referencias) | columnas y orden salen del insert de capa2.sql; tipos de `web_historial`; clave `(casa, tipo, item, t)` por `on conflict` y por un comentario. **Faltan: índices secundarios, particiones si las hubiera, RLS/permisos reales.** | **Crítico.** Es el histórico de todo (días con datos). Sin copia se pierde. |
| 2 | tabla **`public.dia`** | `compactar_dias` (insert posicional), `web_historial`, `fyt.lua`, `refrescar_resumen` | orden de columnas por el `insert ... select` de compactar_dias; nombres por web_historial_dia.sql (`listadas_media`, `ofertas_media`, `p25_media`, `mediana_media`, `profundidad_media`, `precio_min`, `of_vend`). **No se sabe el nombre de la columna 18** (media de venta por unidad; aquí `venta_media`). | **Crítico** (histórico diario, hasta 365 días). |
| 3 | tabla **`fyt.cache`** | `refrescar_resumen`, `web_estado`, `publicar_lua`, `fyt.token()` (`insert into fyt.cache values ('resumen_web', null, tf)`) | 3 columnas: clave, algo nullable (valor), `expira timestamptz`; clave única. Claves usadas: `resumen_web`, `token`, `lua_113`, `lua_116`. | Alto, pero es caché: se regenera. |
| 4 | función **`fyt.token()`** | `fyt.procesar`, `fyt.rellenar_objetos`, `fyt.rellenar_nombres_en` | devuelve el token OAuth de Blizzard (text) y lo cachea en `fyt.cache('token')`. **No se sabe de dónde saca el client id/secret** (probablemente Vault). | **Crítico:** sin ella no baja ni una foto de subastas. |
| 5 | esquema **`fyt`** (`create schema`) y sus permisos | todo el SQL `fyt.*` | solo el nombre | Medio (trivial de crear; ojo con los `grant usage`). |
| 6 | **tareas de cron** de recogida | `fyt.procesar` (el comentario de `recoger/index.ts` dice que pg_cron llama cada 10 minutos por fuente, escalonadas), `fyt.publicar_lua`, `fyt.refrescar_resumen` (comentario "cron fyt-resumen" en web_fuentes.sql), `fyt.compactar_dias` (README: diaria), llamadas a la Edge Function `recoger` por `net.http_post` | solo se sabe que existen y que son cada ~10 min (o diaria). Nombres y horarios exactos **no están**. Solo hay `fyt-limpiar`, `fyt-objetos`, `fyt-reindex`. | **Crítico:** sin ellas no hay recogida. `cron_inferido.sql` propone horarios. |
| 7 | **secretos de Vault** | `fyt.publicar_lua`: `vault.decrypted_secrets where name = 'service_role'`; probablemente también credenciales de Blizzard y `CLAVE_CRON` para el cron de `recoger` | solo se conoce el nombre `service_role`; los demás nombres son desconocidos | Alto. Los valores nunca estarán en archivos. |
| 8 | **extensiones** `http`, `pg_cron`, `pg_net`, `supabase_vault` | `extensions.http*`, `cron.*`, `net.*`, `vault.*` | las crea `esquema/00_extensiones_y_buckets.sql` | Resuelto aquí. |
| 9 | **URL de la nube escrita en funciones** | `fyt.publicar_lua` (capa4_lua.sql): `https://epudjyptckzvhganqtsx.supabase.co/storage/v1/object/datos/` | tras restaurar hay que cambiarla por `http://api-gw:8000`; lo hace `restaurar_de_la_nube.ps1` (paso 5/7) | Alto: sin cambio, publicar `113.lua` y `116.lua` iría a la nube. |
| 10 | **buckets** `estado` (privado) y `datos` (público) | funciones `recoger`, `archivo`; `fyt.publicar_lua`; `descargar.ps1` baja `.../object/public/datos/113.lua` y `116.lua` | nombres y visibilidad (por el código y web_cerrar_anon.sql). **No se sabe**: límite de tamaño ni tipos MIME permitidos | Medio. `00_extensiones_y_buckets.sql` los crea con valores por defecto. |
| 11 | **permisos por defecto y ajustes de roles** | `fyt_aplicar_libros.sql` dice "el rol de la API corta a los 8 s" (`statement_timeout` de `authenticated`); web_historial_dia.sql habla de la instancia "nano" | no hay `alter role ... set statement_timeout` ni `alter database` en archivos | Bajo-medio. La imagen local trae los valores estándar de Supabase. |
| 12 | **configuración de Auth** (SMTP, URL del sitio, lista de redirecciones, registro desactivado) | `Entrar.tsx` usa `shouldCreateUser: false`; `web_invitar` crea usuarios a mano | no está en SQL (es configuración del proyecto Supabase) | Resuelto aquí en `.env`. |
| 13 | **secretos de las Edge Functions** | `Deno.env.get` en subir/archivo/recoger | solo los nombres; ver `LEEME.md` | Los valores no se pueden recuperar de la nube sin acceso: se generan nuevos y se ponen en `config.txt` del PC. |
| 14 | **datos**: usuarios (`auth.users`), `public.objeto`, `fyt.activa`, `public.buzon`, `public.orden`, `fyt.clave_addon`... | | todo dato | Solo vienen de una copia de la nube. `objeto` se vuelve a rellenar solo desde Blizzard (cron `fyt-objetos`); `fyt.activa` se rehace en 1-2 horas; `resumen` se rehace. **No se rehacen**: `hora`, `dia`, `fyt.perfil_*` (perfil acumulado), `buzon`, `orden`, `inventario`, `habilidad`, `tanda`, `vigilado`, `nota_item`, `fyt.clave_addon` (claves del addon de cada usuario), `fyt.admin`. |

### Lo que NO falta (comprobado)
- Todas las `.rpc(...)` de `src/` existen en archivos: `estado_clave_addon`, `nueva_clave_addon`, `web_actividad`, `web_chispas`, `web_cuentas`,
  `web_estado`, `web_fuentes`, `web_historial`, `web_invitar`, `web_libro`, `web_ocultar_pj`, `web_perfil`, `web_quitar_cuenta`,
  `web_refrescar_precios`, `web_soy_admin`.
- Todas las `.from(...)` de `src/` (`buzon`, `habilidad`, `inventario`, `orden`, `receta_sabida`, `tanda`, `vigilado`) y las tablas
  que lee `cargarTabla` (`resumen`, `objeto`, `vendedor_item`, `precio_juego`) existen en archivos.
- Las Edge Functions llaman a: `rest/v1/{buzon, inventario, receta_sabida, habilidad, vendedor_item, obs_libro_cab, obs_libro,
  obs_resumen, subidas}`, y `rpc/{usuario_de_clave, cuenta_de_clave, objetos_del_juego, fyt_aplicar_libros}`: todo existe en archivos.
- El programa del PC (`descargar.ps1`) llama a `rpc/ordenes_addon`, `functions/v1/subir`, `functions/v1/archivo` y baja
  `storage/v1/object/public/datos/{113,116}.lua`: las funciones y el RPC existen; los `.lua` los genera `fyt.publicar_lua` (HUECO 6, 7, 10).
- Tablas que existen pero la web actual ya no lee (apuntes a mano retirados): `movimiento`, `nota_item`, `buzon_tanda`. Se crean igualmente.

## 3. Cómo leer esto para decidir
- **Con copia de la nube** (el camino recomendado): `restaurar_de_la_nube.ps1` trae `hora`, `dia`, `fyt.cache`, `fyt.token()`, los cron y los secretos de Vault. Los HUECOS 1-7, 9 y 11 dejan de importar, salvo comprobar el 7 (secretos) y que `fyt.token()` encuentre las credenciales de Blizzard.
- **Sin copia**: se puede levantar un sistema que funcione para el futuro (huecos_inferidos.sql + los 28 archivos + cron_inferido.sql + crear secretos de Blizzard en Vault), pero **sin histórico** (`hora`, `dia`, perfiles, buzón, órdenes, usuarios) y con `public.hora`, `public.dia` y `fyt.token()` como suposiciones sin verificar.

## 4. Lo confirmado y lo que sigue siendo deducido (tras crear la base de cero en Docker)

**Confirmado (probado en marcha, Postgres 17.6 de Supabase, GoTrue 2.199, PostgREST 14):**
- Los 28 `supabase/*.sql` y los 4 de `nube/` se aplican sin error sobre base vacía, en el orden de arriba, y se pueden volver a aplicar (único conflicto: `web_actividad()` cambia su tipo de retorno; resuelto con `reaplicar_antes.sql`).
- Todas las `.rpc(...)` y `.from(...)` de `src/` existen y responden con la sesión de un administrador; `anon` queda sin acceso a `resumen`, `hora` y a las RPC de administrador.
- Las Edge Functions `subir` (con clave común y con clave personal: buzón, inventario) y `archivo` funcionan; `fyt.publicar_lua` sube `113.lua` al bucket `datos` por la pasarela local con la clave de Vault.
- `public.hora`, `public.dia`, `fyt.activa` y `fyt.cache` **sirven para el código existente**: con un Blizzard simulado, `fyt.procesar` (3 fotos, ventas detectadas), `refrescar_resumen`, `fyt.lua`, `compactar_dias` (el `insert ... select` posicional de `public.dia` encaja en tipos y orden) y `web_historial` se ejecutan sin error. Esto confirma el *orden y los tipos* de columnas, no los nombres que no se usan en ningún SQL.
- `web_invitar`/`crear_admin`: el insert a mano en `auth.users` + `auth.identities` funciona con esta versión de GoTrue y el enlace mágico canjea sesión.
- Cambios necesarios que salieron al probar: GoTrue no puede autenticarse por SMTP sin cifrado (`unencrypted connection`) -> `SMTP_USER`/`SMTP_PASS` vacíos; el compose monta `../supabase` en `/supabase`.

**Sigue siendo deducido (INFERIDO) y su riesgo:**
| qué | riesgo |
|---|---|
| `fyt.token()` completa: URL `oauth.battle.net/token`, Basic con id:secreto, nombres de Vault `blizzard_client_id`/`blizzard_client_secret`, caché de `expires_in - 900` s | **Medio.** Es lo único que no se pudo probar (sin red hacia Blizzard ni credenciales). El formato estándar OAuth client-credentials de Blizzard es conocido, pero el primer arranque real puede mostrar un error distinto. Se ve en `select * from cron.job_run_details order by start_time desc` y `fyt.registro` |
| Nombre de la columna 18 de `public.dia` (`venta_media`) y los **índices secundarios**, particiones y permisos finos de `public.hora`/`public.dia` | Bajo para los datos; **medio para el rendimiento**: sin los índices que hubiera en la nube, las consultas de `web_historial` sobre mucho histórico pueden ir más lentas. Solo la clave primaria está |
| Nombres y horarios de los cron de recogida; `compactar_dias(3, 30)` (la función por defecto es 8 y 365) | Bajo. Cambia `cron_inferido.sql` y repite `crear_de_cero`. Con 30 días diarios se pierde histórico diario más antiguo que en la nube (era hasta 365) |
| Rendimiento de `fyt.procesar` con una foto real (~170 000 subastas) y `work_mem` del contenedor | Medio: en la nube se ajustó a mano (comentarios en `capa2.sql`). `shared_buffers` se fija en `.env` (`PG_SHARED_BUFFERS`) |
| Buckets `estado`/`datos` con valores por defecto (sin límite de tamaño ni tipos MIME) | Bajo |
| `statement_timeout` de `authenticated` (la nube lo tenía en 8 s según un comentario) | Bajo: la imagen local trae el estándar de Supabase |
