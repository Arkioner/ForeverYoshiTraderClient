import { useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { comparar, tr } from './i18n';

const CONSULTA = '(max-width: 639.98px)';

/** true por debajo de 640 px: las pantallas cambian la tabla por una lista de tarjetas (solo cambia el render). */
export function useEsMovil(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(CONSULTA);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(CONSULTA).matches,
    () => false,
  );
}

export interface OpcionOrden<T> {
  k: string;
  titulo: string;
  valor: (x: T) => number | string | null;
  /** dirección al elegirla (por defecto, de mayor a menor) */
  desc?: boolean;
}

export function ordenarPor<T>(items: T[], valor: (x: T) => number | string | null, desc: boolean): T[] {
  const dir = desc ? -1 : 1;
  return items
    .map((x) => ({ x, v: valor(x) }))
    .sort((a, b) => {
      if (a.v === null && b.v === null) return 0;
      if (a.v === null) return 1;
      if (b.v === null) return -1;
      if (typeof a.v === 'string' || typeof b.v === 'string') return comparar(String(a.v), String(b.v)) * dir;
      return (a.v - b.v) * dir;
    })
    .map((e) => e.x);
}

export function SelectorOrden({ opciones, k, desc, onCambio, onDir }: {
  opciones: { k: string; titulo: string }[];
  k: string;
  desc: boolean;
  onCambio: (k: string) => void;
  onDir: () => void;
}) {
  return (
    <div className="ordenar-movil">
      <label>{tr('Ordenar por')}
        <select value={k} onChange={(e) => onCambio(e.target.value)}>
          {opciones.map((o) => <option key={o.k} value={o.k}>{tr(o.titulo)}</option>)}
        </select>
      </label>
      <button type="button" onClick={onDir} aria-label={desc ? tr('De mayor a menor') : tr('De menor a mayor')} title={desc ? tr('De mayor a menor') : tr('De menor a mayor')}>{desc ? '▼' : '▲'}</button>
    </div>
  );
}

/** Ordena una lista con la opción elegida y da el selector "Ordenar por" para móvil. */
export function useOrden<T>(items: T[], opciones: OpcionOrden<T>[], inicial: string): { ordenados: T[]; selector: ReactNode } {
  const def = opciones.find((o) => o.k === inicial) ?? opciones[0];
  const [k, setK] = useState(def.k);
  const [desc, setDesc] = useState(def.desc ?? true);
  const ref = useRef(opciones);
  ref.current = opciones;
  const ordenados = useMemo(() => {
    const op = ref.current.find((o) => o.k === k) ?? ref.current[0];
    return ordenarPor(items, op.valor, desc);
  }, [items, k, desc]);
  const selector = (
    <SelectorOrden opciones={opciones} k={k} desc={desc}
      onCambio={(nk) => { setK(nk); setDesc(opciones.find((o) => o.k === nk)?.desc ?? true); }}
      onDir={() => setDesc((d) => !d)} />
  );
  return { ordenados, selector };
}

export interface Cifra {
  etiqueta: string;
  valor: ReactNode;
}

/** Tarjeta compacta: título arriba, 2-3 cifras grandes y el resto al tocarla. */
export function TarjetaMovil({ titulo, cifras, extra, acciones, detalle }: {
  titulo: ReactNode;
  cifras: Cifra[];
  extra?: ReactNode;
  acciones?: ReactNode;
  detalle?: ReactNode;
}) {
  const [abierta, setAbierta] = useState(false);
  return (
    <div className={`tarjeta-movil ${detalle ? 'desplegable' : ''}`}
      onClick={(e) => {
        if (!detalle || (e.target as HTMLElement).closest('a,button,input,select,label,textarea')) return;
        setAbierta((a) => !a);
      }}>
      <div className="tm-titulo">{titulo}</div>
      <div className="tm-cifras">
        {cifras.map((c) => (
          <div className="tm-cifra" key={c.etiqueta}>
            <div className="tm-et">{c.etiqueta}</div>
            <div className="tm-val">{c.valor}</div>
          </div>
        ))}
      </div>
      {extra && <div className="tm-extra">{extra}</div>}
      {acciones && <div className="tm-acciones">{acciones}</div>}
      {detalle && (
        <>
          <button type="button" className="tm-mas" aria-expanded={abierta} onClick={() => setAbierta((a) => !a)}>{abierta ? tr('Menos ▴') : tr('Más ▾')}</button>
          {abierta && <div className="tm-detalle">{detalle}</div>}
        </>
      )}
    </div>
  );
}

/** Pares etiqueta / valor del detalle de una tarjeta. */
export function DetalleMovil({ filas }: { filas: Cifra[] }) {
  return (
    <dl className="metricas">
      {filas.map((f) => (
        <div className="fila-dl" key={f.etiqueta}><dt>{f.etiqueta}</dt><dd>{f.valor}</dd></div>
      ))}
    </dl>
  );
}
