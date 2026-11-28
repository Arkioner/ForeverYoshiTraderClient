export default function Guia() {
  return (
    <div className="guia">
      <h2>Guía</h2>
      <div className="tarjeta">
        <h3>3 reglas de uso seguro</h3>
        <ol>
          <li><b>Fija siempre un precio máximo.</b> Compra solo hasta el precio de compra que indica la web. Si en el juego está más caro, no compres.</li>
          <li><b>No te fíes de datos de más de 3 horas.</b> Mira la banda de arriba: si la última foto está en rojo, los precios pueden haber cambiado.</li>
          <li><b>No compres más de las unidades sugeridas.</b> Es lo que el mercado de destino suele absorber en un día; más unidades se quedan sin vender.</li>
        </ol>
      </div>
      <div className="tarjeta">
        <h3>Órdenes</h3>
        <ol>
          <li><b>Analiza en la web.</b> Mira el mercado, las oportunidades o la ficha de un objeto.</li>
          <li><b>Crea una orden</b> (botón "Crear orden") con un <b>precio límite</b> (máximo para comprar, mínimo para vender), la cantidad y un <b>tope de oro</b>. La web te avisa si el precio es arriesgado, el dato es viejo o poco fiable, y pide confirmación.</li>
          <li><b>El PC baja las órdenes.</b> El addon no tiene internet: el programa descargar.ps1 de tu PC baja tus órdenes con tu clave (sección "Conectar con el addon" de la pestaña Órdenes).</li>
          <li><b>En el juego, el addon te dice qué comprar o vender</b> y nunca por encima del precio límite ni del tope de oro.</li>
        </ol>
        <p>En la pestaña Órdenes, el precio actual sale en <span className="ambar">ámbar</span> cuando el mercado se ha movido fuera de tu límite (en compras, más caro que tu máximo; en ventas, más barato que tu mínimo). Las órdenes caducan solas; puedes cancelarlas, marcarlas como hechas o editarlas cuando quieras.</p>
      </div>
      <div className="tarjeta">
        <h3>Qué significa cada columna</h3>
        <dl>
          <dt>Precio mín</dt><dd>El precio por unidad más barato que hay ahora en la subasta.</dd>
          <dt>Mediana</dt><dd>El precio "normal": la mitad de las unidades en venta cuestan menos y la otra mitad más. Se deja engañar menos que el mínimo.</dd>
          <dt>p25</dt><dd>Precio por unidad por debajo del cual está el 25 % de las unidades en venta.</dd>
          <dt>En venta</dt><dd>Unidades que hay ahora mismo a la venta (y, en "Ofertas", en cuántas subastas).</dd>
          <dt>Profundidad</dt><dd>Unidades que puedes comprar a menos de un 10 % por encima del precio mínimo. Indica cuánto hay barato de verdad.</dd>
          <dt>Ventas/día</dt><dd>Unidades que se venden de media cada día, calculado con todas las horas que llevamos guardadas.</dd>
          <dt>% vendido</dt><dd>De todo lo que termina (vendido, caducado o cancelado), qué parte se vende. Un porcentaje bajo significa que mucha gente publica y no vende.</dd>
          <dt>Oro/día</dt><dd>Lo que ganaría un vendedor al día con este objeto: ventas por día × precio medio de venta, ya descontada la comisión de la casa (5 % Horda, 15 % Aguasnegras).</dd>
          <dt>Fiabilidad</dt><dd>Cuánto puedes fiarte de las cifras de la fila (ver más abajo).</dd>
          <dt>Edad</dt><dd>Hace cuánto se actualizó el dato de ese objeto.</dd>
          <dt>Vendidas, caducadas, canceladas (24 h)</dt><dd>Unidades vendidas, que terminaron sin vender o que su dueño retiró en las últimas 24 horas.</dd>
          <dt>Precio venta medio</dt><dd>Lo que realmente se pagó de media por unidad en las ventas registradas.</dd>
          <dt>Vendedor</dt><dd>Lo que paga el vendedor del juego por el objeto. Si la subasta está por debajo, no merece la pena comprarlo para otra cosa que no sea revender.</dd>
        </dl>
      </div>
      <div className="tarjeta">
        <h3>Qué es una venta "dudosa"</h3>
        <p>Es una subasta que desapareció y no sabemos si se vendió o si su dueño la canceló. No se cuenta como venta segura. Si hay muchas dudosas, las cifras de ventas son menos de fiar.</p>
      </div>
      <div className="tarjeta">
        <h3>Cómo leer la fiabilidad</h3>
        <ul>
          <li><span className="punto alta" /> <b>Alta:</b> al menos 72 horas de datos, 20 o más subastas vendidas y no más de un 20 % de ventas dudosas.</li>
          <li><span className="punto media" /> <b>Media:</b> al menos 12 horas de datos y 5 o más subastas vendidas. Úsala con prudencia.</li>
          <li><span className="punto baja" /> <b>Baja:</b> pocos datos. No tomes decisiones con ella.</li>
        </ul>
        <p>Pasa el ratón por encima del punto para ver el motivo exacto.</p>
      </div>
      <div className="tarjeta">
        <h3>Fabricar</h3>
        <p>La pestaña Fabricar calcula qué pociones de alquimia compensa fabricar. Para cada receta compra cada material en el sitio más barato (vendedor, subasta de Horda o de Aguasnegras, sumando el correo si hay que traerlo) y lo compara con lo que se obtiene vendiendo la poción.</p>
        <p><b>El 25 % de las ventas diarias:</b> las transmutaciones (con tiempo de reutilización compartido) se limitan a una fabricación y el plan incluye como mucho una; no se sugiere fabricar más del 25 % de lo que se vende al día de esa poción. Es una forma de no inundar el mercado ni quedarte con pociones sin vender: si tú pones muchas más, bajarás el precio y tardarás en vender.</p>
        <p><b>Sin ventas reales no se recomienda:</b> el precio de venta se toma de lo que de verdad se ha vendido, no de lo que otros piden. Si una poción aún no tiene ventas registradas, no sabemos si alguien la compra ni a qué precio, así que queda en la lista de no recomendadas.</p>
        <p>Con un presupuesto, el plan reparte el oro empezando por las recetas de mayor margen y cuenta los materiales compartidos entre recetas. No tiene en cuenta que el precio sube a medida que compras: por eso las órdenes admiten un 5 % más que el precio visto y se limitan a lo que hay barato.</p>
      </div>
      <div className="tarjeta">
        <h3>Oportunidades con el vendedor</h3>
        <p><b>Vender al vendedor:</b> objetos que en subasta cuestan menos de lo que paga el vendedor del juego. Es oro casi seguro, pero solo mientras el precio de subasta siga por debajo; las unidades son las más baratas y al comprar el precio sube.</p>
        <p><b>Comprar al vendedor:</b> objetos que un vendedor vende y que en subasta se venden bien por más. Blizzard da precio de vendedor a casi todo, aunque nadie lo venda, así que por defecto solo salen los <b>confirmados</b>: los que has añadido tú (o cualquier usuario) con "Añadir objeto que vende un vendedor", con su precio real, y los materiales de las recetas de alquimia. Si el vendedor tiene existencias limitadas se avisa. "Ver candidatos sin confirmar" muestra además los que solo tienen precio de Blizzard: compruébalos en el juego y, si de verdad los vende alguien, pulsa "Lo vende un vendedor". Los materiales confirmados también se usan en Fabricar.</p>
      </div>
      <div className="tarjeta">
        <h3>Precio al minuto</h3>
        <p>La API de Blizzard da una foto cada hora, pero los jugadores que usan el programa del PC suben escaneos del juego más frescos. Cuando existe un escaneo posterior a la última foto de la API, el precio mínimo, las unidades en venta y las subastas salen de ese escaneo y se marca con la etiqueta <span className="etiqueta-origen juego">juego</span> (pasa el ratón para ver quién lo escaneó, cuándo y qué decía la API). Todos los cálculos (oportunidades, fabricar, órdenes) usan ese precio fresco. La mediana y la profundidad solo se ajustan si el nuevo mínimo las contradice.</p>
      </div>
      <div className="tarjeta">
        <h3>Resultados</h3>
        <p>La pestaña Resultados apunta lo que compras y vendes de verdad. En Órdenes, "Marcar hecha" pide las unidades y el precio real por unidad (y "Apuntar parte" deja la orden abierta); también puedes apuntar a mano con "Apuntar compra/venta". El beneficio de cada venta es unidades × (precio × (1 − comisión de la casa; 0 con el vendedor) − coste medio ponderado de tus compras anteriores de ese objeto). Si vendes una poción de la que no has apuntado compras, el coste sale de sus materiales (su coste medio de compra, o el precio de vendedor); si falta algo la fila avisa de "coste incompleto" y el beneficio puede estar inflado. Las tarjetas muestran lo ganado hoy, en 7 días y en total, y el oro invertido en existencias sin vender; el gráfico, el beneficio por día (hora de Madrid).</p>
      </div>
      <div className="tarjeta">
        <h3>Vigilados y alertas</h3>
        <p>En la ficha de un objeto, la estrella "Vigilar" lo guarda como favorito o como alerta: eliges la casa (o cualquiera), si avisar cuando el precio mínimo baje de o suba de un precio, y una nota. Sin precio es solo un favorito. La campana de la cabecera cuenta las alertas que saltan ahora (con "cualquiera" se mira el menor o el mayor de las dos casas) y su desplegable da el precio actual, el objetivo y la edad del dato. La pestaña Vigilados lista todos con el precio en ambas casas y su estado.</p>
      </div>
      <div className="tarjeta">
        <h3>Qué receta aprender</h3>
        <p>En Fabricar, cada receta tiene la casilla "la tengo" (se recuerda en este navegador). Por defecto cuentan como tuyas las que no necesitan un objeto de receta; las demás se consideran no aprendidas. Las recetas que no tienes salen del plan y de la tabla y aparecen en la sección plegable "Qué receta aprender", ordenadas por lo rápido que se pagan solas: coste de aprenderla (el objeto de receta más barato en subasta, o el precio del vendedor o instructor) dividido entre el oro/día que ganarías con ella. Se avisa si la receta se liga al recogerla (no se puede revender) y desde ahí puedes crear la orden de compra del objeto. Salen también las de hasta 25 niveles por encima del tuyo, marcadas con "necesitas nivel N".</p>
      </div>
      <div className="tarjeta">
        <h3>Cómo se calcula una oportunidad</h3>
        <p>Compras al precio mínimo de una casa y vendes en la otra al precio medio al que se ha vendido (o a la mediana si aún no hay ventas). Se resta la comisión de la casa donde vendes y el correo (30 cobre por pila; en objetos apilables se cuenta como 20 por pila). El "neto" es lo que te queda por unidad y el "margen" es ese neto dividido entre lo que pagaste.</p>
        <p>"Unidades sugeridas" es lo menor entre lo que hay barato para comprar y lo que se vende por día en destino. "Beneficio estimado" = neto × unidades sugeridas.</p>
      </div>
    </div>
  );
}
