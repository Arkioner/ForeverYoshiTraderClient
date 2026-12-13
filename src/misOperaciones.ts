import { filasDelPeriodo, referenciasDeposito, depositoDe, type Periodo } from './balance';
import { CORTE_CANTIDAD_VENTA, type RecetaCoste } from './gananciaObjeto';
import type { Buzon, CasaId } from './tipos';

/** Unidades y cobre de un grupo de operaciones. */
export interface UdDinero { unidades: number; dinero: number }
const vacio = (): UdDinero => ({ unidades: 0, dinero: 0 });

export interface UltimaOp { t: string; precioUd: number }

/** Una fabricación que se comió unidades de un material: el producto salió de la receta, no de compras. */
export interface UsoFabricar {
  /** objeto fabricado */
  producto: number;
  nombre: string;
  /** unidades del producto fabricadas (vendidas por encima de lo comprado) */
  fabricadas: number;
  /** unidades de este material que consumió */
  usadas: number;
  /** beneficio consolidado del producto (null si no se puede valorar) */
  beneficio: number | null;
}

export interface OperacionesObjeto {
  item: number;
  nombre: string;
  // --- compras (en el periodo) ---
  /** compras en subasta */
  compradasUd: number;
  gastado: number;
  /** cobre por unidad de tus compras en subasta del periodo, null si no hay */
  precioMedioCompra: number | null;
  ultimaCompra: UltimaOp | null;
  compradasPorCasa: Record<CasaId, UdDinero>;
  vendedorCompradasUd: number;
  vendedorGastado: number;
  // --- ventas en subasta (en el periodo) ---
  vendidasUd: number;
  /** lo que llegó al buzón (ya sin comisión) */
  ingresado: number;
  /** antes de comisión (ingresado + comisiones) */
  bruto: number;
  comision: number;
  precioMedioVentaNeto: number | null;
  precioMedioVentaBruto: number | null;
  ultimaVenta: UltimaOp | null;
  vendidasPorCasa: Record<CasaId, UdDinero>;
  vendedorVendidasUd: number;
  vendedorIngresado: number;
  /** ventas antiguas de un objeto en montones guardadas como 1 unidad: apartadas (no cuentan en unidades ni ingresado) */
  ventasDudosas: number;
  ingresadoDudoso: number;
  /** solo hay ventas dudosas: se enseñan sus cifras con aviso y no cuentan en los totales */
  cantidadDudosa: boolean;
  // --- subastas perdidas ---
  perdidas: number;
  depositosPerdidos: number;
  sinDeposito: number;
  // --- beneficio consolidado ---
  /** coste medio ponderado de todas tus compras (subasta y vendedor) del historial del personaje */
  costeMedio: number | null;
  /** unidades vendidas (subasta + vendedor) sobre las que se calcula el beneficio */
  unidadesVendidas: number;
  /** vendidas que tienen compras tuyas detrás */
  unidadesConCompra: number;
  /** vendidas por encima de lo comprado (botín o fabricado) */
  unidadesExceso: number;
  /** de ellas, las que no se han podido valorar: quedan fuera del beneficio */
  unidadesSinCoste: number;
  /** coste de lo vendido: unidades × coste medio (+ el exceso al coste dado) */
  costeVendido: number;
  /** ingresado de lo valorado − coste de lo vendido − depósitos perdidos; null si no hay nada valorable */
  beneficio: number | null;
  /** beneficio / (coste de lo vendido + depósitos), null sin inversión */
  margen: number | null;
  // --- sin vender (estimación) ---
  /** compradas − vendidas − usadas en fabricar, en todo el historial (si > 0) */
  sinVenderUd: number;
  /** compradas − vendidas en todo el historial (si > 0), antes de descontar lo usado en fabricar */
  sinVenderBrutoUd: number;
  /** de lo comprado y no vendido, lo que se fue en fabricar productos ya vendidos */
  usadasFabricarUd: number;
  /** lo que consumieron las fabricaciones de más allá de lo que compraste (venía de botín u otras fuentes) */
  usadasFabricarSinCompraUd: number;
  /** fabricaciones que usaron este material (unidades sin recortar a lo comprado) */
  fabricaciones: UsoFabricar[];
  /** sinVender × coste medio */
  costeInmovilizado: number;
  /** hay ventas dudosas en el historial: lo sin vender puede estar sobrestimado */
  sinVenderIncierto: boolean;
  ultimaOperacion: string;
}

export interface OpcionesOperaciones {
  ahoraMs: number;
  /** por defecto todo el historial */
  periodo?: Periodo;
  pj?: string | null;
  apilable?: (item: number) => boolean | null;
  /** coste por unidad de lo vendido por encima de lo comprado (material si se fabrica, 0 si botín); null = desconocido */
  costeSinCompra?: (item: number) => number | null;
  /** receta con la que se fabricó un objeto vendido por encima de lo comprado; null si no se fabrica */
  recetaSinCompra?: (item: number) => RecetaCoste | null;
}

const clave = (nombre: string) => nombre.trim().toLowerCase();

interface Acc {
  nombre: string;
  compradas: UdDinero; compPorCasa: Record<CasaId, UdDinero>; ultCompra: UltimaOp | null;
  vc: UdDinero;
  vendidas: UdDinero; bruto: number; comision: number; vendPorCasa: Record<CasaId, UdDinero>; ultVenta: UltimaOp | null;
  vv: UdDinero;
  dudosas: number; ingDudoso: number;
  perdidas: number; depositos: number; sinDeposito: number;
  ultima: string;
  ops: number;
}
const nuevo = (nombre: string): Acc => ({
  nombre, compradas: vacio(), compPorCasa: { 113: vacio(), 116: vacio() }, ultCompra: null, vc: vacio(),
  vendidas: vacio(), bruto: 0, comision: 0, vendPorCasa: { 113: vacio(), 116: vacio() }, ultVenta: null, vv: vacio(),
  dudosas: 0, ingDudoso: 0, perdidas: 0, depositos: 0, sinDeposito: 0, ultima: '', ops: 0,
});

/** Tipos que cuentan como operaciones del objeto. */
export const TIPOS_OPERACION = new Set<Buzon['tipo']>(['vendida', 'comprada', 'vendedor_venta', 'vendedor_compra', 'caducada', 'cancelada']);

/**
 * Cruce de compras y ventas por objeto. Pura.
 * Cuenta todo el historial del personaje para el coste medio y lo que queda sin vender; el periodo (si se da)
 * recorta lo que se enseña como compradas, vendidas y beneficio.
 * Beneficio consolidado = solo unidades ya vendidas: ingresado neto − coste medio de tus compras × unidades vendidas − depósitos perdidos.
 */
/**
 * Consumo de materiales por fabricaciones ya vendidas. Para cada objeto con unidades vendidas (solo cantidades fiables)
 * por encima de las compradas, se supone fabricado con su receta: consumo = exceso × n / cantidad de la receta.
 * Un nivel de cadena más: lo que otras fabricaciones consumieron de un material y no compraste se trata como fabricado.
 */
function consumoFabricaciones(hist: Map<number, Acc>, receta: (item: number) => RecetaCoste | null): { consumo: Map<number, number>; usos: Map<number, UsoFabricar[]> } {
  let consumo = new Map<number, number>();
  let usos = new Map<number, UsoFabricar[]>();
  for (let ronda = 0; ronda < 3; ronda++) {
    const nConsumo = new Map<number, number>();
    const nUsos = new Map<number, UsoFabricar[]>();
    for (const item of new Set([...hist.keys(), ...consumo.keys()])) {
      const a = hist.get(item);
      const ventas = a ? a.vendidas.unidades + a.vv.unidades : 0;
      const compras = a ? a.compradas.unidades + a.vc.unidades : 0;
      const exceso = ventas + (consumo.get(item) ?? 0) - compras;
      if (exceso <= 1e-9) continue;
      const rc = receta(item);
      if (!rc || rc.cantidad <= 0) continue;
      for (const [mat, n] of rc.mats) {
        const usadas = (exceso * n) / rc.cantidad;
        nConsumo.set(mat, (nConsumo.get(mat) ?? 0) + usadas);
        const l = nUsos.get(mat) ?? nUsos.set(mat, []).get(mat)!;
        l.push({ producto: item, nombre: a?.nombre ?? '', fabricadas: exceso, usadas, beneficio: null });
      }
    }
    const igual = nConsumo.size === consumo.size && [...nConsumo].every(([k, v]) => Math.abs((consumo.get(k) ?? -1) - v) < 1e-9);
    consumo = nConsumo; usos = nUsos;
    if (igual) break;
  }
  return { consumo, usos };
}

export function operacionesPorObjeto(buzon: Buzon[], o: OpcionesOperaciones): OperacionesObjeto[] {
  const { delPj, filas } = filasDelPeriodo(buzon, o.ahoraMs, o.periodo ?? 'todo', o.pj ?? null);
  const estimar = referenciasDeposito(delPj);
  // el id del objeto solo viene en algunos correos: se reparte a todos los del mismo nombre
  const idDe = new Map<string, number>();
  for (const f of delPj) if (f.item !== null && !idDe.has(clave(f.nombre))) idDe.set(clave(f.nombre), f.item);
  const idFila = (f: Buzon) => f.item ?? idDe.get(clave(f.nombre)) ?? null;
  const enMontones = new Set<number>();
  for (const f of delPj) {
    const id = idFila(f);
    if (id !== null && (f.n >= 20 || o.apilable?.(id) === true)) enMontones.add(id);
  }

  const acumular = (lista: Buzon[]) => {
    const m = new Map<number, Acc>();
    for (const f of lista) {
      if (!TIPOS_OPERACION.has(f.tipo)) continue;
      const id = idFila(f);
      if (id === null) continue;
      const a = m.get(id) ?? m.set(id, nuevo(f.nombre)).get(id)!;
      a.ops++;
      if (f.t > a.ultima) a.ultima = f.t;
      const casa = f.casa === 113 || f.casa === 116 ? f.casa : null;
      switch (f.tipo) {
        case 'comprada':
          if (f.n <= 0) break;
          a.compradas.unidades += f.n; a.compradas.dinero += f.dinero;
          if (casa) { a.compPorCasa[casa].unidades += f.n; a.compPorCasa[casa].dinero += f.dinero; }
          if (!a.ultCompra || f.t > a.ultCompra.t) a.ultCompra = { t: f.t, precioUd: f.dinero / f.n };
          break;
        case 'vendedor_compra':
          if (f.n <= 0) break;
          a.vc.unidades += f.n; a.vc.dinero += f.dinero;
          if (!a.ultCompra || f.t > a.ultCompra.t) a.ultCompra = { t: f.t, precioUd: f.dinero / f.n };
          break;
        case 'vendida':
          if (f.n === 1 && enMontones.has(id) && Date.parse(f.subido ?? f.t) < CORTE_CANTIDAD_VENTA) { a.dudosas++; a.ingDudoso += f.dinero; break; }
          if (f.n <= 0) break;
          a.vendidas.unidades += f.n; a.vendidas.dinero += f.dinero;
          a.bruto += f.dinero + (f.comision ?? 0); a.comision += f.comision ?? 0;
          if (casa) { a.vendPorCasa[casa].unidades += f.n; a.vendPorCasa[casa].dinero += f.dinero; }
          if (!a.ultVenta || f.t > a.ultVenta.t) a.ultVenta = { t: f.t, precioUd: f.dinero / f.n };
          break;
        case 'vendedor_venta':
          if (f.n <= 0) break;
          a.vv.unidades += f.n; a.vv.dinero += f.dinero;
          if (!a.ultVenta || f.t > a.ultVenta.t) a.ultVenta = { t: f.t, precioUd: f.dinero / f.n };
          break;
        case 'caducada': case 'cancelada': {
          a.perdidas++;
          const d = depositoDe(f, estimar);
          if (d === null) a.sinDeposito++; else a.depositos += d;
          break;
        }
        default: break;
      }
    }
    return m;
  };

  const hist = acumular(delPj);
  const per = o.periodo && o.periodo !== 'todo' ? acumular(filas) : hist;
  const { consumo, usos } = o.recetaSinCompra ? consumoFabricaciones(hist, o.recetaSinCompra) : { consumo: new Map<number, number>(), usos: new Map<number, UsoFabricar[]>() };
  const out: OperacionesObjeto[] = [];
  for (const [item, p] of per) {
    const h = hist.get(item) ?? p;
    const comprasHistUd = h.compradas.unidades + h.vc.unidades;
    const costeMedio = comprasHistUd > 0 ? (h.compradas.dinero + h.vc.dinero) / comprasHistUd : null;

    const cantidadDudosa = p.vendidas.unidades === 0 && p.vv.unidades === 0 && p.dudosas > 0;
    const unidadesVendidas = cantidadDudosa ? p.dudosas : p.vendidas.unidades + p.vv.unidades;
    const ingresadoTotal = cantidadDudosa ? p.ingDudoso : p.vendidas.dinero + p.vv.dinero;
    const unidadesConCompra = costeMedio === null ? 0 : Math.min(unidadesVendidas, comprasHistUd);
    const unidadesExceso = unidadesVendidas - unidadesConCompra;
    const costeExc = unidadesExceso > 0 ? (o.costeSinCompra?.(item) ?? null) : 0;
    const unidadesSinCoste = costeExc === null ? unidadesExceso : 0;
    const valoradas = unidadesVendidas - unidadesSinCoste;
    const ingresadoValorado = unidadesVendidas > 0 ? ingresadoTotal * (valoradas / unidadesVendidas) : 0;
    const costeVendido = unidadesConCompra * (costeMedio ?? 0) + (costeExc === null ? 0 : unidadesExceso * costeExc);
    const invertido = costeVendido + p.depositos;
    const beneficio = valoradas > 0 || p.depositos > 0 ? ingresadoValorado - invertido : null;

    const vendidasHist = h.vendidas.unidades + h.vv.unidades;
    const sinVenderBrutoUd = Math.max(comprasHistUd - vendidasHist, 0);
    const consumido = consumo.get(item) ?? 0;
    const usadasFabricarUd = Math.min(consumido, sinVenderBrutoUd);
    const sinVenderUd = sinVenderBrutoUd - usadasFabricarUd;

    out.push({
      item, nombre: p.nombre,
      compradasUd: p.compradas.unidades, gastado: p.compradas.dinero,
      precioMedioCompra: p.compradas.unidades > 0 ? p.compradas.dinero / p.compradas.unidades : null,
      ultimaCompra: p.ultCompra,
      compradasPorCasa: { 113: { ...p.compPorCasa[113] }, 116: { ...p.compPorCasa[116] } },
      vendedorCompradasUd: p.vc.unidades, vendedorGastado: p.vc.dinero,
      vendidasUd: cantidadDudosa ? p.dudosas : p.vendidas.unidades,
      ingresado: cantidadDudosa ? p.ingDudoso : p.vendidas.dinero,
      bruto: cantidadDudosa ? p.ingDudoso : p.bruto, comision: p.comision,
      precioMedioVentaNeto: unidadesVendidasSub(p, cantidadDudosa) > 0 ? (cantidadDudosa ? p.ingDudoso : p.vendidas.dinero) / unidadesVendidasSub(p, cantidadDudosa) : null,
      precioMedioVentaBruto: unidadesVendidasSub(p, cantidadDudosa) > 0 ? (cantidadDudosa ? p.ingDudoso : p.bruto) / unidadesVendidasSub(p, cantidadDudosa) : null,
      ultimaVenta: p.ultVenta,
      vendidasPorCasa: { 113: { ...p.vendPorCasa[113] }, 116: { ...p.vendPorCasa[116] } },
      vendedorVendidasUd: p.vv.unidades, vendedorIngresado: p.vv.dinero,
      ventasDudosas: p.dudosas, ingresadoDudoso: p.ingDudoso, cantidadDudosa,
      perdidas: p.perdidas, depositosPerdidos: p.depositos, sinDeposito: p.sinDeposito,
      costeMedio, unidadesVendidas, unidadesConCompra, unidadesExceso, unidadesSinCoste,
      costeVendido, beneficio, margen: beneficio !== null && invertido > 0 ? beneficio / invertido : null,
      sinVenderUd, sinVenderBrutoUd, usadasFabricarUd, usadasFabricarSinCompraUd: Math.max(consumido - usadasFabricarUd, 0),
      fabricaciones: (usos.get(item) ?? []).map((u) => ({ ...u })),
      costeInmovilizado: costeMedio === null ? 0 : sinVenderUd * costeMedio,
      sinVenderIncierto: h.dudosas > 0,
      ultimaOperacion: p.ultima,
    });
  }
  // beneficio de cada producto fabricado, para explicarlo en la tarjeta del material
  const beneficioDe = new Map(out.map((f) => [f.item, f.beneficio]));
  for (const f of out) for (const u of f.fabricaciones) { u.beneficio = beneficioDe.get(u.producto) ?? null; if (!u.nombre) u.nombre = out.find((x) => x.item === u.producto)?.nombre ?? ''; }
  return out;
}

function unidadesVendidasSub(p: Acc, dudosa: boolean): number {
  return dudosa ? p.dudosas : p.vendidas.unidades;
}

export interface TotalOperaciones {
  gastado: number;
  ingresado: number;
  beneficio: number;
  invertido: number;
  margen: number | null;
  costeInmovilizado: number;
  /** objetos fuera del beneficio (cantidad dudosa o sin coste conocido) */
  excluidos: number;
}

/** Totales de una lista de objetos; los de cantidad dudosa no entran en beneficio ni margen. */
export function totalOperaciones(filas: OperacionesObjeto[]): TotalOperaciones {
  const t: TotalOperaciones = { gastado: 0, ingresado: 0, beneficio: 0, invertido: 0, margen: null, costeInmovilizado: 0, excluidos: 0 };
  for (const f of filas) {
    t.gastado += f.gastado + f.vendedorGastado;
    t.ingresado += f.cantidadDudosa ? 0 : f.ingresado + f.vendedorIngresado;
    t.costeInmovilizado += f.costeInmovilizado;
    if (f.cantidadDudosa || f.beneficio === null) { t.excluidos++; continue; }
    if (f.unidadesSinCoste > 0) t.excluidos++;
    t.beneficio += f.beneficio;
    t.invertido += f.costeVendido + f.depositosPerdidos;
  }
  t.margen = t.invertido > 0 ? t.beneficio / t.invertido : null;
  return t;
}

/** Ganancia por unidad de vender ahora a `precioMin` en una casa con esa comisión, frente a tu coste medio. */
export function gananciaVenderAhora(precioMin: number, comision: number, costeUd: number): number {
  return precioMin * (1 - comision) - costeUd;
}

/** Últimas operaciones del objeto, de la más reciente a la más antigua. */
export function ultimasOperaciones(filas: Buzon[], n: number): Buzon[] {
  return filas.filter((f) => TIPOS_OPERACION.has(f.tipo)).sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : 0)).slice(0, n);
}
