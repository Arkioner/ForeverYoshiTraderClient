import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

/** Cuenta las veces que se ha abierto la pantalla (las que siguen montadas ocultas): al cambiar, las tablas vuelven a su orden por defecto. */
export const AperturaCtx = createContext(0);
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
          {!opciones.some((o) => o.k === k) && <option value="" disabled>{tr('Orden original')}</option>}
          {opciones.map((o) => <option key={o.k} value={o.k}>{tr(o.titulo)}</option>)}
        </select>
      </label>
      <button type="button" onClick={onDir} aria-label={desc ? tr('De mayor a menor') : tr('De menor a mayor')} title={desc ? tr('De mayor a menor') : tr('De menor a mayor')}>{desc ? '▼' : '▲'}</button>
    </div>
  );
}

export interface EstadoOrden {
  /** columna activa; '' = orden original (el de por defecto de la pantalla) */
  k: string;
  desc: boolean;
  /** clic en una cabecera o elección en el selector: columna nueva con su dirección inicial, la misma invierte */
  clic: (k: string) => void;
  /** elige la columna (dirección inicial) aunque ya esté activa */
  elegir: (k: string) => void;
  alternar: () => void;
  /** la columna se puede ordenar */
  tiene: (k: string) => boolean;
}

/** Estado del orden de una tabla. Solo vive en memoria: al volver a montar la pantalla vuelve al orden por defecto. */
export function useEstadoOrden(opciones: { k: string; desc?: boolean }[], inicial: string): EstadoOrden {
  const def = opciones.find((o) => o.k === inicial);
  const inicio = () => ({ k: def ? def.k : '', desc: def ? (def.desc ?? true) : true });
  const [e, setE] = useState(inicio);
  const apertura = useContext(AperturaCtx);
  const primera = useRef(apertura);
  useEffect(() => {
    if (primera.current === apertura) return;
    primera.current = apertura;
    setE(inicio());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apertura]);
  const ref = useRef(opciones);
  ref.current = opciones;
  const dirDe = (k: string) => ref.current.find((o) => o.k === k)?.desc ?? true;
  return {
    k: e.k,
    desc: e.desc,
    clic: (k) => setE((o) => (o.k === k ? { k, desc: !o.desc } : { k, desc: dirDe(k) })),
    elegir: (k) => setE({ k, desc: dirDe(k) }),
    alternar: () => setE((o) => ({ ...o, desc: !o.desc })),
    tiene: (k) => ref.current.some((o) => o.k === k),
  };
}

/** Cabecera de tabla ordenable: botón con flecha, aria-sort y foco de teclado. Sin `k` (o con una columna sin orden) es una cabecera normal. */
export function ThOrden({ o, k, className, title, extra, children }: {
  o: EstadoOrden;
  k?: string;
  className?: string;
  title?: string;
  /** contenido fuera del botón (por ejemplo, el icono de ayuda) */
  extra?: ReactNode;
  children?: ReactNode;
}) {
  if (!k || !o.tiene(k)) return <th className={className} title={title}>{children}{extra}</th>;
  const activa = o.k === k;
  return (
    <th className={`orden ${className ?? ''} ${activa ? 'activa' : ''}`} title={title}
      aria-sort={activa ? (o.desc ? 'descending' : 'ascending') : 'none'}>
      <button type="button" className="th-orden" onClick={() => o.clic(k)}>
        {children}{activa ? (o.desc ? ' ▼' : ' ▲') : ''}
      </button>
      {extra}
    </th>
  );
}

/** Ordena una lista con la opción elegida y da el selector "Ordenar por" para móvil y el estado para las cabeceras. `inicial` vacío = orden original. */
export function useOrden<T>(items: T[], opciones: OpcionOrden<T>[], inicial: string): { ordenados: T[]; selector: ReactNode; orden: EstadoOrden } {
  const orden = useEstadoOrden(opciones, inicial);
  const ref = useRef(opciones);
  ref.current = opciones;
  const { k, desc } = orden;
  const ordenados = useMemo(() => {
    const op = ref.current.find((o) => o.k === k);
    return op ? ordenarPor(items, op.valor, desc) : items;
  }, [items, k, desc]);
  const selector = (
    <SelectorOrden opciones={opciones} k={k} desc={desc} onCambio={orden.elegir} onDir={orden.alternar} />
  );
  return { ordenados, selector, orden };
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
