/** Explicaciones en lenguaje llano de los términos de la web (las muestra el botón "?"). Cada una: qué es y un ejemplo con oro. */
export interface Entrada {
  titulo: string;
  texto: string;
  ejemplo?: string;
}

export const GLOSARIO = {
  precioMin: {
    titulo: 'Precio mín',
    texto: 'El precio por unidad más barato que hay ahora en la subasta.',
    ejemplo: 'Si el mínimo es 5 oro, la unidad más barata cuesta 5 oro; las demás cuestan lo mismo o más.',
  },
  mediana: {
    titulo: 'Mediana',
    texto: 'El precio "normal": la mitad de las unidades en venta cuestan menos y la otra mitad más. Se deja engañar menos que el mínimo.',
    ejemplo: 'Mínimo 1 oro y mediana 3 oro: solo unas pocas unidades están baratas; la mayoría cuesta unos 3 oro.',
  },
  enVenta: {
    titulo: 'En venta',
    texto: 'Unidades que hay ahora mismo a la venta, y entre paréntesis en cuántas subastas están repartidas.',
    ejemplo: '100 unidades en 20 subastas: de media, 5 unidades por subasta.',
  },
  profundidad: {
    titulo: 'Profundidad',
    texto: 'Cuántas unidades hay a un precio cercano al mínimo (hasta un 10 % por encima).',
    ejemplo: 'Si hay 50, puedes comprar 50 sin que el precio suba apenas.',
  },
  ventasDia: {
    titulo: 'Ventas/día',
    texto: 'Unidades que se venden de media cada día, calculado con todas las horas de datos que tenemos guardadas.',
    ejemplo: 'Si son 12, suelen venderse unas 12 unidades al día; 0,5 es una venta cada dos días.',
  },
  precioVentaMedio: {
    titulo: 'Precio venta medio',
    texto: 'Lo que de verdad se ha pagado de media por unidad en las ventas registradas (no lo que piden ahora).',
    ejemplo: 'Si se piden 10 oro pero se vende a 7 oro de media, ese 7 oro es el precio realista.',
  },
  tasa: {
    titulo: '% vendido',
    texto: 'De todo lo que termina (vendido, caducado o cancelado), qué parte se vende. Bajo = mucha gente publica y no vende.',
    ejemplo: 'Un 70 % significa que de cada 10 unidades que terminan, 7 se venden y 3 caducan o se cancelan.',
  },
  oroDia: {
    titulo: 'Oro/día',
    texto: 'Lo que mueve el mercado de este objeto al día para quien vende: ventas por día × precio medio de venta, ya sin la comisión de la casa. Es el total del mercado, no lo que ganarás tú.',
    ejemplo: 'Si son 50 oro/día, entre todos los vendedores se llevan unos 50 oro limpios al día.',
  },
  fiabilidad: {
    titulo: 'Fiabilidad',
    texto: 'Cuánto te puedes fiar de las cifras. Alta: 72 h o más de datos, 20 o más subastas vendidas y pocas ventas dudosas. Media: 12 h y 5 subastas vendidas. Baja: pocos datos.',
    ejemplo: 'Un objeto con 3 ventas registradas puede parecer un chollo por pura casualidad: la fiabilidad sale baja.',
  },
  edad: {
    titulo: 'Edad del dato',
    texto: 'Hace cuánto se actualizó el dato de este objeto. Los datos llegan cada hora; si pasan de 3 horas, el precio puede haber cambiado.',
    ejemplo: 'Con un dato de 5 h, alguien pudo comprar lo barato o bajar el precio mientras tanto.',
  },
  comision: {
    titulo: 'Comisión',
    texto: 'Parte del precio de venta que se queda la casa de subastas cuando vendes: 5 % en Horda y 15 % en Aguasnegras.',
    ejemplo: 'Vendes a 100 oro en Aguasnegras: cobras 85 oro. En Horda cobrarías 95.',
  },
  habitual: {
    titulo: 'Precio habitual',
    texto: 'La mediana del precio mínimo de los últimos 7 días (o de 30 si hay pocos datos). Sirve para saber si hoy está caro o barato.',
    ejemplo: 'Si el habitual es 10 oro y hoy está a 8 oro, está un 20 % más barato de lo normal.',
  },
  capacidad: {
    titulo: 'Cuánto aguanta el mercado',
    texto: 'Unidades que puedes vender al día sin hundir el precio: una cuarta parte de las ventas diarias (el mismo criterio que "unidades sugeridas" y que Fabricar).',
    ejemplo: 'Si se venden 40 al día, unas 10 al día es una cantidad prudente; con 100 tendrías que bajar el precio.',
  },
  deposito: {
    titulo: 'Depósito',
    texto: 'Lo que pagas por adelantado al publicar una subasta. Si se vende, te lo devuelven en el correo; si caduca o la cancelas, lo pierdes.',
    ejemplo: 'Publicas con 2 plata de depósito: si vendes, vuelve; si caduca, esas 2 plata se pierden.',
  },
} satisfies Record<string, Entrada>;

export type ClaveGlosario = keyof typeof GLOSARIO;
