import type { ReactNode } from 'react';
import { fiabilidad } from './calculos';
import { idioma, locale, nombreObjeto as nombreEn, tr } from './i18n';
import { nombreServicio } from './servicios';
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

/** Abreviaturas de moneda: oro / plata / cobre en español, g / s / c en inglés. */
const MONEDA = { es: { o: 'o', p: 'p', c: 'c' }, en: { o: 'g', p: 's', c: 'c' } } as const;
const mon = () => MONEDA[idioma()];

/** Texto plano: 12o 34p 56c (12g 34s 56c en inglés) */
export function precioTexto(cobre: number | null | undefined): string {
  if (cobre === null || cobre === undefined || !isFinite(cobre)) return '-';
  const { o, p, c } = partesPrecio(cobre);
  const m = mon();
  const s = [o ? `${o.toLocaleString(locale())}${m.o}` : '', p ? `${p}${m.p}` : '', c ? `${c}${m.c}` : ''].filter(Boolean).join(' ');
  const txt = s || `0${m.c}`;
  return cobre < 0 && Math.round(Math.abs(cobre)) > 0 ? `-${txt}` : txt;
}

export function Precio({ v }: { v: number | null | undefined }) {
  if (v === null || v === undefined || !isFinite(v)) return <span className="muted">-</span>;
  const { o, p, c } = partesPrecio(v);
  const neg = v < 0 && Math.round(Math.abs(v)) > 0;
  const m = mon();
  const out: ReactNode[] = [];
  if (o) out.push(<span key="o" className="oro">{o.toLocaleString(locale())}{m.o}</span>);
  if (p) out.push(<span key="p" className="plata">{p}{m.p}</span>);
  if (c || (!o && !p)) out.push(<span key="c" className="cobre">{c}{m.c}</span>);
  return <span className="precio">{neg ? '-' : ''}{out.map((e, i) => (i ? [' ', e] : e))}</span>;
}

export function num(n: number | null | undefined, dec = 0): string {
  if (n === null || n === undefined || !isFinite(n)) return '-';
  return n.toLocaleString(locale(), { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

/** Ventas por día: sin decimales desde 100, con uno por debajo. */
export function ventasTxt(n: number | null | undefined): string {
  return num(n, n !== null && n !== undefined && n >= 100 ? 0 : 1);
}

/** "una" o "unas N" (aproximado) para frases tipo "unas 15 al día" ("one" / "about 15" en inglés). */
export function unas(n: number, dec = 0): string {
  return n === 1 ? tr('una') : tr('unas {n}', { n: num(n, n % 1 === 0 ? 0 : dec) });
}

/** Como `unas`, para ventas por día (0 decimales desde 100). */
export function unasVentas(n: number): string {
  return unas(n, n >= 100 ? 0 : 1);
}

export function pct(n: number | null | undefined, dec = 0): string {
  if (n === null || n === undefined || !isFinite(n)) return '-';
  return idioma() === 'en' ? `${num(n * 100, dec)}%` : `${num(n * 100, dec)} %`;
}

export function duracion(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = min / 60;
  if (h < 48) return `${num(h, h < 10 ? 1 : 0)} h`;
  return `${Math.round(h / 24)} d`;
}

export function enlaceWowhead(id: number): string {
  return `https://www.wowhead.com/classic/${idioma() === 'en' ? '' : 'es/'}item=${id}`;
}

export function nombreObjeto(id: number, o?: Objeto): string {
  return nombreEn(o) || nombreServicio(id) || tr('Objeto #{id}', { id });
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
  const txt = f.nivel === 'alta' ? tr('Alta') : f.nivel === 'media' ? tr('Media') : tr('Baja');
  return (
    <span className="fiab" title={f.motivo}>
      <span className={`punto ${f.nivel}`} />
      {txt}
    </span>
  );
}

const FORMATOS = new Map<string, Intl.DateTimeFormat>();
/** Formateador de fecha/hora en horario de Madrid (24 h) según el idioma actual; se reutiliza por idioma. */
function formatoMadrid(tipo: 'fechaHora' | 'hora'): Intl.DateTimeFormat {
  const k = `${tipo}|${locale()}`;
  let f = FORMATOS.get(k);
  if (!f) {
    f = new Intl.DateTimeFormat(locale(), {
      timeZone: 'Europe/Madrid',
      hourCycle: 'h23',
      ...(tipo === 'fechaHora' ? { day: '2-digit', month: '2-digit' } : {}),
      hour: '2-digit',
      minute: '2-digit',
    });
    FORMATOS.set(k, f);
  }
  return f;
}
export const horaMadrid = { format: (d?: Date | number) => formatoMadrid('fechaHora').format(d) };
export const soloHoraMadrid = { format: (d?: Date | number) => formatoMadrid('hora').format(d) };

/** Fecha y hora completas del navegador en el idioma actual (para los `title`). */
export function fechaLarga(ms: number): string {
  return new Date(ms).toLocaleString(locale(), { hourCycle: 'h23' });
}

/** Precio mínimo con una etiqueta "juego" si viene de un escaneo del juego más reciente que la API. */
export function PrecioMin({ r }: { r: Resumen | null | undefined }) {
  if (!r) return <span className="muted">-</span>;
  if (r.fuentePrecio !== 'juego') return <Precio v={r.precio_min} />;
  const hace = duracion(Date.now() - new Date(r.t_foto).getTime());
  const titulo = tr('Escaneo de {quien}, hace {hace}. La API decía {precio}', { quien: r.quienPrecio ?? tr('un jugador'), hace, precio: precioTexto(r.precioApi) });
  return (
    <span title={titulo}>
      <Precio v={r.precio_min} /> <span className="etiqueta-origen juego">{tr('juego')}</span>
    </span>
  );
}
