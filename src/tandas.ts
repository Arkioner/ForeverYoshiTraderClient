import type { Plan } from './fabricar';
import { precioTexto } from './formato';
import { tr } from './i18n';
import type { Buzon } from './tipos';

/** Producto previsto de una tanda (una fila del plan). Dinero en cobre. */
export interface PlanProducto {
  hechizo: number;
  item: number;
  nombre: string;
  casa: number;
  unidades: number;
  /** precio de venta previsto por unidad (antes de comisión) */
  precioVenta: number;
  /** lo que queda por unidad tras la comisión */
  netoUnidad: number;
  costeUnidad: number;
  /** beneficio previsto de la fila entera (por unidad × unidades) */
  beneficio: number;
}

export interface PlanMaterial {
  item: number;
  nombre: string;
  necesaria: number;
  yaTenias: number;
  comprar: number;
  /** precio medio previsto por unidad comprada (con correo si hay que moverla) */
  precioMedio: number;
  /** coste previsto de lo que hay que comprar */
  coste: number;
  noPagues: number | null;
}

/** Previsión completa y autocontenida de una tanda (columna `plan` de la tabla `tanda`). Formato en docs/datos.md. */
export interface PlanTanda {
  v: 1;
  /** cuándo se fijó el plan (ms) */
  t: number;
  productos: PlanProducto[];
  mats: PlanMaterial[];
  /** oro a gastar en comprar materiales */
  inversion: number;
  /** ventas previstas ya sin comisión */
  ingresoNeto: number;
  /** beneficio previsto del plan (cuenta también el valor de los materiales que ya tenías) */
  beneficio: number;
  /** previsión reconstruida con precios actuales (el plan se fijó antes de que existieran las tandas) */
  aproximado?: true;
  /** tanda sin previsión, para agrupar operaciones a mano */
  vacia?: true;
  /** plan de "Dar salida a lo que tengo": `inversion` es solo lo que se compra y `valorPropio` lo que valía lo propio que gasta */
  modo?: 'salida';
  /** valor (vendiéndolo suelto) del material propio que gasta el plan; solo con `modo: 'salida'` */
  valorPropio?: number;
}

export interface Tanda {
  id: number;
  creada: string;
  nombre: string;
  plan: PlanTanda;
  cerrada: string | null;
}

export const MARGEN_CREADA_MS = 10 * 60000;

export function planVacio(t: number): PlanTanda {
  return { v: 1, t, productos: [], mats: [], inversion: 0, ingresoNeto: 0, beneficio: 0, vacia: true };
}

/** Previsión de un plan de Fabricar. `nombre`: nombre del objeto por id. */
export function planATanda(plan: Plan, t: number, nombre: (id: number) => string, aproximado = false, salida?: { valorPropio: number }): PlanTanda {
  const productos: PlanProducto[] = plan.filas.filter((f) => f.unidades > 0).map((f) => ({
    hechizo: f.receta.hechizo,
    item: f.receta.producto,
    nombre: nombre(f.receta.producto),
    casa: f.opcion.casa,
    unidades: f.unidades,
    precioVenta: Math.round(f.opcion.precioVenta),
    netoUnidad: Math.round(f.opcion.ventaNeta),
    costeUnidad: Math.round(f.opcion.costeUnidad),
    beneficio: Math.round(f.opcion.beneficioUnidad * f.unidades),
  }));
  const mats: PlanMaterial[] = plan.compra.map((l) => ({
    item: l.id,
    nombre: nombre(l.id),
    necesaria: l.necesaria,
    yaTenias: l.tienes,
    comprar: l.comprar,
    precioMedio: Math.round(l.compra.medio),
    coste: Math.round(l.compra.total),
    noPagues: l.noPagues === null ? null : Math.floor(l.noPagues),
  }));
  const p: PlanTanda = {
    v: 1, t, productos, mats,
    inversion: Math.round(plan.inversion),
    ingresoNeto: Math.round(plan.filas.reduce((s, f) => s + (f.unidades > 0 ? f.opcion.ventaNeta * f.unidades : 0), 0)),
    beneficio: Math.round(plan.beneficio),
  };
  if (aproximado) p.aproximado = true;
  if (salida) { p.modo = 'salida'; p.valorPropio = Math.round(salida.valorPropio); }
  return p;
}

const dosDig = (n: number) => String(n).padStart(2, '0');
/** "29/11 02:45" en hora de Madrid. */
export function fechaCorta(ms: number): string {
  const p = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(ms);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? dosDig(0);
  return `${g('day')}/${g('month')} ${g('hour')}:${g('minute')}`;
}
export function nombrePorDefecto(ms: number): string {
  return tr('Tanda del {fecha}', { fecha: fechaCorta(ms) });
}

// ---------------------------------------------------------------- asignación

export interface OpTanda {
  fila: Buzon;
  item: number | null;
  /** asignada a mano */
  manual: boolean;
  /** la compra no cabe entera en lo previsto (o la venta supera las unidades previstas) */
  exceso: boolean;
}

export interface Asignacion {
  /** buzon id -> tanda id, o null si no es de ninguna */
  de: Map<number, number | null>;
  porTanda: Map<number, OpTanda[]>;
}

/** Tipos de buzón que cuentan para las tandas (el resto son botín, misiones, gastos varios y objetos gratis). */
export const TIPOS_TANDA = new Set<Buzon['tipo']>(['vendida', 'comprada', 'caducada', 'cancelada', 'vendedor_venta', 'vendedor_compra']);

/**
 * Reparte las operaciones del buzón entre las tandas. Primero mandan las asignaciones manuales (`manuales`: id de la
 * fila -> tanda, o null = de ninguna). El resto se enlaza solo, por orden de tiempo y de más antigua a más nueva tanda:
 * las compras hasta cubrir lo que había que comprar de ese material y las ventas hasta cubrir las unidades previstas.
 */
export function asignar(
  tandas: Tanda[],
  buzon: Buzon[],
  manuales: Map<number, number | null>,
  idPorNombre?: (nombre: string) => number | null,
): Asignacion {
  const orden = [...tandas].sort((a, b) => new Date(a.creada).getTime() - new Date(b.creada).getTime() || a.id - b.id);
  const porId = new Map(tandas.map((t) => [t.id, t]));
  const de = new Map<number, number | null>();
  const porTanda = new Map<number, OpTanda[]>(tandas.map((t) => [t.id, []]));
  type Cupo = { compra: Map<number, number>; vend: Map<number, number> };
  const usado = new Map<number, Cupo>(tandas.map((t) => [t.id, { compra: new Map(), vend: new Map() }]));
  const previsto = new Map(tandas.map((t) => {
    const comprar = new Map<number, number>();
    for (const m of t.plan.mats) comprar.set(m.item, (comprar.get(m.item) ?? 0) + m.comprar);
    const vender = new Map<number, number>();
    for (const p of t.plan.productos) vender.set(p.item, (vender.get(p.item) ?? 0) + p.unidades);
    return [t.id, { comprar, vender }] as const;
  }));
  const itemDe = (f: Buzon) => f.item ?? idPorNombre?.(f.nombre) ?? null;
  const sumar = (m: Map<number, number>, k: number, n: number) => m.set(k, (m.get(k) ?? 0) + n);
  const poner = (f: Buzon, item: number | null, tanda: number, manual: boolean, exceso: boolean) => {
    de.set(f.id, tanda);
    porTanda.get(tanda)!.push({ fila: f, item, manual, exceso });
    const u = usado.get(tanda)!;
    if (item !== null) {
      if (f.tipo === 'comprada' || f.tipo === 'vendedor_compra') sumar(u.compra, item, f.n);
      else if (f.tipo === 'vendida' || f.tipo === 'vendedor_venta') sumar(u.vend, item, f.n);
    }
  };

  const auto: Buzon[] = [];
  for (const f of buzon) {
    // solo las operaciones de subasta y de vendedor entran en tandas (no el botín, misiones, reparaciones, drops...)
    if (!TIPOS_TANDA.has(f.tipo)) { de.set(f.id, null); continue; }
    if (manuales.has(f.id)) {
      const v = manuales.get(f.id) ?? null;
      if (v === null) { de.set(f.id, null); continue; }
      if (porId.has(v)) { poner(f, itemDe(f), v, true, false); continue; }
    }
    auto.push(f);
  }
  auto.sort((a, b) => new Date(a.t).getTime() - new Date(b.t).getTime());
  for (const f of auto) {
    de.set(f.id, null);
    const item = itemDe(f);
    if (item === null) continue;
    const t = new Date(f.t).getTime();
    for (const tanda of orden) {
      if (tanda.plan.vacia) continue;
      if (t < new Date(tanda.creada).getTime() - MARGEN_CREADA_MS) continue;
      if (tanda.cerrada && t > new Date(tanda.cerrada).getTime()) continue;
      const prev = previsto.get(tanda.id)!;
      const u = usado.get(tanda.id)!;
      if (f.tipo === 'comprada' || f.tipo === 'vendedor_compra') {
        const total = prev.comprar.get(item) ?? 0;
        const resta = total - (u.compra.get(item) ?? 0);
        if (total > 0 && resta >= 1) { poner(f, item, tanda.id, false, f.n > resta); break; }
      } else {
        // una venta al vendedor solo cuenta si es de un producto de la tanda (prev.vender no tiene materiales): los materiales, a mano
        const total = prev.vender.get(item) ?? 0;
        const resta = total - (u.vend.get(item) ?? 0);
        if (total > 0 && resta >= 1) { poner(f, item, tanda.id, false, (f.tipo === 'vendida' || f.tipo === 'vendedor_venta') && f.n > resta); break; }
      }
    }
  }
  for (const l of porTanda.values()) l.sort((a, b) => new Date(b.fila.t).getTime() - new Date(a.fila.t).getTime());
  return { de, porTanda };
}

// ---------------------------------------------------------------- previsto contra real

export interface FilaProducto {
  item: number;
  nombre: string;
  previstas: number;
  vendidas: number;
  pendientes: number;
  /** vendidas al vendedor (unidades; ya incluidas en `vendidas`) */
  alVendedor: number;
  /** caducadas o canceladas (unidades) */
  caducadas: number;
  precioPrevisto: number;
  /** precio medio de venta real por unidad (antes de comisión) */
  precioReal: number | null;
  /** (real / previsto) - 1 */
  desv: number | null;
  /** efecto en el beneficio (cobre; positivo = mejor de lo previsto) */
  efecto: number;
}

export interface FilaMat {
  item: number;
  nombre: string;
  prevComprar: number;
  prevPrecio: number;
  comprado: number;
  precioReal: number | null;
  desv: number | null;
  efecto: number;
}

export interface ResumenTanda {
  vacia: boolean;
  nOps: number;
  invertido: number;
  ingresado: number;
  comisiones: number;
  depositos: number;
  sinDeposito: number;
  /** ingresado - invertido - depósitos perdidos */
  beneficio: number;
  vendidas: number;
  /** unidades de producto vendidas a vendedores (NPC); incluidas en `vendidas` */
  alVendedor: number;
  previstas: number;
  /** parte de lo previsto (en oro de venta) que ya se ha vendido, de 0 a 1 */
  fraccion: number;
  prevBeneficio: number;
  prevParcial: number;
  realParcial: number;
  productos: FilaProducto[];
  mats: FilaMat[];
}

const netoVenta = (f: Buzon) => f.dinero - (f.deposito ?? 0);
const brutoVenta = (f: Buzon) => f.precio ?? f.dinero - (f.deposito ?? 0) + (f.comision ?? 0);

/** `estimar`: depósito estimado de una subasta perdida sin depósito (ver `referenciasDeposito`). */
export function resumirTanda(tanda: Tanda, ops: OpTanda[], estimar: (f: Buzon) => number | null = () => null): ResumenTanda {
  const plan = tanda.plan;
  let invertido = 0, ingresado = 0, comisiones = 0, depositos = 0, sinDeposito = 0, vendidas = 0;
  for (const { fila: f } of ops) {
    if (f.tipo === 'comprada') invertido += f.dinero;
    else if (f.tipo === 'vendedor_compra') invertido += f.dinero;
    else if (f.tipo === 'vendida') { ingresado += netoVenta(f); comisiones += f.comision ?? 0; vendidas += f.n; }
    else if (f.tipo === 'vendedor_venta') { ingresado += f.dinero; vendidas += f.n; }
    else if (f.tipo === 'caducada' || f.tipo === 'cancelada') {
      const d = f.deposito ?? estimar(f);
      if (d === null) sinDeposito++; else depositos += d;
    }
  }
  const delItem = (item: number, tipos: string[]) => ops.filter((o) => o.item === item && tipos.includes(o.fila.tipo)).map((o) => o.fila);

  const grupos = new Map<number, { nombre: string; u: number; pv: number; neto: number }>();
  for (const p of plan.productos) {
    const g = grupos.get(p.item) ?? { nombre: p.nombre, u: 0, pv: 0, neto: 0 };
    g.u += p.unidades; g.pv += p.precioVenta * p.unidades; g.neto += p.netoUnidad * p.unidades;
    grupos.set(p.item, g);
  }
  const productos: FilaProducto[] = [];
  let previstas = 0, valorTotal = 0, valorVendido = 0;
  for (const [item, g] of grupos) {
    const vend = delItem(item, ['vendida', 'vendedor_venta']);
    const udVend = vend.filter((f) => f.tipo === 'vendedor_venta').reduce((s, f) => s + f.n, 0);
    const ud = vend.reduce((s, f) => s + f.n, 0);
    const bruto = vend.reduce((s, f) => s + brutoVenta(f), 0);
    const neto = vend.reduce((s, f) => s + netoVenta(f), 0);
    const cad = delItem(item, ['caducada', 'cancelada']).reduce((s, f) => s + f.n, 0);
    const precioPrev = g.pv / g.u;
    const netoPrev = g.neto / g.u;
    const precioReal = ud > 0 ? bruto / ud : null;
    productos.push({
      item, nombre: g.nombre, previstas: g.u, vendidas: ud, alVendedor: udVend, pendientes: Math.max(0, g.u - ud), caducadas: cad,
      precioPrevisto: precioPrev, precioReal, desv: precioReal === null || precioPrev <= 0 ? null : precioReal / precioPrev - 1,
      efecto: ud > 0 ? neto - netoPrev * ud : 0,
    });
    previstas += g.u;
    valorTotal += g.neto;
    valorVendido += netoPrev * Math.min(ud, g.u);
  }
  const gm = new Map<number, PlanMaterial>();
  for (const m of plan.mats) gm.set(m.item, m);
  const mats: FilaMat[] = [];
  for (const m of gm.values()) {
    const comp = delItem(m.item, ['comprada', 'vendedor_compra']);
    const n = comp.reduce((s, f) => s + f.n, 0);
    const gasto = comp.reduce((s, f) => s + f.dinero, 0);
    const precioReal = n > 0 ? gasto / n : null;
    mats.push({
      item: m.item, nombre: m.nombre, prevComprar: m.comprar, prevPrecio: m.precioMedio, comprado: n, precioReal,
      desv: precioReal === null || m.precioMedio <= 0 ? null : precioReal / m.precioMedio - 1,
      efecto: precioReal === null || m.precioMedio <= 0 ? 0 : -(precioReal - m.precioMedio) * n,
    });
  }
  const fraccion = valorTotal > 0 ? Math.min(1, valorVendido / valorTotal) : 0;
  const prevBeneficio = plan.ingresoNeto - plan.inversion;
  return {
    vacia: !!plan.vacia, nOps: ops.length, invertido, ingresado, comisiones, depositos, sinDeposito,
    beneficio: ingresado - invertido - depositos,
    vendidas, alVendedor: productos.reduce((s, p) => s + p.alVendedor, 0), previstas, fraccion, prevBeneficio,
    prevParcial: prevBeneficio * fraccion,
    realParcial: ingresado - invertido * fraccion - depositos,
    productos, mats,
  };
}

/** Frase que resume cómo va la tanda frente a lo previsto. */
export function fraseTanda(r: ResumenTanda): string {
  if (r.nOps === 0) {
    return r.vacia
      ? tr('Esta tanda todavía no tiene operaciones. Asígnalas a mano desde "Operaciones" en Tu balance.')
      : tr('Todavía no ha llegado ninguna operación de esta tanda. Se enlazan solas cuando abras el buzón.');
  }
  if (r.vacia) return tr('Tanda sin previsión: aquí solo se ve lo real.');
  if (r.vendidas === 0) {
    return r.invertido > 0
      ? tr('Ya has comprado materiales por {real} (previsto: {previsto}), pero todavía no se ha vendido nada de esta tanda.', { real: precioTexto(r.invertido), previsto: precioTexto(Math.round(r.mats.reduce((s, m) => s + m.prevComprar * m.prevPrecio, 0))) })
      : tr('Hay operaciones de esta tanda, pero todavía ninguna venta.');
  }
  const vend = r.alVendedor === 0 ? '' : ' ' + (r.alVendedor === 1 ? tr('1 unidad se vendió al vendedor.') : tr('{n} unidades se vendieron al vendedor.', { n: String(r.alVendedor) }));
  const dif = r.realParcial - r.prevParcial;
  if (Math.abs(dif) < Math.max(100, Math.abs(r.prevParcial) * 0.02)) return tr('Vas según lo previsto.') + vend;
  const peor = dif < 0;
  const causas: { e: number; texto: string }[] = [];
  for (const p of r.productos) {
    if (p.desv === null || Math.abs(p.desv) < 0.02) continue;
    const pc = String(Math.round(Math.abs(p.desv) * 100));
    causas.push({ e: p.efecto, texto: p.desv < 0 ? tr('{nombre} se vendió un {p} % por debajo del precio previsto', { nombre: p.nombre, p: pc }) : tr('{nombre} se vendió un {p} % por encima del precio previsto', { nombre: p.nombre, p: pc }) });
  }
  for (const m of r.mats) {
    if (m.desv === null || Math.abs(m.desv) < 0.02) continue;
    const pc = String(Math.round(Math.abs(m.desv) * 100));
    causas.push({ e: m.efecto, texto: m.desv > 0 ? tr('{nombre} te costó un {p} % más de lo previsto', { nombre: m.nombre, p: pc }) : tr('{nombre} te costó un {p} % menos de lo previsto', { nombre: m.nombre, p: pc }) });
  }
  const elegidas = causas.filter((c) => (peor ? c.e < 0 : c.e > 0)).sort((a, b) => (peor ? a.e - b.e : b.e - a.e)).slice(0, 2).map((c) => c.texto);
  const cuanto = precioTexto(Math.round(Math.abs(dif)));
  const base = peor ? tr('Vas {dif} por debajo de lo previsto', { dif: cuanto }) : tr('Vas {dif} por encima de lo previsto', { dif: cuanto });
  return (elegidas.length ? `${base}: ${elegidas.join(tr(' y '))}.` : `${base}.`) + vend;
}

/** Valor para un `<input type="datetime-local">` (hora local del navegador). */
export function aLocalInput(d: Date): string {
  return `${d.getFullYear()}-${dosDig(d.getMonth() + 1)}-${dosDig(d.getDate())}T${dosDig(d.getHours())}:${dosDig(d.getMinutes())}`;
}
