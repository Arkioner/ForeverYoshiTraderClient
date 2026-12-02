import { T } from './i18n';

/** (Los textos van marcados con T() y se traducen con tr() al mostrarlos.)
 * Explicaciones en lenguaje llano de los términos de la web (las muestra el botón "?"). Cada una: qué es y un ejemplo con oro. */
export interface Entrada {
  titulo: string;
  texto: string;
  ejemplo?: string;
}

export const GLOSARIO = {
  precioMin: {
    titulo: T('Precio mín'),
    texto: T('El precio por unidad más barato que hay ahora en la subasta.'),
    ejemplo: T('Si el mínimo es 5 oro, la unidad más barata cuesta 5 oro; las demás cuestan lo mismo o más.'),
  },
  mediana: {
    titulo: T('Mediana'),
    texto: T('El precio "normal": la mitad de las unidades en venta cuestan menos y la otra mitad más. Se deja engañar menos que el mínimo.'),
    ejemplo: T('Mínimo 1 oro y mediana 3 oro: solo unas pocas unidades están baratas; la mayoría cuesta unos 3 oro.'),
  },
  medianaOfertas: {
    titulo: T('Mediana de ofertas'),
    texto: T('El precio "normal" de lo que está puesto a la venta ahora: la mitad de las unidades en venta cuestan menos y la otra mitad más. Son ofertas, no ventas hechas.'),
    ejemplo: T('Mínimo 1 oro y mediana de ofertas 3 oro: solo unas pocas unidades están baratas; la mayoría cuesta unos 3 oro.'),
  },
  ventaMin24h: {
    titulo: T('Venta mínima (24 h)'),
    texto: T('El precio más bajo al que se ha vendido alguna unidad en las últimas 24 horas. Sale de ventas reales, no de ofertas.'),
    ejemplo: T('Si pone 4 oro, ayer a alguien se le vendió una unidad a 4 oro, aunque ahora haya ofertas más baratas o más caras.'),
  },
  ventaMediana24h: {
    titulo: T('Venta mediana (24 h)'),
    texto: T('El precio "normal" al que se ha vendido en las últimas 24 horas, de ventas reales. No hay precio de cada venta suelta: es la mediana (ponderada por unidades) de los precios medios de venta de cada hora.'),
    ejemplo: T('Si pone 6 oro, la mitad de las unidades vendidas ayer se pagaron a 6 oro o menos.'),
  },
  ventaHabitual: {
    titulo: T('Venta habitual'),
    texto: T('El precio al que suele venderse: la misma mediana de ventas reales pero de los últimos 7 días (30 si en 7 se vendieron menos de 20 unidades).'),
    ejemplo: T('Si la venta habitual es 6 oro y las ofertas están a 9 oro, lo normal es que se venda por menos de lo que se pide.'),
  },
  enVenta: {
    titulo: T('En venta'),
    texto: T('Unidades que hay ahora mismo a la venta, y entre paréntesis en cuántas subastas están repartidas.'),
    ejemplo: T('100 unidades en 20 subastas: de media, 5 unidades por subasta.'),
  },
  profundidad: {
    titulo: T('Profundidad'),
    texto: T('Cuántas unidades hay a un precio cercano al mínimo (hasta un 10 % por encima).'),
    ejemplo: T('Si hay 50, puedes comprar 50 sin que el precio suba apenas.'),
  },
  ventasDia: {
    titulo: T('Ventas/día'),
    texto: T('Unidades que se venden de media cada día, calculado con todas las horas de datos que tenemos guardadas.'),
    ejemplo: T('Si son 12, suelen venderse unas 12 unidades al día; 0,5 es una venta cada dos días.'),
  },
  precioVentaMedio: {
    titulo: T('Precio venta medio'),
    texto: T('Lo que de verdad se ha pagado de media por unidad en las ventas registradas (no lo que piden ahora).'),
    ejemplo: T('Si se piden 10 oro pero se vende a 7 oro de media, ese 7 oro es el precio realista.'),
  },
  tasa: {
    titulo: T('% vendido'),
    texto: T('De todo lo que termina (vendido, caducado o cancelado), qué parte se vende. Bajo = mucha gente publica y no vende.'),
    ejemplo: T('Un 70 % significa que de cada 10 unidades que terminan, 7 se venden y 3 caducan o se cancelan.'),
  },
  oroDia: {
    titulo: T('Oro/día'),
    texto: T('Lo que mueve el mercado de este objeto al día para quien vende: ventas por día × precio medio de venta, ya sin la comisión de la casa. Es el total del mercado, no lo que ganarás tú.'),
    ejemplo: T('Si son 50 oro/día, entre todos los vendedores se llevan unos 50 oro limpios al día.'),
  },
  fiabilidad: {
    titulo: T('Fiabilidad'),
    texto: T('Cuánto te puedes fiar de las cifras. Alta: 72 h o más de datos, 20 o más subastas vendidas y pocas ventas dudosas. Media: 12 h y 5 subastas vendidas. Baja: pocos datos.'),
    ejemplo: T('Un objeto con 3 ventas registradas puede parecer un chollo por pura casualidad: la fiabilidad sale baja.'),
  },
  edad: {
    titulo: T('Edad del dato'),
    texto: T('Hace cuánto se actualizó el dato de este objeto. Los datos llegan cada hora; si pasan de 3 horas, el precio puede haber cambiado.'),
    ejemplo: T('Con un dato de 5 h, alguien pudo comprar lo barato o bajar el precio mientras tanto.'),
  },
  comision: {
    titulo: T('Comisión'),
    texto: T('Parte del precio de venta que se queda la casa de subastas cuando vendes: 5 % en Horda y 15 % en Aguasnegras.'),
    ejemplo: T('Vendes a 100 oro en Aguasnegras: cobras 85 oro. En Horda cobrarías 95.'),
  },
  habitual: {
    titulo: T('Precio habitual'),
    texto: T('La mediana del precio mínimo de los últimos 7 días (o de 30 si hay pocos datos). Sirve para saber si hoy está caro o barato.'),
    ejemplo: T('Si el habitual es 10 oro y hoy está a 8 oro, está un 20 % más barato de lo normal.'),
  },
  capacidad: {
    titulo: T('Cuánto aguanta el mercado'),
    texto: T('Unidades que puedes vender al día sin hundir el precio: una cuarta parte de las ventas diarias (el mismo criterio que "unidades sugeridas" y que Fabricar).'),
    ejemplo: T('Si se venden 40 al día, unas 10 al día es una cantidad prudente; con 100 tendrías que bajar el precio.'),
  },
  noPagues: {
    titulo: T('No pagues más de'),
    texto: T('El precio por unidad de este material con el que fabricar deja de dar beneficio. Se calcula con lo que cuestan los demás materiales y con lo que te queda al vender la poción, ya sin la comisión de la casa. Por debajo ganas; por encima, pierdes.'),
    ejemplo: T('Si al vender te quedan 10 oro, los otros materiales cuestan 6 oro y de este usas 2 por poción, el límite son 2 oro por unidad: a 3 oro ya pierdes dinero.'),
  },
  deposito: {
    titulo: T('Depósito'),
    texto: T('Lo que pagas por adelantado al publicar una subasta. Si se vende, te lo devuelven en el correo; si caduca o la cancelas, lo pierdes.'),
    ejemplo: T('Publicas con 2 plata de depósito: si vendes, vuelve; si caduca, esas 2 plata se pierden.'),
  },
  prorrateo: {
    titulo: T('Beneficio de lo ya vendido'),
    texto: T('Comparar el beneficio total previsto con lo que llevas cuando aún no has vendido todo no sería justo. Aquí se compara solo la parte ya vendida: del beneficio previsto y del gasto real en materiales se cuenta la misma proporción, según lo que llevas vendido del total previsto.'),
    ejemplo: T('Si has vendido la mitad de lo previsto, se compara con la mitad del beneficio previsto y con la mitad de lo que te costaron los materiales.'),
  },
} satisfies Record<string, Entrada>;

export type ClaveGlosario = keyof typeof GLOSARIO;
