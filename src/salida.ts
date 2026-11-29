import { capacidadVentaDia } from './calculos';
import { leerLS, guardarLS } from './almacen';
import { precioRealista } from './existencias';
import { costeComprar, ofertasMaterial, type Oferta, type ResultadoCompra } from './libro';
import { RECETAS_ALQUIMIA, esApilable, planDeFilas, type FilaPlan, type Mercado, type OpcionVenta, type Plan, type Receta, type ResultadoReceta } from './fabricar';
import { CASAS, CASA_IDS, type CasaId } from './tipos';

/*
 * Modo "Dar salida a lo que tengo".
 *
 * Objetivo: sacar el máximo oro neto de las existencias comprando lo mínimo. Lo ya gastado es coste hundido, así que
 * un material propio "vale" lo que sacarías vendiéndolo suelto (neto tras comisión), contando solo lo que el
 * mercado absorbe en el plazo elegido. Fabricar solo compensa si da MÁS que eso (ganancia extra).
 *
 * Valor de un material propio: se venden las unidades de mejor a peor sitio (casas de subastas con su cupo de
 * `capacidadVentaDia × días`, y el vendedor sin límite). Con R unidades, vender suelto da `valorVentaSuelta(R)`.
 * Gastar k unidades en fabricar cuesta `valorVentaSuelta(R) - valorVentaSuelta(R - k)`: si tienes mucho más de lo que
 * el mercado absorbe, las unidades de más valen casi nada y es barato usarlas.
 *
 * Algoritmo voraz por fabricaciones (una fabricación = una tirada de la receta):
 *  1. Candidatas: cada receta permitida × casa donde el producto tiene mercado.
 *  2. Ganancia extra de la SIGUIENTE fabricación =
 *       ingreso neto del producto (precio prudente en esa casa, comisión incluida, solo las unidades que caben en el
 *       cupo de venta que queda)
 *     - coste de comprar los materiales que faltan (recorriendo el libro de ofertas; lo ya comprado no se repite)
 *     - valor de oportunidad de los materiales propios que gasta.
 *  3. Se elige la candidata con más ganancia extra (> 0) que use al menos una unidad propia y quepa en el presupuesto.
 *     Se repite esa misma receta mientras su ganancia no baje de la de la segunda mejor (bloque adaptativo); después
 *     solo se recalculan las candidatas que comparten material o producto con la que se ha usado.
 *  4. Se acaba cuando ninguna da ganancia > 0. Transmutaciones: como mucho una fabricación en total.
 *  5. Lo que sobra se reparte por sitios (cupo por día × plazo) para decir qué hacer con ello.
 *
 * Simplificaciones: el correo de los materiales propios no se cuenta; las pociones ya hechas que también son
 * material de alguna receta se tratan como material; las que no lo son se venden tal cual antes de fabricar (ocupan
 * cupo de venta).
 */

// ---------------------------------------------------------------- existencias a mano

const CLAVE_MANUAL = 'fyt.fab.salida.manual';

/** Objetos que son material o producto de alguna receta de alquimia. */
export const IDS_ALQUIMIA: Set<number> = (() => {
  const s = new Set<number>();
  for (const r of RECETAS_ALQUIMIA.recetas) {
    s.add(r.producto);
    for (const [id] of r.mats) s.add(id);
  }
  return s;
})();

/** Cantidades corregidas a mano (id -> unidades totales que tienes de verdad). */
export function leerManual(): Record<number, number> {
  try {
    const v = JSON.parse(leerLS(CLAVE_MANUAL, '{}')) as Record<string, unknown>;
    const out: Record<number, number> = {};
    for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && n >= 0 && Number.isFinite(n) && IDS_ALQUIMIA.has(Number(k))) out[Number(k)] = Math.floor(n);
    return out;
  } catch {
    return {};
  }
}

export function guardarManual(m: Record<number, number>) {
  guardarLS(CLAVE_MANUAL, JSON.stringify(m));
}

/** Lo que tienes: lo detectado por el addon, corregido con los ajustes a mano; solo objetos de alquimia. */
export function aplicarManual(detectado: Map<number, number>, manual: Record<number, number>): Map<number, number> {
  const out = new Map<number, number>();
  for (const [id, n] of detectado) if (IDS_ALQUIMIA.has(id) && n > 0) out.set(id, n);
  for (const [k, n] of Object.entries(manual)) {
    const id = Number(k);
    if (!IDS_ALQUIMIA.has(id)) continue;
    if (n > 0) out.set(id, n);
    else out.delete(id);
  }
  return out;
}

// ---------------------------------------------------------------- vender suelto

/** Un sitio donde vender un objeto: casa (o 0 = vendedor) con su precio y lo que aguanta en el plazo. */
export interface Escalon {
  casa: CasaId | 0;
  /** precio por unidad antes de comisión */
  precio: number;
  /** lo que te queda por unidad */
  neto: number;
  /** unidades que aguanta en el plazo (Infinity en el vendedor) */
  cantidad: number;
  /** unidades al día que aguanta (null en el vendedor) */
  porDia: number | null;
}

/** Sitios donde vender un objeto, del que más deja al que menos (más allá del vendedor no se mira). */
export function escalonesVenta(item: number, m: Mercado, dias: number, exigirVentas: boolean): Escalon[] {
  const out: Escalon[] = [];
  for (const c of CASA_IDS) {
    const r = m.porCasa.get(c)?.get(item);
    if (!r) continue;
    const cap = capacidadVentaDia(r);
    if (cap <= 0) continue;
    const p = precioRealista(r, m, exigirVentas);
    if (p === null) continue;
    out.push({ casa: c, precio: p, neto: p * (1 - CASAS[c].comision), cantidad: cap * dias, porDia: cap });
  }
  const v = m.objetos.get(item)?.vendedor;
  if (typeof v === 'number' && v > 0) out.push({ casa: 0, precio: v, neto: v, cantidad: Infinity, porDia: null });
  out.sort((a, b) => b.neto - a.neto);
  const i = out.findIndex((e) => e.cantidad === Infinity);
  return i >= 0 ? out.slice(0, i + 1) : out;
}

/** Lo que sacas vendiendo `n` unidades sueltas, de mejor a peor sitio (lo que no cabe no vale nada). */
export function valorVentaSuelta(esc: Escalon[], n: number): number {
  let total = 0;
  let resto = n;
  for (const e of esc) {
    if (resto <= 0) break;
    const q = Math.min(resto, e.cantidad);
    total += q * e.neto;
    resto -= q;
  }
  return total;
}

export interface Reparto {
  casa: CasaId | 0;
  n: number;
  precio: number;
  neto: number;
  /** unidades al día que poner (null en el vendedor) */
  porDia: number | null;
}

/** Qué hacer con `n` unidades de un objeto: repartos por sitio y lo que no cabe en el plazo (se guarda). */
export interface StockSalida {
  item: number;
  n: number;
  repartos: Reparto[];
  guardar: number;
  /** oro neto de los repartos */
  neto: number;
}

function repartir(item: number, n: number, esc: Escalon[], dias: number, cupo: Map<string, number>): StockSalida {
  const repartos: Reparto[] = [];
  let resto = n;
  let neto = 0;
  for (const e of esc) {
    if (resto <= 0) break;
    const clave = `${item}|${e.casa}`;
    const disp = e.casa === 0 ? Infinity : (cupo.get(clave) ?? e.cantidad);
    const q = Math.min(resto, disp);
    if (q <= 0) continue;
    if (e.casa !== 0) cupo.set(clave, disp - q);
    resto -= q;
    neto += q * e.neto;
    repartos.push({ casa: e.casa, n: q, precio: e.precio, neto: e.neto, porDia: e.casa === 0 ? null : Math.max(1, Math.min(e.porDia ?? q, Math.ceil(q / dias))) });
  }
  return { item, n, repartos, guardar: resto, neto };
}

// ---------------------------------------------------------------- cálculo

export interface EntradaSalida {
  /** recetas ya filtradas (nivel y "la tengo") con su cálculo de mercado */
  candidatas: ResultadoReceta[];
  /** lo que tienes (ya con los ajustes a mano) */
  existencias: Map<number, number>;
  mercado: Mercado;
  vendedor: Record<string, number>;
  /** días que estás dispuesto a esperar para vender */
  dias: number;
  /** oro máximo (cobre) para comprar lo que falta; Infinity = sin límite */
  presupuesto: number;
  /** solo fabricar con lo que ya tienes */
  noComprar: boolean;
  soloFiable: boolean;
  /** lo que enseñaba la web antes de actualizar (aviso de subida de precio) */
  anterior?: Mercado;
}

export interface FilaFabricar {
  receta: Receta;
  casa: CasaId;
  crafts: number;
  unidades: number;
  /** unidades que caben en el cupo de venta del plazo; el resto se guarda */
  vendibles: number;
  precio: number;
  neto: number;
  porDia: number;
  ingreso: number;
  /** coste estimado de comprar lo que falta para esta receta */
  compra: number;
  /** lo que sacarías vendiendo suelto el material propio que gasta */
  valorPropio: number;
  ganancia: number;
  propios: { id: number; n: number }[];
  comprados: { id: number; n: number }[];
}

export interface ResumenSalida {
  /** oro neto total que recuperas */
  total: number;
  /** por fabricar: ventas de lo fabricado menos lo que compras */
  fabricando: number;
  /** por vender materiales y otros objetos sueltos */
  sueltos: number;
  /** por vender pociones que ya tenías hechas */
  terminados: number;
  /** lo que sacarías vendiéndolo todo suelto */
  sueltoTodo: number;
  /** lo que ganas de más fabricando (frente a vender todo suelto) */
  extra: number;
  inversion: number;
  unidadesCompra: number;
  objetosCompra: number;
  valorPropio: number;
}

export interface ResultadoSalida {
  /** Plan con las filas a fabricar y la lista de la compra; sirve para fijarlo y crear órdenes */
  plan: Plan;
  filas: FilaFabricar[];
  terminados: StockSalida[];
  sobrante: StockSalida[];
  resumen: ResumenSalida;
}

interface Ev {
  gain: number;
  compra: number;
  propias: number;
  ingreso: number;
  vend: number;
  valor: number;
  det: { u: number; res: ResultadoCompra | null }[];
}

interface Cand {
  receta: Receta;
  opcion: OpcionVenta;
  casa: CasaId;
  precio: number;
  neto: number;
  prodKey: string;
  real: boolean;
  ofs: (Oferta[] | undefined)[];
  sucio: boolean;
  ev: Ev | null;
  crafts: number;
  orden: number;
  ingreso: number;
  compra: number;
  valorPropio: number;
  vendibles: number;
  mats: { compra: number; uds: number; vend: number; propias: number }[];
}

export function calcularSalida(e: EntradaSalida): ResultadoSalida {
  const m = e.mercado;
  const dias = Math.max(1, e.dias);
  const dineroInicial = e.noComprar ? 0 : e.presupuesto;
  const productos = new Set(RECETAS_ALQUIMIA.recetas.map((r) => r.producto));
  const ingredientes = new Set(RECETAS_ALQUIMIA.recetas.flatMap((r) => r.mats.map(([id]) => id)));
  const stock0 = new Map<number, number>();
  for (const [id, n] of e.existencias) if (n > 0 && IDS_ALQUIMIA.has(id)) stock0.set(id, n);
  const own = new Map(stock0);
  const gastado = new Map<number, Map<string, number>>();
  const cupo = new Map<string, number>();
  let dinero = dineroInicial;
  let transHecha = false;
  let contador = 0;

  const escCache = new Map<string, Escalon[]>();
  const esc = (id: number, exigir: boolean) => {
    const k = `${id}|${exigir ? 1 : 0}`;
    let v = escCache.get(k);
    if (!v) escCache.set(k, (v = escalonesVenta(id, m, dias, exigir)));
    return v;
  };

  // Pociones ya hechas que no son material de nada: se venden tal cual y ocupan cupo antes de fabricar.
  const terminados: StockSalida[] = [];
  for (const [id, n] of stock0) {
    if (!productos.has(id) || ingredientes.has(id)) continue;
    terminados.push(repartir(id, n, esc(id, true), dias, cupo));
    own.delete(id);
  }
  terminados.sort((a, b) => b.neto - a.neto);

  // Candidatas
  const cands: Cand[] = [];
  for (const r of e.candidatas) {
    if (r.opciones.length === 0) continue;
    for (const op of r.opciones) {
      if (e.soloFiable && op.fiab === 'baja') continue;
      const resumen = m.porCasa.get(op.casa)?.get(r.receta.producto);
      if (!resumen) continue;
      const precio = precioRealista(resumen, m, true);
      const cap = capacidadVentaDia(resumen);
      if (precio === null || cap <= 0) continue;
      const prodKey = `${r.receta.producto}|${op.casa}`;
      if (!cupo.has(prodKey)) cupo.set(prodKey, cap * dias);
      cands.push({
        receta: r.receta, opcion: op, casa: op.casa, precio, neto: precio * (1 - CASAS[op.casa].comision), prodKey,
        real: !op.orientativo && !!m.libro, ofs: [], sucio: true, ev: null,
        crafts: 0, orden: -1, ingreso: 0, compra: 0, valorPropio: 0, vendibles: 0,
        mats: r.receta.mats.map(() => ({ compra: 0, uds: 0, vend: 0, propias: 0 })),
      });
    }
  }
  const porMat = new Map<number, Cand[]>();
  const porProd = new Map<string, Cand[]>();
  for (const c of cands) {
    for (const [id] of c.receta.mats) porMat.set(id, [...(porMat.get(id) ?? []), c]);
    porProd.set(c.prodKey, [...(porProd.get(c.prodKey) ?? []), c]);
  }

  const ofertasBase = (c: Cand, i: number): Oferta[] => {
    let o = c.ofs[i];
    if (!o) {
      const [id] = c.receta.mats[i];
      const lib = c.real && m.libro ? ofertasMaterial(m.libro, id, c.casa, esApilable(m, id), e.vendedor[String(id)]) : null;
      if (lib) o = lib;
      else {
        const mat = c.opcion.mats[i];
        o = [{ origen: mat.origen, precio: mat.precio, coste: mat.coste, cantidad: mat.profundidad }];
      }
      c.ofs[i] = o;
    }
    return o;
  };
  const ofertasLibres = (c: Cand, i: number, id: number): Oferta[] => {
    const base = ofertasBase(c, i);
    const g = gastado.get(id);
    if (!g) return base;
    return base.map((o) => ({ ...o, cantidad: o.cantidad - (g.get(`${o.origen}|${o.precio}`) ?? 0) })).filter((o) => o.cantidad > 0);
  };
  const perdida = (id: number, R: number, u: number) => {
    const s = esc(id, false);
    return valorVentaSuelta(s, R) - valorVentaSuelta(s, R - u);
  };

  const evaluar = (c: Cand): Ev | null => {
    let compra = 0;
    let valor = 0;
    let propias = 0;
    const det: Ev['det'] = [];
    for (let i = 0; i < c.receta.mats.length; i++) {
      const [id, n] = c.receta.mats[i];
      const R = own.get(id) ?? 0;
      const u = Math.min(R, n);
      const falta = n - u;
      if (u > 0) { valor += perdida(id, R, u); propias += u; }
      let res: ResultadoCompra | null = null;
      if (falta > 0) {
        res = costeComprar(ofertasLibres(c, i, id), falta);
        if (res.falta > 0) return null;
        compra += res.total;
      }
      det.push({ u, res });
    }
    const vend = Math.min(c.receta.cantidad, cupo.get(c.prodKey) ?? 0);
    const ingreso = vend * c.neto;
    return { gain: ingreso - compra - valor, compra, propias, ingreso, vend, valor, det };
  };

  const elegible = (c: Cand): boolean => {
    const ev = c.ev;
    if (!ev || ev.gain <= 1e-9 || ev.propias <= 0 || ev.compra > dinero + 1e-9) return false;
    return !(c.receta.transmutacion && transHecha);
  };

  const aplicar = (c: Cand, ev: Ev) => {
    for (let i = 0; i < c.receta.mats.length; i++) {
      const [id] = c.receta.mats[i];
      const d = ev.det[i];
      own.set(id, (own.get(id) ?? 0) - d.u);
      const a = c.mats[i];
      a.propias += d.u;
      if (d.res) {
        a.compra += d.res.total;
        a.uds += d.res.n;
        const g = gastado.get(id) ?? new Map<string, number>();
        for (const u of d.res.usadas) {
          const k = `${u.origen}|${u.precio}`;
          g.set(k, (g.get(k) ?? 0) + u.q);
          if (u.origen === 'vendedor') a.vend += u.q;
        }
        gastado.set(id, g);
      }
    }
    c.crafts++;
    c.ingreso += ev.ingreso;
    c.compra += ev.compra;
    c.valorPropio += ev.valor;
    c.vendibles += ev.vend;
    cupo.set(c.prodKey, (cupo.get(c.prodKey) ?? 0) - ev.vend);
    dinero -= ev.compra;
    if (c.receta.transmutacion) transHecha = true;
    if (c.orden < 0) c.orden = contador++;
    for (const [id] of c.receta.mats) for (const o of porMat.get(id) ?? []) o.sucio = true;
    for (const o of porProd.get(c.prodKey) ?? []) o.sucio = true;
  };

  for (let guardia = 0; guardia < 50000; guardia++) {
    for (const c of cands) if (c.sucio) { c.ev = evaluar(c); c.sucio = false; }
    let mejor: Cand | null = null;
    let segunda = 0;
    for (const c of cands) {
      if (!elegible(c)) continue;
      const g = c.ev!.gain;
      if (!mejor || g > mejor.ev!.gain) {
        if (mejor) segunda = Math.max(segunda, mejor.ev!.gain);
        mejor = c;
      } else segunda = Math.max(segunda, g);
    }
    if (!mejor) break;
    // Bloque: repetimos la receta mientras siga ganando al menos como la segunda mejor.
    for (let i = 0; i < 50000; i++) {
      aplicar(mejor, mejor.ev!);
      mejor.ev = evaluar(mejor);
      mejor.sucio = false;
      if (!elegible(mejor) || mejor.ev!.gain < segunda) break;
    }
  }

  // ---- resultado
  const usadas = cands.filter((c) => c.crafts > 0).sort((a, b) => a.orden - b.orden);
  const filasPlan: FilaPlan[] = usadas.map((c) => {
    const unidades = c.crafts * c.receta.cantidad;
    const base = c.ingreso - c.compra - c.valorPropio;
    const mats = c.opcion.mats.map((mat, i) => {
      const a = c.mats[i];
      // "No pagues más de": lo que podrías pagar por unidad comprada sin que la receta deje de ganar a vender suelto.
      const noPagues = a.uds > 0 && a.vend * 2 < a.uds ? (base + a.compra) / a.uds : null;
      return { ...mat, noPagues };
    });
    const costeUnidad = (c.compra + c.valorPropio) / unidades;
    const beneficioUnidad = base / unidades;
    const opcion: OpcionVenta = {
      ...c.opcion, mats, casa: c.casa, precioVenta: c.precio, ventaNeta: c.ingreso / unidades, costeUnidad, beneficioUnidad,
      margen: costeUnidad > 0 ? beneficioUnidad / costeUnidad : 0, unidades, oroDia: base, inversion: c.compra,
    };
    return { receta: c.receta, opcion, unidades };
  });
  const plan = planDeFilas(filasPlan, { mercado: m, anterior: e.anterior, existencias: stock0 });

  const filas: FilaFabricar[] = usadas.map((c) => {
    const unidades = c.crafts * c.receta.cantidad;
    return {
      receta: c.receta, casa: c.casa, crafts: c.crafts, unidades, vendibles: c.vendibles, precio: c.precio, neto: c.neto,
      porDia: Math.max(1, Math.ceil(c.vendibles / dias)), ingreso: c.ingreso, compra: c.compra, valorPropio: c.valorPropio,
      ganancia: c.ingreso - c.compra - c.valorPropio,
      propios: c.receta.mats.map(([id], i) => ({ id, n: c.mats[i].propias })).filter((x) => x.n > 0),
      comprados: c.receta.mats.map(([id], i) => ({ id, n: c.mats[i].uds })).filter((x) => x.n > 0),
    };
  });

  // Lo que sobra: cada objeto repartido por sitios con lo que aguanta el mercado en el plazo.
  const sobrante: StockSalida[] = [];
  for (const [id, n] of own) {
    if (n <= 0) continue;
    sobrante.push(repartir(id, n, esc(id, false), dias, cupo));
  }
  sobrante.sort((a, b) => b.neto - a.neto || b.n - a.n);

  const valorPropio = usadas.reduce((s, c) => s + c.valorPropio, 0);
  const ingresoFab = usadas.reduce((s, c) => s + c.ingreso, 0);
  const sueltos = sobrante.reduce((s, x) => s + x.neto, 0);
  const terminadosNeto = terminados.reduce((s, x) => s + x.neto, 0);
  const fabricando = ingresoFab - plan.inversion;
  const total = fabricando + sueltos + terminadosNeto;
  const comprando = plan.compra.filter((l) => l.comprar > 0);
  return {
    plan, filas, terminados, sobrante,
    resumen: {
      total, fabricando, sueltos, terminados: terminadosNeto,
      sueltoTodo: sueltos + valorPropio + terminadosNeto,
      extra: fabricando - valorPropio,
      inversion: plan.inversion,
      unidadesCompra: comprando.reduce((s, l) => s + l.comprar, 0),
      objetosCompra: comprando.length,
      valorPropio,
    },
  };
}
