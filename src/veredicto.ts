import { CASAS, CASA_IDS, type CasaId, type HistorialFila, type Resumen } from './tipos';
import { capacidadVentaDia, edadMs, fiabilidad, precioVentaMedio, tasaVenta, ventasDia } from './calculos';
import { num, pct, precioTexto, unas } from './formato';
import { tr } from './i18n';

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
  return tr('{signo}{n} %', { signo: dif < 0 ? '−' : '+', n });
}

export function textoComparacion(c: Comparacion): string {
  if (c.situacion === 'barato') return tr('Más barato de lo normal ({dif}): buen momento para comprar', { dif: difTexto(c.dif) });
  if (c.situacion === 'caro') return tr('Más caro de lo normal ({dif}): buen momento para vender, malo para comprar', { dif: difTexto(c.dif) });
  return tr('En su precio habitual');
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
  if (!rs.length) return { color: 'gris', titulo: tr('Sin datos de este objeto'), frases: [tr('Todavía no tenemos datos de este objeto en ninguna casa.')], motivos: [tr('No hay resumen en ninguna casa.')] };
  const listadas = rs.reduce((s, r) => s + r.listadas, 0);
  const vendidas = rs.reduce((s, r) => s + r.vend_tot, 0);
  if (listadas <= 0 && vendidas <= 0) {
    return { color: 'gris', titulo: tr('Casi no hay mercado de este objeto'), frases: [tr('Ahora mismo no hay nada a la venta y no se ha registrado ninguna venta.')], motivos: [tr('Sin unidades en venta ni ventas registradas.')] };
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
  motivos.push(tr('En {casa}: {vd} ventas/día y {tasa} vendido (rápido: {rv} o más y {rt} o más; poco: menos de {pv} o menos de {pt}).', {
    casa: nombre, vd: num(vd, 1), tasa: tasa === null ? tr('sin') : pct(tasa), rv: RAPIDO_VENTAS_DIA, rt: pct(RAPIDO_TASA), pv: POCO_VENTAS_DIA, pt: pct(POCO_TASA),
  }));

  let color: ColorVeredicto;
  let titulo: string;
  if (vel === 'rapido') { color = 'verde'; titulo = tr('Se vende rápido'); }
  else if (vel === 'normal') { color = 'verde'; titulo = tr('Se vende a ritmo normal'); }
  else {
    color = vd < MUY_POCO_VENTAS_DIA || (tasa ?? 0) < MUY_POCO_TASA ? 'rojo' : 'ambar';
    titulo = tr('Se vende poco: no metas mucho');
  }

  const pocosDatos = fiab.nivel === 'baja';
  const viejo = edad > EDAD_MAX_MS;
  if (color === 'verde' && (pocosDatos || viejo)) {
    color = 'ambar';
    motivos.push(pocosDatos ? tr('Fiabilidad baja: nunca sale en verde.') : tr('Dato de más de {h}: nunca sale en verde.', { h: horas(EDAD_MAX_MS) }));
  }

  const frases: string[] = [];
  const cap = capacidadVentaDia(base);
  frases.push(
    (vd === 1 ? tr('En {casa} suele venderse una unidad al día', { casa: nombre }) : tr('En {casa} suelen venderse {n} unidades al día', { casa: nombre, n: unas(vd, vd < 10 && vd % 1 !== 0 ? 1 : 0) })) +
    (tasa !== null ? tr(' y se vende cerca del {p} de lo que se publica', { p: pct(tasa) }) : '') +
    (cap >= 1 ? tr('; {n} al día es una cantidad prudente para ti.', { n: unas(cap) }) : tr('; menos de una al día, así que pon pocas.')),
  );
  if (mejor) {
    const otra = conPrecio.length > 1;
    const params = { casa: CASAS[mejor.r.casa].nombre, precio: precioTexto(Math.round(mejor.limpio)), com: pct(CASAS[mejor.r.casa].comision) };
    frases.push(
      (otra ? tr('Donde más deja es {casa}: ', params) : tr('Se vende en {casa}: ', params)) +
      tr('unos {precio} limpios por unidad (tras la comisión del {com}).', params),
    );
  }
  const cmp = comparaciones[base.casa];
  if (cmp) {
    const dif = difTexto(cmp.dif);
    if (cmp.situacion === 'barato') frases.push(tr('Ahora está más barato de lo normal en {casa} ({dif}): suele ser buen momento para comprar.', { casa: nombre, dif }));
    else if (cmp.situacion === 'caro') frases.push(tr('Ahora está más caro de lo normal en {casa} ({dif}): suele ser buen momento para vender y mal momento para comprar.', { casa: nombre, dif }));
    else frases.push(tr('El precio está en su nivel habitual en {casa}.', { casa: nombre }));
    motivos.push(tr('Precio ahora {actual} frente a un habitual de {habitual} ({dias} días).', { actual: precioTexto(cmp.actual), habitual: precioTexto(Math.round(cmp.habitual.precio)), dias: cmp.habitual.dias }));
  }
  if (pocosDatos) { frases.push(tr('Hay pocos datos, tómalo con cuidado.')); motivos.push(fiab.motivo); }
  if (viejo) { frases.push(tr('El dato tiene {h}: el precio puede haber cambiado.', { h: horas(edad) })); motivos.push(tr('Edad del dato: {h}.', { h: horas(edad) })); }
  return { color, titulo, frases, motivos };
}
