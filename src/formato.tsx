import type { ReactNode } from 'react';
import { fiabilidad } from './calculos';
import type { Calidad, Objeto, Resumen } from './tipos';

export const COLOR_CALIDAD: Record<Calidad, string> = {
  POOR: '#9d9d9d',
  COMMON: '#ffffff',
  UNCOMMON: '#1eff00',
  RARE: '#0070dd',
  EPIC: '#a335ee',
  LEGENDARY: '#ff8000',
};

export function partesPrecio(cobre: number): { o: number; p: number; c: number } {
  const v = Math.round(Math.abs(cobre));
  return { o: Math.floor(v / 10000), p: Math.floor((v % 10000) / 100), c: v % 100 };
}

/** Texto plano: 12o 34p 56c */
export function precioTexto(cobre: number | null | undefined): string {
  if (cobre === null || cobre === undefined || !isFinite(cobre)) return '-';
  const { o, p, c } = partesPrecio(cobre);
  const s = [o ? `${o.toLocaleString('es-ES')}o` : '', p ? `${p}p` : '', c ? `${c}c` : ''].filter(Boolean).join(' ');
  const txt = s || '0c';
  return cobre < 0 && Math.round(Math.abs(cobre)) > 0 ? `-${txt}` : txt;
}

export function Precio({ v }: { v: number | null | undefined }) {
  if (v === null || v === undefined || !isFinite(v)) return <span className="muted">-</span>;
  const { o, p, c } = partesPrecio(v);
  const neg = v < 0 && Math.round(Math.abs(v)) > 0;
  const out: ReactNode[] = [];
  if (o) out.push(<span key="o" className="oro">{o.toLocaleString('es-ES')}o</span>);
  if (p) out.push(<span key="p" className="plata">{p}p</span>);
  if (c || (!o && !p)) out.push(<span key="c" className="cobre">{c}c</span>);
  return <span className="precio">{neg ? '-' : ''}{out.map((e, i) => (i ? [' ', e] : e))}</span>;
}

export function num(n: number | null | undefined, dec = 0): string {
  if (n === null || n === undefined || !isFinite(n)) return '-';
  return n.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

/** "una" o "unas N" (aproximado) para frases tipo "unas 15 al día". */
export function unas(n: number, dec = 0): string {
  return n === 1 ? 'una' : `unas ${num(n, n % 1 === 0 ? 0 : dec)}`;
}

export function pct(n: number | null | undefined, dec = 0): string {
  if (n === null || n === undefined || !isFinite(n)) return '-';
  return `${num(n * 100, dec)} %`;
}

export function duracion(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = min / 60;
  if (h < 48) return `${num(h, h < 10 ? 1 : 0)} h`;
  return `${Math.round(h / 24)} d`;
}

export function enlaceWowhead(id: number): string {
  return `https://www.wowhead.com/classic/es/item=${id}`;
}

export function nombreObjeto(id: number, o?: Objeto): string {
  return o?.nombre ? o.nombre : `Objeto #${id}`;
}

export function NombreObjeto({ id, objeto }: { id: number; objeto?: Objeto }) {
  const color = objeto?.calidad ? COLOR_CALIDAD[objeto.calidad] : '#c9c9c9';
  return (
    <span className="objeto-nombre">
      {objeto?.icono ? (
        <img src={objeto.icono} width={20} height={20} alt="" loading="lazy" className="icono" />
      ) : (
        <span className="icono vacio" />
      )}
      <span style={{ color }}>{nombreObjeto(id, objeto)}</span>
    </span>
  );
}

export function Fiabilidad({ r }: { r: Resumen }) {
  const f = fiabilidad(r);
  const txt = f.nivel === 'alta' ? 'Alta' : f.nivel === 'media' ? 'Media' : 'Baja';
  return (
    <span className="fiab" title={f.motivo}>
      <span className={`punto ${f.nivel}`} />
      {txt}
    </span>
  );
}

export const horaMadrid = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
export const soloHoraMadrid = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid',
  hour: '2-digit',
  minute: '2-digit',
});

/** Precio mínimo con una etiqueta "juego" si viene de un escaneo del juego más reciente que la API. */
export function PrecioMin({ r }: { r: Resumen | null | undefined }) {
  if (!r) return <span className="muted">-</span>;
  if (r.fuentePrecio !== 'juego') return <Precio v={r.precio_min} />;
  const hace = duracion(Date.now() - new Date(r.t_foto).getTime());
  const titulo = `Escaneo de ${r.quienPrecio ?? 'un jugador'}, hace ${hace}. La API decía ${precioTexto(r.precioApi)}`;
  return (
    <span title={titulo}>
      <Precio v={r.precio_min} /> <span className="etiqueta-origen juego">juego</span>
    </span>
  );
}
