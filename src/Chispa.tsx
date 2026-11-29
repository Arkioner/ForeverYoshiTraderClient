import { useEffect, useState } from 'react';
import { puntosChispa, zonaPrecio } from './chispas';
import { supabase } from './datos';
import { precioTexto } from './formato';
import { tr } from './i18n';

export interface FilaChispa {
  item: number;
  t: string[];
  precio: number[];
}

const TTL_MS = 10 * 60000;
/** Caché en memoria por casa+objeto. `null` = la casa no devolvió fila (sin cambios en 24 h). */
const CACHE = new Map<string, { en: number; fila: FilaChispa | null }>();
const clave = (casa: number, item: number) => `${casa}:${item}`;

/**
 * Pide (una sola petición) las chispas de los objetos visibles que no estén en caché o tengan más de 10 min.
 * Con debounce de 300 ms; si cambian los objetos mientras tanto, la petición se cancela y su respuesta se ignora.
 * Devuelve una función para leer la fila de un objeto (undefined = aún sin datos).
 */
export function useChispas(casa: number, items: number[], activo: boolean): (item: number) => FilaChispa | null | undefined {
  const [, setVersion] = useState(0);
  const lista = items.join(',');
  useEffect(() => {
    if (!activo || !lista) return;
    const ids = lista.split(',').map(Number);
    const ahora = Date.now();
    const falta = ids.filter((i) => {
      const e = CACHE.get(clave(casa, i));
      return !e || ahora - e.en > TTL_MS;
    });
    if (!falta.length) return;
    let vivo = true;
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      void Promise.resolve(supabase.rpc('web_chispas', { p_casa: casa, p_items: falta.slice(0, 200) }).abortSignal(ctl.signal))
        .then((r) => {
          if (r.error) return; // la columna se queda vacía
          const recibidas = new Map<number, FilaChispa>();
          for (const f of (r.data ?? []) as FilaChispa[]) recibidas.set(f.item, f);
          const en = Date.now();
          for (const i of falta.slice(0, 200)) CACHE.set(clave(casa, i), { en, fila: recibidas.get(i) ?? null });
          if (vivo) setVersion((v) => v + 1);
        })
        .catch(() => { /* sin chispas: no rompe nada */ });
    }, 300);
    return () => {
      vivo = false;
      clearTimeout(timer);
      ctl.abort();
    };
  }, [casa, lista, activo]);
  return (item) => CACHE.get(clave(casa, item))?.fila;
}

const W = 80;
const H = 22;
const PAD = 3;

/** Minigráfico de 24 h. Mientras no hay datos deja un hueco del mismo tamaño. */
export function Chispa({ fila, actual, ahora }: { fila: FilaChispa | null | undefined; actual: number | null | undefined; ahora: number }) {
  const hueco = <span className="chispa" aria-hidden="true" />;
  if (!fila) return hueco;
  const c = puntosChispa(fila.t, fila.precio, ahora);
  if (c.min === null || c.max === null || c.tramos.length === 0) return hueco;
  const { min, max } = c;
  const px = (x: number) => PAD + x * (W - 2 * PAD);
  const py = (y: number) => (max > min ? PAD + (1 - (y - min) / (max - min)) * (H - 2 * PAD) : H / 2);
  const zona = zonaPrecio(actual && actual > 0 ? actual : c.ultimo, min, max);
  const color = zona === 'bajo' ? 'var(--ok)' : zona === 'alto' ? 'var(--mal)' : 'var(--suave)';
  const titulo = tr('Últimas 24 h: mín {min}, máx {max}', { min: precioTexto(min), max: precioTexto(max) });
  return (
    <span className="chispa" title={titulo}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titulo}>
        {c.tramos.map((tr, i) => (
          <polyline key={i} points={tr.map((p) => `${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ')} fill="none" stroke="var(--suave)" strokeWidth={1.3} strokeLinejoin="round" />
        ))}
        {c.ultimo !== null && <circle cx={px(1)} cy={py(c.ultimo)} r={2.6} fill={color} />}
      </svg>
    </span>
  );
}
