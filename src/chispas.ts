/** Lógica pura del minigráfico de 24 h (sin React ni Supabase, para poder probarla). */

export const VENTANA_MS = 24 * 3600000;

export interface Punto {
  /** posición horizontal: 0 = hace 24 h, 1 = ahora */
  x: number;
  /** precio (cobre) */
  y: number;
}

export interface PuntosChispa {
  /** línea escalonada: un trazo por cada tramo seguido con precio > 0 */
  tramos: Punto[][];
  min: number | null;
  max: number | null;
  /** último precio si es > 0 (hay algo en venta ahora); si no, null */
  ultimo: number | null;
}

/**
 * Convierte las filas `(t, precio)` de `web_chispas` en tramos escalonados: el precio se mantiene hasta el siguiente
 * cambio y, el último, hasta `ahora`. Los tramos con precio 0 (nada en venta) no se dibujan.
 */
export function puntosChispa(t: string[], precio: number[], ahora: number): PuntosChispa {
  const inicio = ahora - VENTANA_MS;
  const filas: { x: number; p: number }[] = [];
  const n = Math.min(t.length, precio.length);
  for (let i = 0; i < n; i++) {
    const ms = new Date(t[i]).getTime();
    const p = Number(precio[i]);
    if (!isFinite(ms) || !isFinite(p)) continue;
    filas.push({ x: Math.min(1, Math.max(0, (ms - inicio) / VENTANA_MS)), p });
  }
  filas.sort((a, b) => a.x - b.x);
  const tramos: Punto[][] = [];
  let seg: Punto[] = [];
  let min: number | null = null;
  let max: number | null = null;
  filas.forEach((f, i) => {
    const xn = i + 1 < filas.length ? filas[i + 1].x : 1;
    if (f.p > 0) {
      seg.push({ x: f.x, y: f.p }, { x: xn, y: f.p });
      // un cambio que dura 0 (varios anteriores a la ventana) no cuenta para el rango
      if (xn > f.x || i === filas.length - 1) {
        min = min === null ? f.p : Math.min(min, f.p);
        max = max === null ? f.p : Math.max(max, f.p);
      }
    } else if (seg.length) {
      tramos.push(seg);
      seg = [];
    }
  });
  if (seg.length) tramos.push(seg);
  const last = filas[filas.length - 1];
  return { tramos, min, max, ultimo: last && last.p > 0 ? last.p : null };
}

export type Zona = 'bajo' | 'medio' | 'alto';

/** Tercio del rango de 24 h en el que está el precio actual. Rango plano o sin datos: medio (gris). */
export function zonaPrecio(actual: number | null | undefined, min: number | null, max: number | null): Zona {
  if (actual === null || actual === undefined || !isFinite(actual) || min === null || max === null || !(max > min)) return 'medio';
  const tercio = (max - min) / 3;
  if (actual <= min + tercio) return 'bajo';
  if (actual >= max - tercio) return 'alto';
  return 'medio';
}
