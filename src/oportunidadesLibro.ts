import { capacidadVentaDia, type Arbitraje, type VentaAlVendedor } from './calculos';
import { costeComprar, unidadesHasta, type Libro, type Oferta } from './libro';
import type { CasaId } from './tipos';

/** Ofertas del libro de una casa (precio por unidad, sin correo), o null si el objeto no se pidió al libro. */
export function ofertasDeCasa(libro: Libro | null | undefined, item: number, casa: CasaId): Oferta[] | null {
  const l = libro?.items.get(item);
  if (!l) return null;
  return l.filter((o) => o.casa === casa).map((o) => ({ origen: o.casa, precio: o.precio, coste: o.precio, cantidad: o.cantidad }));
}

/** "Vender al vendedor" con las ofertas reales del libro (o, sin libro, con el resumen de la foto anterior). */
export interface VentaVendedorReal extends VentaAlVendedor {
  /** true: cifras del resumen, sin ofertas reales */
  orientativo: boolean;
  /** precio máximo por unidad al que comprar (lo que paga el vendedor - 1 cobre) */
  precioMax: number;
  /** lo que cuesta comprar las `unidades` recorriendo el libro (null si orientativo) */
  costeTotal: number | null;
}

/** Recalcula una fila con el libro. null si con ofertas reales ya no hay beneficio. */
export function ventaConLibro(v: VentaAlVendedor, libro: Libro | null | undefined): VentaVendedorReal | null {
  const precioMax = v.paga - 1;
  const ofertas = ofertasDeCasa(libro, v.r.item, v.r.casa);
  if (!ofertas) return { ...v, orientativo: true, precioMax, costeTotal: null };
  const unidades = unidadesHasta(ofertas, precioMax);
  if (unidades <= 0) return null;
  const compra = costeComprar(ofertas, unidades);
  const beneficioTotal = unidades * v.paga - compra.total;
  if (beneficioTotal <= 0) return null;
  const minimo = Math.min(...ofertas.filter((o) => o.cantidad > 0).map((o) => o.precio));
  return {
    r: v.r, paga: v.paga, precioSubasta: minimo, unidades: compra.n, beneficioTotal, beneficioUnidad: beneficioTotal / compra.n,
    orientativo: false, precioMax, costeTotal: compra.total,
  };
}

/** Filas recalculadas (las que ya no dan beneficio desaparecen) y filtradas por beneficio total mínimo (cobre). */
export function ventasConLibro(cands: VentaAlVendedor[], libro: Libro | null | undefined, minTotal: number): VentaVendedorReal[] {
  const out: VentaVendedorReal[] = [];
  for (const c of cands) {
    const v = ventaConLibro(c, libro);
    if (v && v.beneficioTotal >= minTotal) out.push(v);
  }
  return out.sort((a, b) => b.beneficioTotal - a.beneficioTotal);
}

/** "Entre casas" con las ofertas reales de la casa donde se compra. */
export interface ArbitrajeReal extends Arbitraje {
  orientativo: boolean;
  /** precio por unidad de la unidad más cara que se compra (a ese precio o menos); es el límite de la orden */
  precioMax: number;
  costeTotal: number | null;
}

/**
 * Corrige las unidades sugeridas (lo menor entre el 25 % de lo que se vende al día en destino y lo que hay de verdad a un precio
 * con el que aún sale el margen mínimo) y el beneficio (con el coste real recorriendo el libro). null si ya no sale a cuenta.
 */
export function arbitrajeConLibro(x: Arbitraje, libro: Libro | null | undefined, margenMin: number): ArbitrajeReal | null {
  const ofertas = ofertasDeCasa(libro, x.item, x.origen.casa);
  if (!ofertas) return { ...x, orientativo: true, precioMax: x.compra, costeTotal: null };
  // lo que queda por unidad vendida (tras comisión y correo) = neto + compra
  const ingresoUnidad = x.neto + x.compra;
  const tope = Math.floor(ingresoUnidad / (1 + margenMin / 100));
  const demanda = capacidadVentaDia(x.destino);
  const unidades = Math.min(demanda, unidadesHasta(ofertas, tope));
  if (unidades < 1) return null;
  const compra = costeComprar(ofertas, unidades);
  const beneficio = compra.n * ingresoUnidad - compra.total;
  if (compra.n < 1 || beneficio <= 0) return null;
  return {
    ...x, compra: Math.min(...ofertas.filter((o) => o.cantidad > 0).map((o) => o.precio)), unidades: compra.n, beneficio,
    neto: beneficio / compra.n, margen: beneficio / compra.total,
    orientativo: false, precioMax: compra.hastaPrecio, costeTotal: compra.total,
  };
}

export function arbitrajesConLibro(cands: Arbitraje[], libro: Libro | null | undefined, margenMin: number): ArbitrajeReal[] {
  const out: ArbitrajeReal[] = [];
  for (const c of cands) {
    const x = arbitrajeConLibro(c, libro, margenMin);
    if (x) out.push(x);
  }
  return out.sort((a, b) => b.beneficio - a.beneficio);
}

