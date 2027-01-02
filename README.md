# Forever Yoshi Trader

Herramientas para ganar oro en las subastas de WoW Forever, en dos casas: **113 Horda** (comisión 5 %) y
**116 Aguasnegras / goblin** (comisión 15 %). Son tres piezas que trabajan juntas:

- **La web** (este repositorio): análisis, planes de fabricación, órdenes y resultados. Se sirve desde tu PC con Docker (`http://localhost:4173/ForeverYoshiTraderClient/`), detrás de login. Tras actualizar el repo en el PC: `docker compose up -d --build web` en `local/`.
- **La nube** (Supabase): recoge cada hora las subastas de Blizzard y guarda lo que sube el addon. Ver `docs/datos.md`.
- **El addon ForeverYoshiTrader** y el **script del PC** (`descargar.ps1`): ejecutan en el juego lo que planeas en la web y suben lo que ves en el juego.

La web y el addon están en español e inglés.

## Funciones

### Tablas
- **Tablas ordenables:** en escritorio, clicando la cabecera de una columna se ordena la tabla (1.º clic: números de mayor a menor, texto de A a Z; 2.º clic invierte; flecha ▲/▼ en la activa; accesible con teclado). Al abrir la pantalla siempre vuelve al orden por defecto: no se recuerda la elección. En móvil, el selector "Ordenar por" comparte ese mismo estado.

### Mercado y precios
- **Aviso de fuente parada:** bajo la cabecera sale un aviso rojo cuando alguna fuente de la API (cada casa, por separado apilables y objetos sueltos) lleva más de 3 horas sin foto nueva, con cuánto lleva cada una. Distingue entre que no entre nada (PC o Docker apagados) y que una sola fuente esté atascada mientras el resto parece al día.
- **Inicio:** resumen del día, la mejor poción para hoy ordenada por beneficio total, favoritos y minigráficos de 24 h.
- **Mercado:** todos los objetos de las dos casas, con precio mínimo, p25, mediana, unidades en venta y ventas al día. En móvil se ve como tarjetas.
- **Página de cada objeto:**
  - Veredicto en una frase, si está caro o barato y cuánto aguanta el mercado.
  - Historial horario y diario con gráfico de 30 días por casa: precio mínimo, mediana y habitual de las ofertas, y los precios a los que se ha vendido de verdad (venta mínima, precio de venta de cada hora y venta habitual). Chips para encender/apagar cada serie (se recuerda en el navegador). Cada casa muestra además venta mínima y mediana de 24 h y venta habitual (mediana ponderada por unidades de los precios medios de venta, 7 días o 30 si hay menos de 20 unidades; `src/preciosVenta.ts`).
  - Mejor hora y mejor día de la semana para vender, con el perfil acumulado, y en la misma tarjeta la hora más barata para comprar en cada casa.
  - Precio y oferta por hora del día (horario de Madrid): cuánto más barato o caro que la media del día está cada hora, la hora más barata para comprar (verde) y la más cara para vender (ámbar, solo entre horas con ventas suficientes), con el precio reciente en oro, una frase por casa y aviso si hay menos de 7 días de datos.
  - Avisos de competencia.
  - Libro de ofertas en directo.
  - **Precio objetivo para vender**, por casa: en vez de "el más barato −1c", tres precios basados en a qué precio se ha vendido de verdad cada hora en las últimas 48 h (precio medio de venta por hora, cuartiles): rápido (el menor entre el hueco del libro de ofertas para ~2 h y el precio típico), equilibrado (precio típico, mediana) y paciente (cuartil alto), nunca por encima del mayor precio vendido en las últimas 12 h. Sin historial suficiente (menos de 6 horas con ventas) solo mira el libro y lo avisa. Para cada uno: en qué % de las horas el mercado pagó ese precio o más, unidades por delante, probabilidad aproximada de vender en las 24 h de la subasta (la menor entre la del historial y la del libro), extra por unidad frente al −1c y neto esperado tras comisión y fianza estimada (~20 % del precio de vendedor). Marca el recomendado, avisa si el −1c ya es lo correcto (libro sin huecos) o si el libro tiene más de 70 minutos, y permite indicar cuántas unidades vas a vender. Fórmulas en `src/precioObjetivo.ts`, idénticas a las del addon.
  - **Tus operaciones con este objeto** (tras el veredicto, solo con sesión): lo que has comprado y vendido de él, sacado del buzón que sube el addon (consulta propia filtrada por objeto, sin el límite de la carga general). Frase resumen (comprado a X de media, vendido a Y, neto), beneficio ya consolidado y margen, lo que te queda sin vender y su coste, compras y ventas por casa y a vendedor, comisiones, depósitos perdidos, última compra y venta, comparación con el precio mínimo actual de cada casa (cuánto ganarías o perderías por unidad tras comisión) y lista plegable de las últimas 20 operaciones. **Lo fabricado y vendido sin comprarlo** (ej. Cured Rugged Hide): la tarjeta dice "No lo compraste: lo fabricaste" y enseña lo que lleva cada fabricación; el coste sale de la receta con cada material a tu precio medio de compra del buzón y, si no lo compraste, al más barato de ahora (mercado o vendedor; sin precio, ese producto queda fuera del beneficio). **En un material que compraste**, lo que se gastó en esas fabricaciones (exceso vendido × cantidad del material / cantidad de la receta) se enseña ("N se fueron en fabricar X, vendidas con beneficio Y") y se resta de lo sin vender y del coste inmovilizado; el beneficio del material cuenta solo sus ventas directas y el de la fabricación va en el producto, sin doble conteo. Para eso la tarjeta carga también el buzón de los materiales de las recetas que producen el objeto y de los productos de las recetas que lo usan (con sus materiales; hasta 400 objetos). Un nivel de cadena más: lo que otras fabricaciones gastaron de un material por encima de lo que compraste se trata como fabricado con su receta. Las ventas de cantidad dudosa no generan consumo. Sin operaciones: "Aún no has comprado ni vendido este objeto". Cálculo en `src/misOperaciones.ts` y `src/costeSinCompra.ts`.
  - Coste de fabricarlo con recetas de todas las profesiones.
  - Frase automática "para qué se compra", calculada con las recetas y las ventas.
- **Precios al minuto** desde el libro de ofertas actual, y **fuentes de datos** por casa en la cabecera.
- **Vigilados:** objetos con alerta de precio.

### Fabricar
- **Fabricar:**
  - Qué compensa fabricar.
  - Cada material se compra donde sale más barato: vendedor, Horda o Aguasnegras, con el correo incluido.
  - Los precios se calculan recorriendo el libro de ofertas real y llevan un precio máximo de compra.
  - Cada receta lleva una frase en lenguaje llano: qué materiales comprar, a qué precio y dónde, qué fabricar, dónde venderlo y el beneficio neto (y margen) por unidad.
  - Cuenta tus existencias, las recetas aprendidas por cada personaje y la cadena de fabricación (intermedios). Todo sale del juego: no se marca nada a mano.
  - Tiene un plan fijado por pasos: comprar, fabricar y vender.
  - El modo "Dar salida a lo que tengo" te dice qué hacer con lo que ya tienes (solo las existencias detectadas por el addon).
- **Qué receta aprender:** lo que ganarías con las recetas que aún no sabes (según el juego), lo que cuesta aprenderla y en cuántos días se paga sola.
- **Las 12 profesiones del addon** (Alquimia, Peletería, Cocina, Primeros auxilios, Herrería, Sastrería, Ingeniería, Encantamiento, Minería, Herboristería, Desuello y Pesca): un selector desplegable en Fabricar; eliges profesión y personaje; la web lee su nivel y sus recetas aprendidas del juego (por defecto, el de mayor nivel). Si aún no hay lectura, avisa de abrir la ventana de la profesión en el juego (Beneficio usa nivel 300; Subir no se muestra).
  - **Subir:** con un nivel objetivo, el camino más barato nivel a nivel, agrupado en tramos, con la lista de la compra. Solo cuenta vender en subasta lo que el mercado absorbe en los días que indiques (el resto, al vendedor); sin transmutaciones. Las recetas que faltan y se aprenden en un instructor normal entran siempre (con su coste, marcadas "aprender en el instructor"); las de patrón (vendedor, subasta o drop) solo con la casilla "Incluir también patrones".
  - **Siguiente rango de profesión:** cuando tu habilidad llega al siguiente rango (Oficial, Experto, Artesano), un aviso dice cuál es, cuánto cuesta y dónde aprenderlo: nombre del instructor, sitio y zona, más los otros instructores en un desplegable. Si falta nivel de personaje, lo dice ("Requiere nivel N (tienes M)"). Si el nivel objetivo pasa del tope, el aviso explica por qué. En Beneficio también sale cuando ya estás al tope. Datos de instructores: `src/rangos.json` (CMaNGOS classic-db). Las 8 profesiones nuevas llevan rangos de instructor de la Horda, salvo lo que no enseña un instructor: **Pesca** no tiene Experto (225) de instructor, se aprende con el libro "Expert Fishing - The Bass and You" de un vendedor, y **Encantamiento** no tiene Artesano (300) de instructor, lo enseña Annora dentro de Uldaman; en esos dos casos el aviso lo dice en vez de saltar al siguiente rango (`rangoSinInstructor` en `src/rangos.ts`). Cocina solo avisa del rango Oficial (150, instructores de cocina de la Horda); Experto (libro "Expert Cookbook" de vendedor) y Artesano (misión) no se aprenden de instructor y no tienen aviso. Primeros auxilios solo avisa del rango Oficial (150, instructores de primeros auxilios de la Horda; en CMaNGOS no exige nivel de personaje); Experto (libro "Expert First Aid - Under Wraps" de vendedor) y Artesano (misión "Triage") no se aprenden de instructor y no tienen aviso.
  - **Beneficio:** las recetas rentables y el plan de hoy.
  - **Transmutaciones (cooldown diario):** tarjeta fija en Alquimia que compara el beneficio por cooldown de cada transmutación (todas comparten cooldown; se identifican por el campo `transmutacion` de `alquimia.json`) con los mismos costes, comisión y casa de venta que la tabla de Beneficio. Marca cuáles sabe el personaje, avisa de la mejor (si no la sabes, cuánto más deja que la mejor que sabes y en cuántos cooldowns se amortiza la receta) y dice si hay empate (menos de un 3 %). Las de sin precio van al final; en móvil se ven como tarjetas.

### Oportunidades
- Compra sugerida, gangas y arbitraje Horda ↔ Aguasnegras, con unidades al 25 % prudente de las ventas.
- Comprar al vendedor y revender: solo objetos que el addon ha visto al abrir un vendedor en el juego, más los materiales de las recetas.
- Fabricar con todas las profesiones.
- Vaivén: objetos cuyo precio baja y vuelve a subir de forma repetida dentro de la misma casa, para comprar abajo y vender arriba. Precio bajo y alto = percentiles 20 y 80 del precio barato diario (media del cuartil barato de las ofertas, para que una oferta suelta a precio raro no cuente) de 21 días; un ciclo es pasar del cuarto inferior al superior de ese recorrido (mínimo 2 ciclos y alto ≥ bajo × 1,25). Muestra la evolución, si ahora toca comprar, esperar o vender, y el neto tras la comisión de la casa, calculado con el precio al que se vendió de verdad en los días altos (no con el precio anunciado, y como mucho el precio alto); solo salen objetos que en días altos se vendieron por encima del precio bajo más la comisión. Filtros por casa, ventas/día, margen y solo los que están para comprar; botón para dejar una orden de compra al precio bajo.

### Órdenes (web → juego)
- Órdenes de compra y venta con salvaguardas: precio máximo, cantidad y aviso de dato viejo.
- El addon las muestra en el juego como "lo que toca hoy" y lleva la cuenta de lo hecho.
- La web calcula las unidades hechas de cada orden con el buzón (compras o ventas del objeto desde que se creó, dentro del precio límite) y la cierra sola al llegar a la cantidad; no hay que apuntar nada.
- Se conecta con una clave personal del addon.

### Resultados
- Balance a partir del buzón y de los vendedores:
  - ingresado y gastado;
  - comisiones;
  - depósitos perdidos estimados;
  - balance por día en hora de Madrid.
- Ganancia por objeto (mismo periodo y personaje que el balance): para cada objeto vendido en subasta (no las ventas al vendedor), unidades, ingresado, coste por unidad, invertido, ganancia, ganancia por unidad y rendimiento (ganancia / invertido) para centrarse en lo que más da por oro invertido:
  - el coste por unidad sale de tus compras del objeto (media ponderada de todo el historial); si no lo compraste y se fabrica (cualquiera de las 12 profesiones), del coste de los materiales (a tu precio de compra, o al más barato del mercado o del vendedor ahora); si no, es botín con coste 0;
  - se suman los depósitos perdidos del objeto; el botín no tiene inversión (∞) y va después de los demás; si a un material no se le conoce precio, el objeto queda sin coste y no cuenta en el total;
  - el origen del coste explica en su tooltip de dónde sale cada precio (tu compra, mercado ahora, vendedor); orden por columnas, resumen con invertido, ganancia y rendimiento total, y tarjetas en móvil.
- **Mis operaciones por objeto** (debajo de la ganancia por objeto, mismo periodo, personaje y buscador): cruza compras y ventas de cada objeto, todo a partir del buzón, sin introducir nada a mano. Columnas ordenables (y tarjetas en móvil): compradas, compra media, vendidas, venta media neta, beneficio consolidado, margen, **usadas en fabricar**, sin vender, coste inmovilizado y última operación, con fila de totales (sin contar dos veces el coste: lo comprado y gastado en fabricar va en el beneficio del producto fabricado, no en el del material, y no cuenta como inmovilizado; pasa el ratón por la cifra para ver qué productos se fabricaron); clic en la fila abre la página del objeto.
  - Beneficio consolidado: solo de unidades ya vendidas (subasta y vendedor) = ingresado neto - coste medio ponderado de tus compras (todo el historial, subasta y vendedor) x unidades vendidas - depósitos perdidos. Margen = beneficio / (coste de lo vendido + depósitos).
  - Si vendiste más de lo que compraste, el exceso se valora como fabricado (materiales) o botín (0), igual que la ganancia por objeto; si no se puede valorar, queda fuera del beneficio y se marca con "?".
  - Sin vender = compradas - vendidas en todo el historial (estimación: puede que lo hayas gastado fabricando), y su coste inmovilizado a tu coste medio.
  - Las ventas antiguas de 1 unidad de objetos en montones (addon anterior a 0.10.22) se apartan como en la ganancia por objeto (`*`, `?`, aviso y fuera de los totales).
  - Diferencia con "Ganancia por objeto": esa valora también lo fabricado o de botín y solo mira las ventas del periodo; esta parte de tus compras reales.
- Tandas de fabricación: lo previsto frente a lo real; se crean al fijar un plan y las operaciones se asignan solas.
- Ocultar personajes.
- Cada personaje se distingue por nombre y apellido, también si dos se llaman igual.
- Buscador de objetos (nombre en español o inglés, sin tildes) que filtra la tabla por objeto y la de ganancia por objeto, con sus totales.
- Ganancia por objeto: casilla "Ocultar" en cada fila (se recuerda en el navegador; los ocultos no cuentan en el total) y "Mostrar ocultos" encima de la tabla para recuperarlos.
- Balance diario en quesitos (hora de Madrid), con selector de día (hoy por defecto, 14 días atrás, últimos 7 o 30 días):
  - Ingresos: ventas en subasta, ventas a vendedor, oro de botín y oro de misiones.
  - Gastos: compras en subasta, compras a vendedor, depósitos perdidos, reparaciones y entrenador.
  - Conseguido sin pagar: drops y recolecta valorados al mejor precio neto actual (o el del vendedor); lo que no tiene precio se cuenta aparte en unidades. No entra en el balance de caja. Incluye los 5 objetos de más valor.
  - El balance total y las barras por día incluyen oro de botín, misiones, reparaciones y entrenador.

### Cuentas y acceso
- Todo detrás de login por enlace mágico, sin registro abierto: se entra por invitación.
- Cuentas y Actividad (quién sube datos), solo para el administrador.
- Una cuenta lectora para revisar los datos.

### Addon en el juego (ForeverYoshiTrader)
- **Ventana principal:**
  - Vistas de objetos y de recetas.
  - Filtro por profesión: las 12 (también Herrería, Sastrería, Ingeniería, Encantamiento, Minería, Herboristería, Desuello y Pesca, con `Secciones/<Profesión>.lua`); en el addon 0.10.33. Antes: Alquimia, Peletería, Cocina y Primeros auxilios (secciones `Secciones/Cocina.lua`, 125 recetas, y `Secciones/PrimerosAuxilios.lua`, 31 recetas; productos de tipo consumible como Alquimia).
  - Escaneo detallado que sigue ese filtro.
  - Lista para Auctionator.
- **Oportunidades:** compra sugerida, gangas, arbitraje, inventario y una pestaña por profesión.
  - **Subir:** recetas por coste por punto y nivel objetivo con plan por tramos y lista "Trader subir".
  - **Explotar:** recetas por oro al día con la profesión al máximo.
  - Selector de profesión y de personaje.
  - **Siguiente rango de profesión:** en Subir, un cuadro arriba dice si ya puedes aprender el siguiente rango (o qué nivel te falta), con instructor, zona y coordenadas, un botón "Marcar en el mapa" que pone la marca y la flecha de seguimiento, y un tooltip con todos los instructores.
- **Planificador** por receta con fases: plan, compra, producción y venta.
- **Órdenes** de la web, con lo que falta de cada una.
- **Lo que captura:**
  - Escaneos de subasta: total, detallado y de Auctionator.
  - Buzón: ventas (con su cantidad desde 0.10.22; las antiguas guardadas con 1 se corrigen al releer el correo, y si no, la web las aparta de la ganancia por objeto: se calcula con las ventas fiables y, si no hay ninguna, el objeto sale en la lista con ⚠ y "?" pero fuera del total), compras, caducadas y canceladas.
  - Ventas y compras a vendedores.
  - La cantidad de cada venta es la que da el correo (addon 0.10.22 o posterior). La nube ya no la deduce del depósito, salvo en correos anteriores al 30-11-2026: el depósito también depende de la duración y una unidad a muchas horas salía como 3 (`supabase/reparar_cantidad_inferida.sql`; `herramientas/cantidades_del_addon.py` genera el SQL que pone en la base la cantidad real de cada venta según el historial del addon).
  - Existencias: bolsas, banco y correo.
  - Recetas aprendidas y nivel de profesión de cada personaje (con su nivel de personaje).
  - Datos de objetos nuevos de Forever.
- **Aviso de rango de profesión** en el chat (una vez por personaje y rango): "ya puedes aprender Peletería Artesano (tope 300)…" con instructor y coordenadas; si falta nivel, avisa una vez y otra al llegar a él. El addon aprende la posición real del instructor al abrir su ventana y la prefiere a la calculada. Datos en `Rangos.lua`, generado con `herramientas/rangos_lua.mjs`.
- **Cooldowns de profesión:** transmutaciones de Alquimia (arcanita y demás), salero de Peletería y tela lunar, de cada personaje. Aviso en el chat (y en el centro de la pantalla, desactivable en Ajustes) cuando están listos, resumen al entrar y lista en el tooltip del botón del minimapa.
- **Precio objetivo para vender** (0.10.2x): panel por casa con precio rápido, equilibrado y paciente, con las mismas fórmulas que la web; aprende de tus propias subastas publicadas.
- **Coste de lo que tienes** (0.10.31, `Costes.lua`): coste medio de las existencias (compras en subasta por el buzón, compras a vendedores, sesiones de farmeo, fabricado = coste de materiales; sin dato, precio de mercado) y precio de equilibrio por casa (Horda y goblin, con fianza, comisión y correo). Se ve en la descripción del objeto (desactivable), en Inventario y en el panel de precio objetivo.
- **Farmeo automático** (0.10.31, `Farmeo.lua`): las sesiones se abren solas al recolectar o saquear fuera de mazmorras y se cierran tras N minutos sin botín (5 por defecto; se descartan las de menos de 3 botines o 2 minutos). El tiempo se valora con el ajuste "oro por hora" (2 g por defecto desde 0.10.32; al cambiarlo se recalculan las sesiones guardadas) y se reparte por valor de mercado. Pestaña "Farmeo" en Oportunidades: oro por hora de cada material y zona, y si compensa comprar o farmear.
- **Encantamientos como servicios** (0.10.33): los que no dan objeto salen con su nombre y el coste de materiales, sin venta, y cuentan en Subir. No se escanean ni se suben a la nube.
- **Existencias de todos tus personajes con AltStable** (0.10.34): lo que tienes entre todos tus personajes (bolsas, banco, correo y subastas activas) se lee de AltStable y su inventario (AltStableWarband). Si no está, de las fotos de existencias del propio Trader; y si sigue instalado DataStore, de él. Solo cuentan tus personajes, no los de amigos sincronizados.
- **Personajes con nombre y apellido** (0.10.36): dos personajes con el mismo nombre y distinto apellido se tratan como dos (recetas, niveles, cooldowns, existencias, balance y operaciones). Se muestra solo el nombre, y con apellido si se repite. Lo ya guardado pasa solo a la clave nueva; en la nube, con `supabase/web_nombre_apellido.sql`.
- **Menús desplegables** en los selectores (clic derecho sigue pasando al siguiente).
- Ajustes en una ventana del juego, sin comandos.
- Registro de diagnóstico.

### Nube y PC
- Recogida horaria de las subastas de Blizzard, con resumen cada 10 min y compactación diaria a los 3 días.
- El bruto se archiva 15 días en Storage (nube caché), y el PC lo descarga y lo guarda sin límite.
- El script del PC sube lo que captura el addon y baja las órdenes y los precios para el juego.
- Programa del PC en `pc/` (`descargar.ps1` 0.7.0, tarea programada, `config.ejemplo.txt`; se instala con `instalar_programa_pc.bat`): lee URL y claves del `local\.env` del Docker, sin nada escrito a mano. Ver `pc/LEEME.md`.
- Perfil acumulado de precio y oferta relativos por hora del día (`fyt.perfil_precio`), que `fyt.compactar_dias` rellena cada día con los días que compacta y la web lee en `web_perfil`.
- Mantenimiento: rellenar objetos cada hora y reindexado diario.
- Base de datos local en tu PC con Docker (Supabase autoalojado, enlace mágico por Mailpit, copias de seguridad). **Se crea de cero** con `local/iniciar.ps1` + `local/crear_de_cero.ps1 -Email ...` (tablas, funciones, cron de recogida, secretos de Vault y usuario administrador, a partir de los `.sql` del repo; sin histórico); restaurar de la nube es opcional. Tras crear o restaurar la base, `local/herramientas/rellenar_catalogo.ps1` pone al día de golpe el catálogo de objetos (nombre, icono y nombre en inglés) desde la API de Blizzard, sin esperar a los 150 por hora de `fyt-objetos`. La base se alimenta de la caché de fotos crudas de la nube y/o del archivo del PC (Edge Function `ingerir` cada 5 min, `fyt.procesar_foto`: se pone al día con lo que se perdió con el PC apagado, sin duplicar y en orden; `MODO_RECOGIDA=directo` vuelve a bajar de Blizzard). Copia diaria automática: `local/programar_copia_diaria.ps1` crea una tarea de Windows que cada noche (03:30) vuelca base y Storage en `local/respaldo/diaria/` y guarda las 7 últimas. La web apunta a local con `VITE_SUPABASE_URL` / `VITE_SUPABASE_KEY` en `.env.local`. Ver `local/LEEME.md`.

## Datos de recetas y rangos

- **Recetas:** `node herramientas/recetas_profesion.mjs` (sin argumentos) lee `herramientas/datos/<Profesión>.lua` (copias de las secciones del addon, 12 profesiones) y genera `src/recetas/<clave>.json`. Nº de recetas: alquimia 181, peletería 513, cocina 125, primeros auxilios 31, herrería 441, sastrería 417, ingeniería 247, encantamiento 225, minería 17, herboristería 3, desuello 3, pesca 3.
- **Cambios de recetas de Blizzard:** `python3 -I herramientas/actualizar_recetas.py <carpeta ForeverRecipes/Data>` pone al día materiales y niveles con los datos del addon ForeverRecipes y conserva los costes de instructor y vendedor; después se ejecutan los dos generadores. Datos actuales: ForeverRecipes 2.15.8 (cambios de diciembre de 2026: 241 recetas, por ejemplo los frascos con 20 + 6 hierbas en vez de 30 + 10).
- **Servicios de encantamiento:** 170 de las 225 recetas de Encantamiento no producen un objeto sino un efecto: su producto es `-hechizo` (id negativo, `src/servicios.ts`) y su nombre en inglés sale del JSON. No tienen precio de mercado ni se venden: en Fabricar no salen en Beneficio y aparecen en "recetas no recomendadas" con su coste de materiales; en Subir cuentan con recuperación 0. No se consultan a Supabase, no tienen enlace a la página de objeto ni icono.
- **Rangos:** `node herramientas/rangos_extraer.mjs` genera `src/rangos.json` (instructores de la Horda o neutrales) a partir del volcado `Full_DB/ClassicDB_1_12_1_z2815.sql.gz` de cmangos/classic-db (se baja de raw.githubusercontent.com), con ayuda de `herramientas/cmangos_sql.mjs` (lee el SQL sin MySQL). Instrucciones de uso al principio de cada script.

## Arrancar

Todo corre en el PC con Docker (`local/LEEME.md`): **`arrancar.bat`** hace `git pull` y levanta base, funciones y web; **`apagar.bat`** lo para sin borrar datos. La web se sirve en http://localhost:4173/ForeverYoshiTraderClient/ (ya no hay GitHub Pages) y el enlace de entrada llega al buzón local http://localhost:8025.

```
npm ci
npm run dev       # desarrollo
npm test          # pruebas unitarias (Vitest)
npm run build     # comprueba tipos y genera dist/
npm run preview   # sirve dist/ en local
```

## Calidad

Pruebas unitarias con Vitest en `src/tests/` (lógica pura, sin red ni React: precios, libro de ofertas, balance, horas, traducciones...); se lanzan con `npm test` (`npm run test:watch` para ir viéndolas mientras se programa). El workflow `.github/workflows/ci.yml` ejecuta tests y build en cada PR y en cada push a `main` cuando cambia el código de la web.
La web solo usa la clave publicable de Supabase (`src/config.ts`).

## Nube

- Caché de Blizzard en Supabase (solo fotos crudas, recoger + archivo + cron): `nube/`, se rehace con `nube/montar_cache.sh`; el Docker del PC se alimenta de ella.
