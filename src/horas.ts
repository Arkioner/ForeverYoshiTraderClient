import type { CasaId, HistorialFila, Perfil } from './tipos';

import { T, locale, tr } from './i18n';

const H = 3600000;

/** Ventas mínimas y horas mínimas de datos para opinar sobre la mejor hora. */
export const MIN_VENTAS_HORAS = 20;
export const MIN_HORAS_DATOS = 24;
/** Con menos de estos días de datos se avisa de que es solo orientación. */
export const DIAS_ORIENTATIVO = 3;
/** Días de datos que hacen falta para hablar del día de la semana. */
export const DIAS_SEMANA_MIN = 14;
/** Una hora entra en el tramo bueno si vende al menos esta parte de la mejor hora. */
export const FRACCION_TRAMO = 0.7;
/** Ventas mínimas en una franja para calcular su precio medio. */
export const MIN_VENTAS_PRECIO = 5;
/** Una fila del historial con más horas que esto es un día compactado, no una hora: no sirve para repartir por hora del día. */
export const MAX_HORAS_FILA_HORARIA = 3;

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Madrid',
  hourCycle: 'h23',
  hour: '2-digit',
  weekday: 'short',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const DIAS: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
/** Nombres de los días en español (claves de traducción): se muestran con `tr(NOMBRES_DIA[i])`. */
export const NOMBRES_DIA = [T('lunes'), T('martes'), T('miércoles'), T('jueves'), T('viernes'), T('sábado'), T('domingo')];

/** Hora (0-23), día de la semana (0 = lunes) y fecha en horario de Madrid de un instante. */
export function relojMadrid(ms: number): { hora: number; dia: number; fecha: string } {
  const p: Record<string, string> = {};
  for (const x of fmt.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { hora: Number(p.hour) % 24, dia: DIAS[p.weekday] ?? 0, fecha: `${p.year}-${p.month}-${p.day}` };
}

export interface Franja {
  /** hora del día en Madrid, 0-23 */
  hora: number;
  /** horas de reloj observadas en esa franja (una por cada día con datos) */
  horasObs: number;
  vend: number;
  oro: number;
  /** ventas por hora observada; null si la franja no se ha observado nunca */
  ventasHora: number | null;
  /** cobre por unidad vendida; null si hay muy pocas ventas */
  precioMedio: number | null;
}

export interface DiaSemana {
  dia: number;
  horasObs: number;
  vend: number;
  ventasHora: number | null;
}

export interface Tramo {
  /** primera hora del tramo */
  desde: number;
  /** hora en que acaba (exclusiva, puede ser menor que desde si cruza la medianoche) */
  hasta: number;
  /** nº de horas del tramo */
  n: number;
  /** precio medio de venta dentro del tramo (null si no hay datos) */
  precioTramo: number | null;
  /** precio medio de venta fuera del tramo */
  precioResto: number | null;
}

export type EstadoHoras = 'sin-datos' | 'insuficiente' | 'ok';

export interface AnalisisHoras {
  casa: CasaId;
  estado: EstadoHoras;
  franjas: Franja[];
  /** horas de reloj con datos */
  horasDatos: number;
  /** días de datos (horasDatos / 24) */
  dias: number;
  ventas: number;
  /** pocos días: gráfico con aviso */
  orientativo: boolean;
  /** null = no hay una hora claramente mejor */
  tramo: Tramo | null;
  /** solo con DIAS_SEMANA_MIN días o más */
  semana: DiaSemana[] | null;
  mejorDia: number | null;
}

/**
 * Ventas por hora del día (horario de Madrid) de una casa, a partir del historial.
 * Cada fila cubre `horas` horas que terminan en su hora `t`: sus ventas se reparten a partes iguales en ese tramo.
 * Se cuenta como observada toda hora de reloj entre la primera y la última fila (si no hay fila es que no hubo cambios),
 * salvo las horas cuya única fila es una foto sin comparar (`horas` nulo).
 */
export function analizarHoras(filas: HistorialFila[], casa: CasaId, perfil?: Perfil): AnalisisHoras {
  // el perfil acumulado solo cuenta si trae algo de esta casa; si no, todo funciona como siempre
  const pHoras = perfil?.horas.filter((x) => x.casa === casa) ?? [];
  const pDias = perfil?.dias.filter((x) => x.casa === casa) ?? [];
  const pObs = perfil?.obs.filter((x) => x.casa === casa) ?? [];
  const conPerfil = pHoras.length + pDias.length + pObs.length > 0;
  const propias = filas.filter((f) => f.casa === casa);
  const franjas: Franja[] = Array.from({ length: 24 }, (_, hora) => ({ hora, horasObs: 0, vend: 0, oro: 0, ventasHora: null, precioMedio: null }));
  const vacio: AnalisisHoras = { casa, estado: 'sin-datos', franjas, horasDatos: 0, dias: 0, ventas: 0, orientativo: false, tramo: null, semana: null, mejorDia: null };
  if (!propias.length && !conPerfil) return vacio;

  const vend = new Map<number, number>();
  const oro = new Map<number, number>();
  const comparadas = new Set<number>();
  const sinComparar = new Set<number>();
  // filas diarias (ya compactadas, `horas` > MAX_HORAS_FILA_HORARIA): no dicen a qué hora se vendió, solo sirven para el día de la semana
  const diarias = new Set<number>();
  const diaSem = Array.from({ length: 7 }, () => ({ horasObs: 0, vend: 0 }));
  let ventasDiarias = 0;
  let ini = Infinity;
  let fin = -Infinity;
  for (const f of propias) {
    // con perfil, las filas diarias ya están dentro de él: no se cuentan dos veces
    if (conPerfil && f.horas !== null && f.horas !== undefined && f.horas > MAX_HORAS_FILA_HORARIA) continue;
    const b = Math.floor(new Date(f.t).getTime() / H);
    if (!isFinite(b)) continue;
    fin = Math.max(fin, b);
    if (f.horas === null || f.horas === undefined) {
      sinComparar.add(b);
      ini = Math.min(ini, b);
      continue;
    }
    const h = Math.min(168, Math.max(1, Math.round(f.horas)));
    ini = Math.min(ini, b - h + 1);
    if (f.horas > MAX_HORAS_FILA_HORARIA) {
      for (let i = 0; i < h; i++) diarias.add(b - i);
      // el día de la semana es el del `t` de la fila (mediodía de Madrid de ese día)
      const d = diaSem[relojMadrid(new Date(f.t).getTime()).dia];
      d.horasObs += h;
      d.vend += f.vend;
      ventasDiarias += f.vend;
      continue;
    }
    for (let i = 0; i < h; i++) {
      comparadas.add(b - i);
      vend.set(b - i, (vend.get(b - i) ?? 0) + f.vend / h);
      oro.set(b - i, (oro.get(b - i) ?? 0) + f.oro / h);
    }
  }
  if ((!isFinite(ini) || !isFinite(fin)) && !conPerfil) return vacio;

  let horasDatos = 0;
  let ventas = 0;
  const porDia = Array.from({ length: 7 }, (_, dia) => ({ dia, horasObs: 0, vend: 0, ventasHora: null as number | null }));
  for (let b = ini; b <= fin; b++) { // sin filas horarias ini=Infinity y el bucle no entra
    if (sinComparar.has(b) && !comparadas.has(b)) continue;
    if (diarias.has(b) && !comparadas.has(b)) { horasDatos++; continue; }
    const { hora, dia } = relojMadrid(b * H);
    const v = vend.get(b) ?? 0;
    franjas[hora].horasObs++;
    franjas[hora].vend += v;
    franjas[hora].oro += oro.get(b) ?? 0;
    porDia[dia].horasObs++;
    porDia[dia].vend += v;
    horasDatos++;
    ventas += v;
  }
  ventas += ventasDiarias;
  if (conPerfil) {
    // dow ISO 1 = lunes ... 7 = domingo; aquí 0 = lunes
    for (const x of pHoras) {
      if (x.hora < 0 || x.hora > 23) continue;
      franjas[x.hora].vend += x.vend;
      franjas[x.hora].oro += x.oro;
      ventas += x.vend;
    }
    for (const x of pObs) {
      if (x.hora < 0 || x.hora > 23 || x.dow < 1 || x.dow > 7) continue;
      franjas[x.hora].horasObs += x.n;
      porDia[x.dow - 1].horasObs += x.n;
      horasDatos += x.n;
    }
    for (const x of pDias) if (x.dow >= 1 && x.dow <= 7) porDia[x.dow - 1].vend += x.vend;
  }
  for (let dia = 0; dia < 7; dia++) { porDia[dia].horasObs += diaSem[dia].horasObs; porDia[dia].vend += diaSem[dia].vend; }
  for (const fr of franjas) {
    fr.ventasHora = fr.horasObs > 0 ? fr.vend / fr.horasObs : null;
    fr.precioMedio = fr.vend >= MIN_VENTAS_PRECIO ? fr.oro / fr.vend : null;
  }
  for (const d of porDia) d.ventasHora = d.horasObs > 0 ? d.vend / d.horasObs : null;

  const dias = horasDatos / 24;
  const horasHorarias = franjas.reduce((t, fr) => t + fr.horasObs, 0);
  // sin horas sueltas (solo días compactados) no se puede decir a qué hora se vende
  const estado: EstadoHoras = horasDatos < MIN_HORAS_DATOS || horasHorarias < MIN_HORAS_DATOS || ventas < MIN_VENTAS_HORAS ? 'insuficiente' : 'ok';
  const res: AnalisisHoras = { ...vacio, estado, franjas, horasDatos, dias, ventas, orientativo: dias < DIAS_ORIENTATIVO };
  if (estado !== 'ok') return res;

  res.tramo = mejorTramo(franjas);
  if (dias >= DIAS_SEMANA_MIN) {
    res.semana = porDia;
    let mejor: DiaSemana | null = null;
    for (const d of porDia) if (d.ventasHora !== null && (!mejor || d.ventasHora > mejor.ventasHora!)) mejor = d;
    // solo si destaca algo sobre la media de la semana
    const vals = porDia.map((d) => d.ventasHora).filter((x): x is number => x !== null);
    const media = vals.reduce((s, x) => s + x, 0) / (vals.length || 1);
    res.mejorDia = mejor && mejor.ventasHora! >= 1.15 * media ? mejor.dia : null;
  }
  return res;
}

/** Agrupa las horas que más venden en un tramo contiguo (puede cruzar la medianoche). null si el reparto es plano. */
export function mejorTramo(franjas: Franja[]): Tramo | null {
  const v = franjas.map((f) => f.ventasHora ?? 0);
  const max = Math.max(...v);
  if (max <= 0) return null;
  const media = v.reduce((s, x) => s + x, 0) / 24;
  if (max < 1.25 * media) return null;
  const sel = v.map((x) => x >= FRACCION_TRAMO * max);
  if (sel.every(Boolean)) return null;
  // tramos contiguos circulares: empieza en una hora seleccionada cuya anterior no lo está
  let mejor: { desde: number; n: number; suma: number } | null = null;
  for (let h = 0; h < 24; h++) {
    if (!sel[h] || sel[(h + 23) % 24]) continue;
    let n = 0;
    let suma = 0;
    while (sel[(h + n) % 24] && n < 24) { suma += v[(h + n) % 24]; n++; }
    if (!mejor || suma > mejor.suma) mejor = { desde: h, n, suma };
  }
  if (!mejor || mejor.n >= 12) return null;
  const dentro = new Set(Array.from({ length: mejor.n }, (_, i) => (mejor!.desde + i) % 24));
  let vd = 0, od = 0, vr = 0, or = 0;
  for (const f of franjas) {
    if (dentro.has(f.hora)) { vd += f.vend; od += f.oro; } else { vr += f.vend; or += f.oro; }
  }
  return {
    desde: mejor.desde,
    hasta: (mejor.desde + mejor.n) % 24,
    n: mejor.n,
    precioTramo: vd >= MIN_VENTAS_PRECIO ? od / vd : null,
    precioResto: vr >= MIN_VENTAS_PRECIO ? or / vr : null,
  };
}

const hh = (n: number) => String(n);

/** Frase para el jugador. */
export function fraseHoras(a: AnalisisHoras): string {
  if (a.estado !== 'ok') return tr('Aún no hay datos suficientes para decir cuándo se vende mejor.');
  if (!a.tramo) return tr('No se nota una hora mejor: se vende parecido a todas horas.');
  return tr('Se vende más entre las {desde} y las {hasta} h. Pon tus subastas un poco antes.', { desde: hh(a.tramo.desde), hasta: hh(a.tramo.hasta) });
}

export function avisoPocosDias(a: AnalisisHoras): string | null {
  if (a.estado !== 'ok' || !a.orientativo) return null;
  const d = a.dias;
  const txt = d < 10 ? d.toLocaleString(locale(), { maximumFractionDigits: 1 }) : String(Math.round(d));
  return txt === '1'
    ? tr('Solo hay {n} día de datos: tómalo como orientación; mejorará con los días.', { n: txt })
    : tr('Solo hay {n} días de datos: tómalo como orientación; mejorará con los días.', { n: txt });
}
