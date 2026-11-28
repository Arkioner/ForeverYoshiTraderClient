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
        <h3>Cómo se calcula una oportunidad</h3>
        <p>Compras al precio mínimo de una casa y vendes en la otra al precio medio al que se ha vendido (o a la mediana si aún no hay ventas). Se resta la comisión de la casa donde vendes y el correo (30 cobre por pila; en objetos apilables se cuenta como 20 por pila). El "neto" es lo que te queda por unidad y el "margen" es ese neto dividido entre lo que pagaste.</p>
        <p>"Unidades sugeridas" es lo menor entre lo que hay barato para comprar y lo que se vende por día en destino. "Beneficio estimado" = neto × unidades sugeridas.</p>
      </div>
    </div>
  );
}
