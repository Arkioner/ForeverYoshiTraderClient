import { tr } from './i18n';
import { CASAS, CASA_IDS, type CasaId, type Objeto, type Resumen, type Vigilado } from './tipos';

export const CORREO_POR_PILA = 30; // cobre
export const PILA_APROX = 20;

export type Nivel = 'alta' | 'media' | 'baja';

export function ventasDia(r: Resumen): number {
  return r.horas_tot > 0 ? (r.vend_tot / r.horas_tot) * 24 : 0;
}

export function precioVentaMedio(r: Resumen): number | null {
  return r.vend_tot > 0 ? r.oro_tot / r.vend_tot : null;
}

export function tasaVenta(r: Resumen): number | null {
  const den = r.vend_tot + r.cad_tot + r.canc_tot;
  return den > 0 ? r.vend_tot / den : null;
}

/** Parte de las ventas diarias que se considera prudente vender/fabricar al día sin hundir el precio (como en Fabricar y compras al vendedor). */
export const FRACCION_PRUDENTE = 0.25;

/** Unidades al día que puedes vender sin hundir el precio: el 25 % de las ventas/día (mínimo 1 si se vende al menos una al día). 0 = se vende menos de una al día. */
export function capacidadVentaDia(r: Resumen): number {
  const vd = ventasDia(r);
  return vd < 1 ? 0 : Math.max(1, Math.floor(vd * FRACCION_PRUDENTE));
}

/** Unidades que puedes comprar sin que el precio suba más de un 10 % sobre el mínimo (la profundidad). */
export function capacidadCompra(r: Resumen): number {
  return Math.max(0, Math.floor(r.profundidad));
}

export function oroDia(r: Resumen): number {
  const p = precioVentaMedio(r);
  if (p === null) return 0;
  return ventasDia(r) * p * (1 - CASAS[r.casa].comision);
}

export function edadMs(r: Resumen, ahora: number): number {
  return ahora - new Date(r.t_foto).getTime();
}

/** Nivel de fiabilidad como número para ordenar (alta 3, media 2, baja 1). */
export const nivelFiab = (r: Resumen): number => ({ alta: 3, media: 2, baja: 1 })[fiabilidad(r).nivel];

export function fiabilidad(r: Resumen): { nivel: Nivel; motivo: string } {
  const totalDud = r.vend_tot + r.dud_tot;
  const pctDud = totalDud > 0 ? r.dud_tot / totalDud : 0;
  let nivel: Nivel = 'baja';
  if (r.horas_tot >= 72 && r.of_vend_tot >= 20 && r.dud_tot <= 0.2 * totalDud) nivel = 'alta';
  else if (r.horas_tot >= 12 && r.of_vend_tot >= 5) nivel = 'media';
  const etiqueta = nivel === 'alta' ? tr('Fiabilidad alta') : nivel === 'media' ? tr('Fiabilidad media') : tr('Fiabilidad baja');
  const motivo = [
    `${etiqueta}.`,
    tr('Horas de datos: {n} (alta pide 72 o más, media 12 o más).', { n: r.horas_tot.toFixed(0) }),
    tr('Subastas vendidas: {n} (alta pide 20 o más, media 5 o más).', { n: r.of_vend_tot }),
    tr('Ventas dudosas: {n} % (alta pide 20 % o menos).', { n: (pctDud * 100).toFixed(0) }),
  ].join(' ');
  return { nivel, motivo };
}

export function esFiable(r: Resumen): boolean {
  return fiabilidad(r).nivel !== 'baja';
}

export interface Arbitraje {
  item: number;
  origen: Resumen;
  destino: Resumen;
  compra: number;
  venta: number;
  ventaPorMediana: boolean;
  correo: number;
  neto: number;
  margen: number;
  unidades: number;
  beneficio: number;
}

export function correoUnidad(apilable: boolean): number {
  return apilable ? CORREO_POR_PILA / PILA_APROX : CORREO_POR_PILA;
}

export function arbitraje(origen: Resumen | undefined, destino: Resumen | undefined, apilable: boolean): Arbitraje | null {
  if (!origen || !destino) return null;
  if (origen.casa === destino.casa) return null;
  if (origen.precio_min === null || origen.precio_min <= 0 || origen.listadas <= 0) return null;
  const medio = precioVentaMedio(destino);
  const venta = medio ?? destino.mediana;
  if (venta === null || venta <= 0) return null;
  const correo = correoUnidad(apilable);
  const compra = origen.precio_min;
  const neto = venta * (1 - CASAS[destino.casa].comision) - compra - correo;
  const unidades = Math.max(0, Math.min(origen.profundidad, capacidadVentaDia(destino)));
  return {
    item: origen.item,
    origen,
    destino,
    compra,
    venta,
    ventaPorMediana: medio === null,
    correo,
    neto,
    margen: neto / compra,
    unidades,
    beneficio: neto * unidades,
  };
}

/** Precio máximo de compra recomendado, usando la casa donde mejor se vende. */
export function precioMaximoCompra(
  filas: Partial<Record<CasaId, Resumen>>,
  apilable: boolean,
): { precio: number; casa: CasaId; venta: number } | null {
  let mejor: { precio: number; casa: CasaId; venta: number } | null = null;
  for (const r of Object.values(filas)) {
    if (!r) continue;
    const venta = precioVentaMedio(r) ?? r.mediana;
    if (venta === null || venta <= 0) continue;
    const precio = (venta * (1 - CASAS[r.casa].comision) - correoUnidad(apilable)) / 1.1;
    if (!mejor || precio > mejor.precio) mejor = { precio, casa: r.casa, venta };
  }
  return mejor;
}

export function normalizar(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** ¿El nombre del objeto (en español o en inglés, sea cual sea el idioma activo) contiene el texto ya normalizado? */
export function coincideNombre(o: { nombre: string | null; nombre_en?: string | null } | null | undefined, q: string): boolean {
  if (!o) return false;
  return (!!o.nombre && normalizar(o.nombre).includes(q)) || (!!o.nombre_en && normalizar(o.nombre_en).includes(q));
}

export interface VentaAlVendedor {
  r: Resumen;
  precioSubasta: number;
  paga: number;
  beneficioUnidad: number;
  unidades: number;
  beneficioTotal: number;
}

/** Objetos que en subasta cuestan menos de lo que paga el vendedor. */
export function ventasAlVendedor(resumenes: Resumen[], objetos: Map<number, Objeto>, minTotal: number): VentaAlVendedor[] {
  const out: VentaAlVendedor[] = [];
  for (const r of resumenes) {
    if (r.precio_min === null || r.precio_min <= 0 || r.listadas <= 0) continue;
    const paga = objetos.get(r.item)?.vendedor;
    if (!paga || paga <= r.precio_min) continue;
    const beneficioUnidad = paga - r.precio_min;
    const beneficioTotal = beneficioUnidad * r.profundidad;
    if (beneficioTotal < minTotal) continue;
    out.push({ r, precioSubasta: r.precio_min, paga, beneficioUnidad, unidades: r.profundidad, beneficioTotal });
  }
  return out.sort((a, b) => b.beneficioTotal - a.beneficioTotal);
}

export interface CompraAlVendedor {
  r: Resumen;
  compra: number;
  limitado: boolean;
  ventaMedia: number;
  neto: number;
  margen: number;
  ventasDia: number;
  unidades: number;
  oroDia: number;
}

/**
 * Objetos que un vendedor vende y que en subasta se venden bien por encima de su precio.
 * `confirmados`: precio real de vendedor por objeto (los que el addon vio en un vendedor y los de las recetas).
 */
export function comprasAlVendedor(
  resumenes: Resumen[],
  soloFiable: boolean,
  confirmados: Map<number, { precio: number; limitado: boolean }>,
): CompraAlVendedor[] {
  const out: CompraAlVendedor[] = [];
  for (const r of resumenes) {
    const conf = confirmados.get(r.item);
    if (!conf) continue;
    const compra = conf.precio;
    if (!compra || compra <= 0) continue;
    const vm = precioVentaMedio(r);
    if (vm === null) continue;
    const com = 1 - CASAS[r.casa].comision;
    if (!(vm * com > compra * 1.2)) continue;
    const vd = ventasDia(r);
    if (vd < 4) continue;
    if (soloFiable && !esFiable(r)) continue;
    const base = r.precio_min !== null && r.precio_min > 0 ? Math.min(vm, r.precio_min) : vm;
    const neto = base * com - compra;
    if (neto <= 0) continue;
    const unidades = Math.floor(vd * 0.25);
    out.push({ r, compra, limitado: !!conf?.limitado, ventaMedia: vm, neto, margen: neto / compra, ventasDia: vd, unidades, oroDia: neto * unidades });
  }
  return out.sort((a, b) => b.oroDia - a.oroDia);
}

export interface EstadoVigilado {
  v: Vigilado;
  /** precio mínimo actual que cuenta (null si no hay datos) */
  actual: number | null;
  /** casa de la que sale `actual` */
  casa: CasaId | null;
  /** hora del dato (t_foto) */
  t: string | null;
  salta: boolean;
}

/** Precio actual de un vigilado (la casa indicada, o el menor/mayor de ambas según el sentido) y si salta su alerta. */
export function estadoVigilado(v: Vigilado, porCasa: Map<number, Map<number, Resumen>>): EstadoVigilado {
  const casas = v.casa ? [v.casa] : CASA_IDS;
  let mejor: Resumen | null = null;
  for (const c of casas) {
    const r = porCasa.get(c)?.get(v.item);
    if (!r || r.precio_min === null || r.precio_min <= 0) continue;
    if (!mejor || (v.sentido === 'baja' ? r.precio_min < mejor.precio_min! : r.precio_min > mejor.precio_min!)) mejor = r;
  }
  const actual = mejor?.precio_min ?? null;
  const salta = actual !== null && v.precio !== null && (v.sentido === 'baja' ? actual <= v.precio : actual >= v.precio);
  return { v, actual, casa: mejor?.casa ?? null, t: mejor?.t_foto ?? null, salta };
}

/** Alertas (vigilados con precio objetivo) cuya condición se cumple ahora. */
export function alertasQueSaltan(vigilados: Vigilado[], porCasa: Map<number, Map<number, Resumen>>): EstadoVigilado[] {
  return vigilados.map((v) => estadoVigilado(v, porCasa)).filter((e) => e.salta);
}

/** Color de la frescura de un dato: ok < 90 min, aviso < 3 h, mal más viejo. */
export function claseEdad(ms: number): 'ok' | 'aviso' | 'mal' {
  return ms < 90 * 60000 ? 'ok' : ms < 3 * 3600000 ? 'aviso' : 'mal';
}

/** Antigüedad de la última foto de cada casa y horas de histórico guardado (null si no hay estado). */
export function estadoDatos(
  estado: { casa: CasaId; ultima_foto: string; desde: string }[],
  ahora: number,
): { fotos: { id: CasaId; ms: number }[]; historicoH: number | null } {
  const fotos: { id: CasaId; ms: number }[] = [];
  if (!estado.length) return { fotos, historicoH: null };
  const desde = Math.min(...estado.map((e) => new Date(e.desde).getTime()));
  for (const id of CASA_IDS) {
    const filas = estado.filter((e) => e.casa === id);
    if (filas.length) fotos.push({ id, ms: ahora - Math.min(...filas.map((e) => new Date(e.ultima_foto).getTime())) });
  }
  return { fotos, historicoH: (ahora - desde) / 3600000 };
}

/** A partir de cuánto retraso una fuente de la API (una foto por hora) se da por parada. */
export const FUENTE_PARADA_MS = 3 * 3600000;

export interface FuenteParada { casa: CasaId; tipo: 'c' | 'i'; ms: number }

/**
 * Fuentes de la API (casa + apilables / objetos sueltos) cuya última foto tiene más de 3 h, de más a menos retraso.
 * `todas` = no entra ninguna (lo normal entonces es que el PC o Docker hayan estado apagados); si solo fallan
 * algunas, esa fuente está atascada aunque el resto de la web parezca al día.
 */
export function fuentesParadas(
  estado: { casa: CasaId; tipo: 'c' | 'i'; ultima_foto: string }[],
  ahora: number,
): { paradas: FuenteParada[]; todas: boolean } {
  const paradas: FuenteParada[] = [];
  let validas = 0;
  for (const e of estado) {
    const t = new Date(e.ultima_foto).getTime();
    if (!Number.isFinite(t)) continue;
    validas++;
    if (ahora - t > FUENTE_PARADA_MS) paradas.push({ casa: e.casa, tipo: e.tipo, ms: ahora - t });
  }
  paradas.sort((x, y) => y.ms - x.ms);
  return { paradas, todas: validas > 0 && paradas.length === validas };
}

/** Todas las oportunidades de arbitraje entre las dos casas (sin filtrar). */
export function arbitrajesEntreCasas(porCasa: Map<number, Map<number, Resumen>>, objetos: Map<number, Objeto>): Arbitraje[] {
  const out: Arbitraje[] = [];
  const h = porCasa.get(113);
  const a = porCasa.get(116);
  if (!h || !a) return out;
  for (const [item, rh] of h) {
    const ra = a.get(item);
    if (!ra) continue;
    const apil = objetos.get(item)?.apilable ?? rh.tipo === 'c';
    for (const x of [arbitraje(rh, ra, apil), arbitraje(ra, rh, apil)]) if (x) out.push(x);
  }
  return out;
}

/** Filtros por defecto de Oportunidades: margen mínimo (%), ventas/día mínimas en destino y fiabilidad; de más a menos beneficio. */
export function filtrarArbitrajes(todas: Arbitraje[], margenMin = 20, ventasMin = 2, soloFiable = true): Arbitraje[] {
  return todas
    .filter((x) => x.neto > 0 && x.unidades >= 1 && x.margen * 100 >= margenMin && ventasDia(x.destino) >= ventasMin &&
      (!soloFiable || fiabilidad(x.destino).nivel !== 'baja'))
    .sort((p, q) => q.beneficio - p.beneficio);
}

export interface OrdenMinima {
  casa: CasaId;
  item: number;
  lado: 'comprar' | 'vender';
  precio: number;
  cantidad: number;
  hecha: number;
  oro_max: number | null;
  caduca: string;
  estado: string;
}

export function ordenEstaActiva(o: { estado: string; caduca: string }, ahora: number): boolean {
  return o.estado === 'activa' && new Date(o.caduca).getTime() >= ahora;
}

/** Oro que dejan comprometido las compras activas (limitado por su tope de oro). */
export function oroComprometido(activas: OrdenMinima[]): number {
  return activas
    .filter((o) => o.lado === 'comprar')
    .reduce((s, o) => s + Math.min(o.precio * Math.max(0, o.cantidad - o.hecha), o.oro_max ?? Infinity), 0);
}

export interface ResumenOrdenes {
  activas: number;
  comprometido: number;
  /** compras cuyo precio actual está por encima del límite */
  imposibles: number;
  /** activas que caducan en menos de 6 h */
  caducanPronto: number;
}

export function resumenOrdenes(ordenes: OrdenMinima[], porCasa: Map<number, Map<number, Resumen>>, ahora: number): ResumenOrdenes {
  const activas = ordenes.filter((o) => ordenEstaActiva(o, ahora));
  let imposibles = 0;
  let caducanPronto = 0;
  for (const o of activas) {
    const p = porCasa.get(o.casa)?.get(o.item)?.precio_min;
    if (o.lado === 'comprar' && typeof p === 'number' && p > o.precio) imposibles++;
    if (new Date(o.caduca).getTime() - ahora < 6 * 3600000) caducanPronto++;
  }
  return { activas: activas.length, comprometido: oroComprometido(activas), imposibles, caducanPronto };
}
