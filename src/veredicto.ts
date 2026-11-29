import { CASAS, CASA_IDS, type CasaId, type HistorialFila, type Resumen } from './tipos';
import { capacidadVentaDia, edadMs, fiabilidad, precioVentaMedio, tasaVenta, ventasDia } from './calculos';
import { num, pct, precioTexto, unas } from './formato';

// ---- Umbrales (todos aquí para poder ajustarlos) ----
/** Se vende rápido: al menos estas ventas/día y este % vendido. */
export const RAPIDO_VENTAS_DIA = 10;
export const RAPIDO_TASA = 0.6;
/** Se vende poco: menos de estas ventas/día o de este % vendido. */
export const POCO_VENTAS_DIA = 3;
export const POCO_TASA = 0.35;
/** Por debajo de esto, "se vende poco" pasa de ámbar a rojo. */
export const MUY_POCO_VENTAS_DIA = 1;
export const MUY_POCO_TASA = 0.2;
/** Dato más viejo que esto: nunca verde. */
export const EDAD_MAX_MS = 3 * 3600000;
/** Precio habitual: ventana principal y de reserva, y puntos (horas con precio) mínimos. */
export const DIAS_HABITUAL = 7;
export const DIAS_HABITUAL_RESERVA = 30;
export const PUNTOS_OK = 12;
export const PUNTOS_MIN = 6;
/** Diferencia con el habitual a partir de la cual se considera caro o barato. */
export const UMBRAL_CARO_BARATO = 0.15;

const H = 3600000;

export interface Habitual {
  precio: number;
  /** horas con precio que entraron en el cálculo */
  puntos: number;
  dias: number;
}

function mediana(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Precio mínimo hora a hora entre `ini` y `fin` (si falta una hora vale la anterior; sin nada en venta no cuenta). */
function muestrasHorarias(filas: { t: number; precio: number | null; listadas: number }[], ini: number, fin: number): number[] {
  const out: number[] = [];
  let idx = 0;
  let est: number | null = null;
  for (let b = Math.floor(ini / H); b <= Math.floor(fin / H); b++) {
    const limite = (b + 1) * H;
    while (idx < filas.length && filas[idx].t < limite) {
      est = filas[idx].listadas === 0 ? null : filas[idx].precio;
      idx++;
    }
    if (est !== null && est > 0) out.push(est);
  }
  return out;
}

/** "Precio habitual" de una casa: mediana del precio mínimo de los últimos 7 días; con menos de 12 horas, de los últimos 30; con menos de 6, null. */
export function precioHabitual(historial: HistorialFila[], casa: CasaId, ahora: number): Habitual | null {
  const filas = historial
    .filter((f) => f.casa === casa)
    .map((f) => ({ t: new Date(f.t).getTime(), precio: f.precio_min, listadas: f.listadas }))
    .sort((a, b) => a.t - b.t);
  if (!filas.length) return null;
  const a = muestrasHorarias(filas, ahora - DIAS_HABITUAL * 24 * H, ahora);
  if (a.length >= PUNTOS_OK) return { precio: mediana(a), puntos: a.length, dias: DIAS_HABITUAL };
  const b = muestrasHorarias(filas, ahora - DIAS_HABITUAL_RESERVA * 24 * H, ahora);
  if (b.length >= PUNTOS_MIN) return { precio: mediana(b), puntos: b.length, dias: DIAS_HABITUAL_RESERVA };
  return null;
}

export type Situacion = 'barato' | 'normal' | 'caro';

export interface Comparacion {
  situacion: Situacion;
  /** (actual - habitual) / habitual */
  dif: number;
  actual: number;
  habitual: Habitual;
}

export function compararPrecio(actual: number | null | undefined, habitual: Habitual | null): Comparacion | null {
  if (!habitual || habitual.precio <= 0 || actual === null || actual === undefined || actual <= 0) return null;
  const dif = actual / habitual.precio - 1;
  const situacion: Situacion = dif <= -UMBRAL_CARO_BARATO ? 'barato' : dif >= UMBRAL_CARO_BARATO ? 'caro' : 'normal';
  return { situacion, dif, actual, habitual };
}

/** Porcentaje con signo: "−18 %" / "+22 %". */
function difTexto(dif: number): string {
  const n = Math.round(Math.abs(dif) * 100);
  return `${dif < 0 ? '−' : '+'}${n} %`;
}

export function textoComparacion(c: Comparacion): string {
  if (c.situacion === 'barato') return `Más barato de lo normal (${difTexto(c.dif)}): buen momento para comprar`;
  if (c.situacion === 'caro') return `Más caro de lo normal (${difTexto(c.dif)}): buen momento para vender, malo para comprar`;
  return 'En su precio habitual';
}

// ---- Veredicto ----
export type ColorVeredicto = 'verde' | 'ambar' | 'rojo' | 'gris';

export interface Veredicto {
  color: ColorVeredicto;
  titulo: string;
  frases: string[];
  /** por qué sale este color (para quien quiera el detalle) */
  motivos: string[];
}

function ventaLimpia(r: Resumen): number | null {
  const v = precioVentaMedio(r) ?? r.mediana;
  return v !== null && v > 0 ? v * (1 - CASAS[r.casa].comision) : null;
}

function horas(ms: number): string {
  const h = ms / H;
  return `${num(h, h < 10 ? 1 : 0)} h`;
}

export function veredicto(
  filas: Partial<Record<CasaId, Resumen>>,
  comparaciones: Partial<Record<CasaId, Comparacion | null>>,
  ahora: number,
): Veredicto {
  const rs = CASA_IDS.map((c) => filas[c]).filter((r): r is Resumen => !!r);
  if (!rs.length) return { color: 'gris', titulo: 'Sin datos de este objeto', frases: ['Todavía no tenemos datos de este objeto en ninguna casa.'], motivos: ['No hay resumen en ninguna casa.'] };
  const listadas = rs.reduce((s, r) => s + r.listadas, 0);
  const vendidas = rs.reduce((s, r) => s + r.vend_tot, 0);
  if (listadas <= 0 && vendidas <= 0) {
    return { color: 'gris', titulo: 'Casi no hay mercado de este objeto', frases: ['Ahora mismo no hay nada a la venta y no se ha registrado ninguna venta.'], motivos: ['Sin unidades en venta ni ventas registradas.'] };
  }

  // Mejor casa para vender: la que deja más limpio por unidad (prefiere las que venden al menos 1 al día).
  const conPrecio = rs.map((r) => ({ r, limpio: ventaLimpia(r) })).filter((x): x is { r: Resumen; limpio: number } => x.limpio !== null);
  const vendibles = conPrecio.filter((x) => ventasDia(x.r) >= 1);
  const pool = vendibles.length ? vendibles : conPrecio;
  const mejor = pool.length ? pool.reduce((a, b) => (b.limpio > a.limpio ? b : a)) : null;
  const base = mejor?.r ?? rs.reduce((a, b) => (ventasDia(b) > ventasDia(a) ? b : a));
  const nombre = CASAS[base.casa].nombre;

  const vd = ventasDia(base);
  const tasa = tasaVenta(base);
  const fiab = fiabilidad(base);
  const edad = edadMs(base, ahora);
  const motivos: string[] = [];

  type Vel = 'rapido' | 'normal' | 'poco';
  const vel: Vel = vd >= RAPIDO_VENTAS_DIA && (tasa ?? 0) >= RAPIDO_TASA ? 'rapido'
    : vd < POCO_VENTAS_DIA || (tasa ?? 0) < POCO_TASA ? 'poco' : 'normal';
  motivos.push(`En ${nombre}: ${num(vd, 1)} ventas/día y ${tasa === null ? 'sin' : pct(tasa)} vendido (rápido: ${RAPIDO_VENTAS_DIA} o más y ${pct(RAPIDO_TASA)} o más; poco: menos de ${POCO_VENTAS_DIA} o menos de ${pct(POCO_TASA)}).`);

  let color: ColorVeredicto;
  let titulo: string;
  if (vel === 'rapido') { color = 'verde'; titulo = 'Se vende rápido'; }
  else if (vel === 'normal') { color = 'verde'; titulo = 'Se vende a ritmo normal'; }
  else {
    color = vd < MUY_POCO_VENTAS_DIA || (tasa ?? 0) < MUY_POCO_TASA ? 'rojo' : 'ambar';
    titulo = 'Se vende poco: no metas mucho';
  }

  const pocosDatos = fiab.nivel === 'baja';
  const viejo = edad > EDAD_MAX_MS;
  if (color === 'verde' && (pocosDatos || viejo)) {
    color = 'ambar';
    motivos.push(pocosDatos ? 'Fiabilidad baja: nunca sale en verde.' : `Dato de más de ${horas(EDAD_MAX_MS)}: nunca sale en verde.`);
  }

  const frases: string[] = [];
  const cap = capacidadVentaDia(base);
  frases.push(
    `En ${nombre} suelen venderse ${unas(vd, vd < 10 && vd % 1 !== 0 ? 1 : 0)} unidades al día` +
    (tasa !== null ? ` y se vende cerca del ${pct(tasa)} de lo que se publica` : '') +
    (cap >= 1 ? `; ${unas(cap)} al día es una cantidad prudente para ti.` : '; menos de una al día, así que pon pocas.'),
  );
  if (mejor) {
    const otra = conPrecio.length > 1;
    frases.push(
      `${otra ? `Donde más deja es ${CASAS[mejor.r.casa].nombre}` : `Se vende en ${CASAS[mejor.r.casa].nombre}`}: ` +
      `unos ${precioTexto(Math.round(mejor.limpio))} limpios por unidad (tras la comisión del ${pct(CASAS[mejor.r.casa].comision)}).`,
    );
  }
  const cmp = comparaciones[base.casa];
  if (cmp) {
    if (cmp.situacion === 'barato') frases.push(`Ahora está más barato de lo normal en ${nombre} (${difTexto(cmp.dif)}): suele ser buen momento para comprar.`);
    else if (cmp.situacion === 'caro') frases.push(`Ahora está más caro de lo normal en ${nombre} (${difTexto(cmp.dif)}): suele ser buen momento para vender y mal momento para comprar.`);
    else frases.push(`El precio está en su nivel habitual en ${nombre}.`);
    motivos.push(`Precio ahora ${precioTexto(cmp.actual)} frente a un habitual de ${precioTexto(Math.round(cmp.habitual.precio))} (${cmp.habitual.dias} días).`);
  }
  if (pocosDatos) { frases.push('Hay pocos datos, tómalo con cuidado.'); motivos.push(fiab.motivo); }
  if (viejo) { frases.push(`El dato tiene ${horas(edad)}: el precio puede haber cambiado.`); motivos.push(`Edad del dato: ${horas(edad)}.`); }
  return { color, titulo, frases, motivos };
}
