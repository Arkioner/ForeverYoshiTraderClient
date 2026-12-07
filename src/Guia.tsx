import { tr, trx } from './i18n';

export default function Guia() {
  return (
    <div className="guia">
      <h2>{tr('Guía')}</h2>
      <div className="tarjeta">
        <h3>{tr('3 reglas de uso seguro')}</h3>
        <ol>
          <li>{trx('{e1} Compra solo hasta el precio de compra que indica la web. Si en el juego está más caro, no compres.', { e1: <b>{tr('Fija siempre un precio máximo.')}</b> })}</li>
          <li>{trx('{e1} Mira la banda de arriba: si la última foto está en rojo, los precios pueden haber cambiado.', { e1: <b>{tr('No te fíes de datos de más de 3 horas.')}</b> })}</li>
          <li>{trx('{e1} Es lo que el mercado de destino suele absorber en un día; más unidades se quedan sin vender.', { e1: <b>{tr('No compres más de las unidades sugeridas.')}</b> })}</li>
        </ol>
      </div>
      <div className="tarjeta">
        <h3>{tr('Órdenes')}</h3>
        <ol>
          <li>{trx('{e1} Mira el mercado, las oportunidades o la ficha de un objeto.', { e1: <b>{tr('Analiza en la web.')}</b> })}</li>
          <li>{trx('{e1} (botón "Crear orden") con un {e2} (máximo para comprar, mínimo para vender), la cantidad y un {e3}. La web te avisa si el precio es arriesgado, el dato es viejo o poco fiable, y pide confirmación.', { e1: <b>{tr('Crea una orden')}</b>, e2: <b>{tr('precio límite')}</b>, e3: <b>{tr('tope de oro')}</b> })}</li>
          <li>{trx('{e1} El addon no tiene internet: el programa descargar.ps1 de tu PC baja tus órdenes con tu clave (sección "Conectar con el addon" de la pestaña Órdenes).', { e1: <b>{tr('El PC baja las órdenes.')}</b> })}</li>
          <li>{trx('{e1} y nunca por encima del precio límite ni del tope de oro.', { e1: <b>{tr('En el juego, el addon te dice qué comprar o vender')}</b> })}</li>
        </ol>
        <p>{trx('En la pestaña Órdenes, el precio actual sale en {e1} cuando el mercado se ha movido fuera de tu límite (en compras, más caro que tu máximo; en ventas, más barato que tu mínimo). Las órdenes caducan solas; puedes cancelarlas o editarlas cuando quieras. Las unidades hechas de cada orden se calculan solas con lo que el addon lee del buzón del juego (compras o ventas del objeto desde que creaste la orden, dentro de tu precio límite); cuando llegan a la cantidad pedida, la orden se marca como hecha. No hay nada que apuntar a mano.', { e1: <span className="ambar">{tr('ámbar')}</span> })}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Qué significa cada columna')}</h3>
        <dl>
          <dt>{tr('Precio mín')}</dt><dd>{tr('El precio por unidad más barato que hay ahora en la subasta.')}</dd>
          <dt>{tr('Mediana')}</dt><dd>{tr('El precio "normal": la mitad de las unidades en venta cuestan menos y la otra mitad más. Se deja engañar menos que el mínimo.')}</dd>
          <dt>{tr('p25')}</dt><dd>{tr('Precio por unidad por debajo del cual está el 25 % de las unidades en venta.')}</dd>
          <dt>{tr('En venta')}</dt><dd>{tr('Unidades que hay ahora mismo a la venta (y, en "Ofertas", en cuántas subastas).')}</dd>
          <dt>{tr('Profundidad')}</dt><dd>{tr('Unidades que puedes comprar a menos de un 10 % por encima del precio mínimo. Indica cuánto hay barato de verdad.')}</dd>
          <dt>{tr('Ventas/día')}</dt><dd>{tr('Unidades que se venden de media cada día, calculado con todas las horas que llevamos guardadas.')}</dd>
          <dt>{tr('% vendido')}</dt><dd>{tr('De todo lo que termina (vendido, caducado o cancelado), qué parte se vende. Un porcentaje bajo significa que mucha gente publica y no vende.')}</dd>
          <dt>{tr('Oro/día')}</dt><dd>{tr('Lo que ganaría un vendedor al día con este objeto: ventas por día × precio medio de venta, ya descontada la comisión de la casa (5 % Horda, 15 % Aguasnegras).')}</dd>
          <dt>{tr('Fiabilidad')}</dt><dd>{tr('Cuánto puedes fiarte de las cifras de la fila (ver más abajo).')}</dd>
          <dt>{tr('Edad')}</dt><dd>{tr('Hace cuánto se actualizó el dato de ese objeto.')}</dd>
          <dt>{tr('Vendidas, caducadas, canceladas (24 h)')}</dt><dd>{tr('Unidades vendidas, que terminaron sin vender o que su dueño retiró en las últimas 24 horas.')}</dd>
          <dt>{tr('Precio venta medio')}</dt><dd>{tr('Lo que realmente se pagó de media por unidad en las ventas registradas.')}</dd>
          <dt>{tr('Vendedor')}</dt><dd>{tr('Lo que paga el vendedor del juego por el objeto. Si la subasta está por debajo, no merece la pena comprarlo para otra cosa que no sea revender.')}</dd>
        </dl>
      </div>
      <div className="tarjeta">
        <h3>{tr('Qué es una venta "dudosa"')}</h3>
        <p>{tr('Es una subasta que desapareció y no sabemos si se vendió o si su dueño la canceló. No se cuenta como venta segura. Si hay muchas dudosas, las cifras de ventas son menos de fiar.')}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Cómo leer la fiabilidad')}</h3>
        <ul>
          <li>{trx('{e1} {e2} al menos 72 horas de datos, 20 o más subastas vendidas y no más de un 20 % de ventas dudosas.', { e1: <span className="punto alta" />, e2: <b>{tr('Alta:')}</b> })}</li>
          <li>{trx('{e1} {e2} al menos 12 horas de datos y 5 o más subastas vendidas. Úsala con prudencia.', { e1: <span className="punto media" />, e2: <b>{tr('Media:')}</b> })}</li>
          <li>{trx('{e1} {e2} pocos datos. No tomes decisiones con ella.', { e1: <span className="punto baja" />, e2: <b>{tr('Baja:')}</b> })}</li>
        </ul>
        <p>{tr('Pasa el ratón por encima del punto para ver el motivo exacto.')}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Fabricar')}</h3>
        <p>{tr('La pestaña Fabricar calcula qué compensa fabricar en alquimia (pociones), peletería (equipo), cocina (comida), primeros auxilios (vendas), herrería, sastrería, ingeniería, minería, herboristería, desuello y pesca (equipo y materiales) y encantamiento (los encantamientos sin objeto solo cuentan para Subir, con coste de materiales y sin venta). Para cada receta compra cada material en el sitio más barato (vendedor, subasta de Horda o de Aguasnegras, sumando el correo si hay que traerlo) y lo compara con lo que se obtiene vendiendo la poción.')}</p>
        <p>{trx('{e1} arriba eliges la profesión y el personaje (la web lee su nivel de habilidad y sus recetas aprendidas del juego; por defecto, el de mayor nivel). Si aún no hay datos del personaje, la web avisa: abre la ventana de la profesión en el juego con ese personaje (con el addon) y se rellena solo; mientras, Beneficio usa nivel 300 y Subir no se muestra. {e2} se activa si aún no estás al tope: calcula, nivel a nivel, la receta que menos cuesta por punto de habilidad hasta el nivel objetivo (contando la probabilidad de subir y lo que recuperas vendiendo lo fabricado, y si no se vende, al vendedor) y te da la lista de la compra. Las recetas que aún no tienes y se aprenden en un instructor normal entran siempre, con su coste y marcadas "aprender en el instructor"; las de patrón (vendedor, subasta o drop) solo si marcas "Incluir también patrones". {e3} es la lista de recetas rentables y el plan de hoy, como siempre.', { e1: <b>{tr('Profesión y personaje:')}</b>, e2: <b>{tr('Subir')}</b>, e3: <b>{tr('Beneficio')}</b> })}</p>
        <p>{trx('{e1} las transmutaciones (con tiempo de reutilización compartido) se limitan a una fabricación y el plan incluye como mucho una; no se sugiere fabricar más del 25 % de lo que se vende al día de esa poción. Es una forma de no inundar el mercado ni quedarte con pociones sin vender: si tú pones muchas más, bajarás el precio y tardarás en vender.', { e1: <b>{tr('El 25 % de las ventas diarias:')}</b> })}</p>
        <p>{trx('{e1} el precio de venta se toma de lo que de verdad se ha vendido, no de lo que otros piden. Si una poción aún no tiene ventas registradas, no sabemos si alguien la compra ni a qué precio, así que queda en la lista de no recomendadas.', { e1: <b>{tr('Sin ventas reales no se recomienda:')}</b> })}</p>
        <p>{tr('Con un presupuesto, el plan reparte el oro empezando por las recetas de mayor margen y cuenta los materiales compartidos entre recetas. No tiene en cuenta que el precio sube a medida que compras: por eso las órdenes admiten un 5 % más que el precio visto y se limitan a lo que hay barato.')}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Oportunidades con el vendedor')}</h3>
        <p>{trx('{e1} objetos que en subasta cuestan menos de lo que paga el vendedor del juego. Es oro casi seguro, pero solo mientras el precio de subasta siga por debajo; las unidades son las más baratas y al comprar el precio sube.', { e1: <b>{tr('Vender al vendedor:')}</b> })}</p>
        <p>{trx('{e1} objetos que un vendedor vende y que en subasta se venden bien por más. Blizzard da precio de vendedor a casi todo, aunque nadie lo venda, así que solo salen los {e2}: los que el addon ha visto al abrir un vendedor en el juego (se rellena solo), con su precio real, y los materiales de las recetas de alquimia. Si el vendedor tiene existencias limitadas se avisa. Los materiales confirmados también se usan en Fabricar.', { e1: <b>{tr('Comprar al vendedor:')}</b>, e2: <b>{tr('confirmados')}</b> })}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Precio al minuto')}</h3>
        <p>{trx('La API de Blizzard da una foto cada hora, pero los jugadores que usan el programa del PC suben escaneos del juego más frescos. Cuando existe un escaneo posterior a la última foto de la API, el precio mínimo, las unidades en venta y las subastas salen de ese escaneo y se marca con la etiqueta {e1} (pasa el ratón para ver quién lo escaneó, cuándo y qué decía la API). Todos los cálculos (oportunidades, fabricar, órdenes) usan ese precio fresco. La mediana y la profundidad solo se ajustan si el nuevo mínimo las contradice.', { e1: <span className="etiqueta-origen juego">{tr('juego')}</span> })}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Resultados')}</h3>
        <p>{tr('La pestaña Resultados sale del buzón que lee el addon (ventas, compras, caducadas y canceladas, vendedores, botín, misiones, reparaciones y entrenador): no se apunta nada a mano. Tu balance suma lo ingresado y resta lo gastado y los depósitos perdidos, por objeto y por periodo, y el gráfico diario reparte ingresos y gastos por tipo (hora de Madrid). Las tandas de fabricación comparan cada plan que fijas en Fabricar con lo que de verdad compraste y vendiste; las operaciones se asignan solas.')}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Vigilados y alertas')}</h3>
        <p>{tr('En la ficha de un objeto, la estrella "Vigilar" lo guarda como favorito o como alerta: eliges la casa (o cualquiera), si avisar cuando el precio mínimo baje de o suba de un precio, y una nota. Sin precio es solo un favorito. La campana de la cabecera cuenta las alertas que saltan ahora (con "cualquiera" se mira el menor o el mayor de las dos casas) y su desplegable da el precio actual, el objetivo y la edad del dato. La pestaña Vigilados lista todos con el precio en ambas casas y su estado.')}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Qué receta aprender')}</h3>
        <p>{tr('En Fabricar, las recetas que tienes aprendidas son las que el addon lee del juego para el personaje elegido (si aún no ha leído ninguna, se dan por sabidas las que no necesitan un objeto de receta). Las recetas que no tienes salen del plan y de la tabla y aparecen en la sección plegable "Qué receta aprender", ordenadas por lo rápido que se pagan solas: coste de aprenderla (el objeto de receta más barato en subasta, o el precio del vendedor o instructor) dividido entre el oro/día que ganarías con ella. Se avisa si la receta se liga al recogerla (no se puede revender) y desde ahí puedes crear la orden de compra del objeto. Salen también las de hasta 25 niveles por encima del tuyo, marcadas con "necesitas nivel N".')}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Inicio')}</h3>
        <p>{tr('Es la pantalla a la que entras: un resumen del día con lo que ya tiene la web cargado. "Estado de los datos" da la frescura de cada casa con el mismo color que la banda de arriba (verde menos de 90 minutos, ámbar menos de 3 horas, rojo más) y avisa si el histórico es corto. "Mejor poción hoy" son las 3 primeras recetas del plan de Fabricar, con el nivel y las recetas de tu personaje de alquimia y tu presupuesto. "Mejores oportunidades" muestra las 3 mejores entre casas (con los filtros por defecto) y las 3 mejores de vender al vendedor. "Tus órdenes" cuenta las activas, el oro comprometido, las compras que ahora no se pueden cumplir (el precio actual supera tu límite) y las que caducan en menos de 6 horas. "Alertas" lista las que saltan (hasta 5) y "Tus resultados" el balance del buzón en las últimas 24 horas y en 7 días. Cada tarjeta enlaza a su pestaña.')}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Minigráfico de 24 h')}</h3>
        <p>{trx('En Mercado, la columna "24 h" dibuja el precio mínimo de las últimas 24 horas como una línea escalonada: el precio se mantiene hasta el siguiente cambio y hasta ahora, y los tramos sin nada en venta no se dibujan. El punto final es el precio de ahora: {e1} si está en el tercio bajo del rango de 24 h (buen momento para comprar), {e2} si está en el tercio alto y gris si está en medio o el precio no ha cambiado. Pasa el ratón por encima para ver el mínimo y el máximo. Las líneas se piden solo para los 100 objetos de la página que ves y se guardan 10 minutos; si no se pueden cargar, la columna queda vacía y el resto funciona igual.', { e1: <span className="verde">{tr('verde')}</span>, e2: <span className="neg">{tr('rojo')}</span> })}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Favoritos y vista compacta')}</h3>
        <p>{tr('La estrella junto al nombre (en Mercado, Oportunidades y Fabricar) añade o quita el objeto de tus vigilados como favorito, sin precio. Si el objeto ya tiene una alerta, la estrella sale rellena y quitarla pide confirmación porque borra la alerta (para cambiar la alerta, usa la ficha del objeto o la pestaña Vigilados). En Mercado, "Solo favoritos" filtra la lista. En pantallas estrechas (menos de 640 píxeles), Mercado, Oportunidades, Fabricar, Órdenes y Vigilados se muestran como tarjetas con las cifras clave y el resto al tocar la tarjeta, y se ordenan con el selector "Ordenar por". La barra de pestañas se desplaza hacia los lados sin mover la página y la activa queda siempre a la vista.')}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Cuentas (administradores)')}</h3>
        <p>{tr('Los administradores ven la pestaña Cuentas: lista quién tiene acceso (cuándo entró por última vez, si ha usado su clave del addon y cuántas órdenes tiene) y permite invitar a alguien por su email. Al invitar, esa persona ya puede entrar: solo tiene que abrir la web, escribir su email y pulsar el enlace que le llegue (el correo permite pocos envíos por hora). La web deja un texto listo para copiar con el enlace y los pasos: entrar, generar su clave en Órdenes y ponerla en config.txt como ORDENES_CLAVE. "Quitar acceso" borra la cuenta y sus datos; se confirma pulsando dos veces y no sirve con administradores.')}</p>
      </div>
      <div className="tarjeta">
        <h3>{tr('Cómo se calcula una oportunidad')}</h3>
        <p>{tr('Compras al precio mínimo de una casa y vendes en la otra al precio medio al que se ha vendido (o a la mediana si aún no hay ventas). Se resta la comisión de la casa donde vendes y el correo (30 cobre por pila; en objetos apilables se cuenta como 20 por pila). El "neto" es lo que te queda por unidad y el "margen" es ese neto dividido entre lo que pagaste.')}</p>
        <p>{tr('"Unidades sugeridas" es lo menor entre lo que hay barato para comprar en origen y el 25 % de lo que se vende al día en destino (para no hundir el precio). "Beneficio estimado" = neto × unidades sugeridas.')}</p>
      </div>
    </div>
  );
}
