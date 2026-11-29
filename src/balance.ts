import { comparar } from './i18n';
import { claveDia, ultimosDias } from './resultados';
import type { Buzon } from './tipos';

export type Periodo = '24h' | '7' | '30' | 'todo';

export interface FilaBalance {
  clave: string;
  item: number | null;
  nombre: string;
  vendidasUd: number;
  ingresado: number;
  comision: number;
  caducadas: number;
  /** subastas caducadas o canceladas (para el depósito) */
  perdidas: number;
  depositoPerdido: number;
  sinDeposito: number;
  compradasUd: number;
  gastado: number;
  /** unidades vendidas a un vendedor (NPC) y lo cobrado */
  vendedorVendidasUd: number;
  vendedorIngresado: number;
  /** unidades compradas a un vendedor (NPC) y lo pagado */
  vendedorCompradasUd: number;
  vendedorGastado: number;
  balance: number;
}

export interface Balance {
  ingresado: number;
  gastado: number;
  /** cobrado vendiendo a vendedores (NPC); aparte de `ingresado` (subastas) */
  vendedorIngresado: number;
  /** pagado comprando a vendedores (NPC); aparte de `gastado` (subastas) */
  vendedorGastado: number;
  comisiones: number;
  /** exacto cuando el addon lo calcula, estimado si no */
  depositosPerdidos: number;
  /** subastas caducadas o canceladas cuyo depósito viene calculado */
  depositoExacto: number;
  /** ingresado + vendedorIngresado - gastado - vendedorGastado - depositosPerdidos (la comisión ya está descontada de lo ingresado) */
  balance: number;
  vendidas: number;
  caducadas: number;
  canceladas: number;
  /** vendidas / (vendidas + caducadas + canceladas), null si no hay subastas cerradas */
  tasa: number | null;
  /** caducadas o canceladas sin depósito conocido */
  sinDeposito: number;
  filas: FilaBalance[];
}

const clave = (nombre: string) => nombre.trim().toLowerCase();

function mediana(v: number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/**
 * Depósito por unidad observado en las vendidas (deposito / n), por objeto (nombre) y casa:
 * mediana. Se usan todas las filas dadas, no solo las del periodo, para tener más referencias.
 */
export function referenciasDeposito(filas: Buzon[]) {
  const porCasa = new Map<string, number[]>();
  const porObjeto = new Map<string, number[]>();
  for (const f of filas) {
    if (f.tipo !== 'vendida' || f.deposito === null || f.n <= 0) continue;
    const u = f.deposito / f.n;
    const k = clave(f.nombre);
    const kc = `${k}|${f.casa ?? 0}`;
    (porCasa.get(kc) ?? porCasa.set(kc, []).get(kc)!).push(u);
    (porObjeto.get(k) ?? porObjeto.set(k, []).get(k)!).push(u);
  }
  const medCasa = new Map([...porCasa].map(([k, v]) => [k, mediana(v)]));
  const medObjeto = new Map([...porObjeto].map(([k, v]) => [k, mediana(v)]));
  /** depósito estimado de una subasta perdida, o null si no hay referencia */
  return (f: Buzon): number | null => {
    const k = clave(f.nombre);
    const u = medCasa.get(`${k}|${f.casa ?? 0}`) ?? medObjeto.get(k);
    return u === undefined ? null : Math.round(u * f.n);
  };
}

/** Filas del personaje y del periodo, y la estimación de depósito (calculada con todas las del personaje). */
function filasDelPeriodo(todas: Buzon[], ahoraMs: number, periodo: Periodo, pj: string | null) {
  const delPj = pj ? todas.filter((f) => f.pj === pj) : todas;
  const desde = periodo === 'todo' ? -Infinity : ahoraMs - (periodo === '24h' ? 3600000 * 24 : Number(periodo) * 86400000);
  const filas = delPj.filter((f) => new Date(f.t).getTime() >= desde);
  return { delPj, filas, estimar: referenciasDeposito(delPj) };
}

/** Depósito de una subasta caducada o cancelada: el exacto del addon, o el estimado (null si no hay dato). */
function depositoDe(f: Buzon, estimar: (f: Buzon) => number | null): number | null {
  return f.deposito !== null && f.deposito !== undefined ? f.deposito : estimar(f);
}

/** Efecto de una fila en el balance (misma fórmula que `calcularBalance`). */
function efectoBalance(f: Buzon, estimar: (f: Buzon) => number | null): number {
  if (f.tipo === 'vendida' || f.tipo === 'vendedor_venta') return f.dinero;
  if (f.tipo === 'comprada' || f.tipo === 'vendedor_compra') return -f.dinero;
  if (f.tipo === 'caducada' || f.tipo === 'cancelada') return -(depositoDe(f, estimar) ?? 0);
  return 0;
}

/**
 * Balance por día (hora de Madrid) con los mismos filtros y fórmula que `calcularBalance`.
 * Días: 24h = hoy y ayer; 7 y 30 = esos días; todo = desde el primer día con datos, como mucho 60.
 * Lo que cae antes del primer día mostrado (el día parcial del borde de la ventana, o más de 60 días)
 * se suma a ese primer día, para que la suma de los días coincida siempre con el balance del periodo.
 */
export function balancePorDia(todas: Buzon[], ahoraMs: number, periodo: Periodo, pj: string | null): { dias: string[]; valores: number[] } {
  const { filas, estimar } = filasDelPeriodo(todas, ahoraMs, periodo, pj);
  let n: number;
  if (periodo === '24h') n = 2;
  else if (periodo === 'todo') {
    const hoy = Date.parse(`${claveDia(ahoraMs)}T00:00:00Z`);
    let primero = hoy;
    for (const f of filas) primero = Math.min(primero, Date.parse(`${claveDia(new Date(f.t).getTime())}T00:00:00Z`));
    n = Math.min(60, Math.round((hoy - primero) / 86400000) + 1);
  } else n = Number(periodo);
  const dias = ultimosDias(ahoraMs, n);
  const valores = dias.map(() => 0);
  const indice = new Map(dias.map((d, i) => [d, i]));
  for (const f of filas) {
    const k = claveDia(new Date(f.t).getTime());
    const i = indice.get(k) ?? (k < dias[0] ? 0 : dias.length - 1);
    valores[i] += efectoBalance(f, estimar);
  }
  return { dias, valores };
}

export function calcularBalance(todas: Buzon[], ahoraMs: number, periodo: Periodo, pj: string | null): Balance {
  const { delPj, filas, estimar } = filasDelPeriodo(todas, ahoraMs, periodo, pj);
  // el id del objeto solo viene en algunos correos: se reparte a todos los del mismo nombre
  const idDe = new Map<string, number>();
  for (const f of delPj) if (f.item !== null && !idDe.has(clave(f.nombre))) idDe.set(clave(f.nombre), f.item);

  const mapa = new Map<string, FilaBalance>();
  const b: Balance = { ingresado: 0, gastado: 0, vendedorIngresado: 0, vendedorGastado: 0, comisiones: 0, depositosPerdidos: 0, depositoExacto: 0, balance: 0, vendidas: 0, caducadas: 0, canceladas: 0, tasa: null, sinDeposito: 0, filas: [] };
  for (const f of filas) {
    const k = clave(f.nombre);
    let r = mapa.get(k);
    if (!r) mapa.set(k, (r = { clave: k, item: idDe.get(k) ?? null, nombre: f.nombre, vendidasUd: 0, ingresado: 0, comision: 0, caducadas: 0, perdidas: 0, depositoPerdido: 0, sinDeposito: 0, compradasUd: 0, gastado: 0, vendedorVendidasUd: 0, vendedorIngresado: 0, vendedorCompradasUd: 0, vendedorGastado: 0, balance: 0 }));
    if (f.tipo === 'vendida') {
      b.vendidas++; b.ingresado += f.dinero; b.comisiones += f.comision ?? 0;
      r.vendidasUd += f.n; r.ingresado += f.dinero; r.comision += f.comision ?? 0;
    } else if (f.tipo === 'comprada') {
      b.gastado += f.dinero; r.compradasUd += f.n; r.gastado += f.dinero;
    } else if (f.tipo === 'vendedor_venta') {
      b.vendedorIngresado += f.dinero;
      r.vendedorVendidasUd += f.n; r.vendedorIngresado += f.dinero;
    } else if (f.tipo === 'vendedor_compra') {
      b.vendedorGastado += f.dinero;
      r.vendedorCompradasUd += f.n; r.vendedorGastado += f.dinero;
    } else if (f.tipo === 'caducada' || f.tipo === 'cancelada') {
      if (f.tipo === 'caducada') { b.caducadas++; r.caducadas++; } else b.canceladas++;
      r.perdidas++;
      // Si el addon ya calculó el depósito (20 % del precio de vendedor × unidades en Horda), es exacto.
      const d = depositoDe(f, estimar);
      if (f.deposito !== null && f.deposito !== undefined) b.depositoExacto++;
      if (d === null) { b.sinDeposito++; r.sinDeposito++; }
      else { b.depositosPerdidos += d; r.depositoPerdido += d; }
    }
  }
  b.balance = b.ingresado + b.vendedorIngresado - b.gastado - b.vendedorGastado - b.depositosPerdidos;
  const cerradas = b.vendidas + b.caducadas + b.canceladas;
  b.tasa = cerradas > 0 ? b.vendidas / cerradas : null;
  for (const r of mapa.values()) r.balance = r.ingresado + r.vendedorIngresado - r.gastado - r.vendedorGastado - r.depositoPerdido;
  b.filas = [...mapa.values()].sort((x, y) => y.balance - x.balance);
  return b;
}

export function personajes(filas: Buzon[]): string[] {
  return [...new Set(filas.map((f) => f.pj))].sort(comparar);
}
