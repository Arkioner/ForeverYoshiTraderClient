import { useEffect, useMemo, useRef, useState } from 'react';
import { CASAS, CASA_IDS, type CasaId, type HistorialFila } from './tipos';
import { horaMadrid, num, precioTexto } from './formato';
import { T, tr } from './i18n';

const H = 3600000;
const COLOR: Record<CasaId, string> = { 113: '#e5604d', 116: '#4aa3df' };

interface Punto {
  precio: number | null;
  mediana: number | null;
  listadas: number | null;
  vend: number;
  ventaMin: number | null;
  ventaPrecio: number | null;
}

type Serie = 'precio' | 'mediana' | 'habitual' | 'ventaMin' | 'ventaPrecio' | 'ventaHabitual';
const SERIES: { k: Serie; nombre: string; dash?: string; ancho: number }[] = [
  { k: 'precio', nombre: T('precio mín de oferta'), ancho: 2 },
  { k: 'mediana', nombre: T('mediana de ofertas'), dash: '5 4', ancho: 1.5 },
  { k: 'habitual', nombre: T('habitual de ofertas'), dash: '1 5', ancho: 2 },
  { k: 'ventaMin', nombre: T('venta mínima'), dash: '6 2 1 2', ancho: 1.2 },
  { k: 'ventaPrecio', nombre: T('precio de venta'), ancho: 1.2 },
  { k: 'ventaHabitual', nombre: T('venta habitual'), dash: '10 3 2 3', ancho: 2 },
];
const POR_DEFECTO: Serie[] = ['precio', 'ventaPrecio', 'ventaHabitual'];
const CLAVE_LS = 'fyt.grafico.series';

function leerSeries(): Set<Serie> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CLAVE_LS) ?? 'null');
    if (Array.isArray(v)) return new Set(SERIES.map((x) => x.k).filter((k) => v.includes(k)));
  } catch { /* sin almacenamiento: valores por defecto */ }
  return new Set(POR_DEFECTO);
}

/** Muestra del trazo de una serie (el color de la casa lo da la casa; el estilo, el tipo de serie). */
function Muestra({ k }: { k: Serie }) {
  const s = SERIES.find((x) => x.k === k)!;
  const marca = k === 'ventaPrecio' ? <circle cx="11" cy="6" r="2.5" fill="currentColor" /> : k === 'ventaMin' ? <rect x="8.5" y="3.5" width="5" height="5" fill="none" stroke="currentColor" strokeWidth="1.2" /> : null;
  return (
    <svg width="22" height="12" aria-hidden="true" style={{ flex: 'none' }}>
      <line x1="0" x2="22" y1="6" y2="6" stroke="currentColor" strokeWidth={s.ancho} strokeDasharray={s.dash} strokeLinecap={k === 'habitual' ? 'round' : undefined} />
      {marca}
    </svg>
  );
}

function construir(filas: HistorialFila[], finMs: number | null) {
  if (!filas.length) return null;
  const buckets = filas.map((f) => Math.floor(new Date(f.t).getTime() / H));
  const ini = Math.min(...buckets);
  let fin = Math.max(...buckets);
  if (finMs !== null) fin = Math.max(fin, Math.floor(finMs / H));
  const n = fin - ini + 1;
  const series = {} as Record<CasaId, Punto[]>;
  for (const c of CASA_IDS) {
    const pts: Punto[] = Array.from({ length: n }, () => ({ precio: null, mediana: null, listadas: null, vend: 0, ventaMin: null, ventaPrecio: null }));
    const propias = filas
      .filter((f) => f.casa === c)
      .map((f) => ({ f, b: Math.floor(new Date(f.t).getTime() / H) }))
      .sort((a, b) => new Date(a.f.t).getTime() - new Date(b.f.t).getTime());
    let idx = 0;
    let est: { precio: number | null; mediana: number | null; listadas: number | null } | null = null;
    for (let i = 0; i < n; i++) {
      const b = ini + i;
      while (idx < propias.length && propias[idx].b <= b) {
        const { f, b: bf } = propias[idx];
        // listadas = 0: no hay nada en venta, la línea se corta
        est = f.listadas === 0 ? { precio: null, mediana: null, listadas: 0 } : { precio: f.precio_min, mediana: f.mediana, listadas: f.listadas };
        if (bf === b && f.horas !== null) pts[i].vend += f.horas > 1.5 ? f.vend / f.horas : f.vend; // fila diaria: ritmo por hora
        if (f.vend > 0 && f.oro > 0) {
          pts[i].ventaPrecio = f.oro / f.vend;
          pts[i].ventaMin = f.venta_min;
        }
        idx++;
      }
      if (est) {
        pts[i].precio = est.precio;
        pts[i].mediana = est.mediana;
        pts[i].listadas = est.listadas;
      }
    }
    series[c] = pts;
  }
  return { ini, n, series };
}

function trazo(vals: (number | null)[], x: (i: number) => number, y: (v: number) => number, maxHueco = Infinity): string {
  let d = '';
  let abierto = false;
  let ult = -1;
  vals.forEach((v, i) => {
    if (v === null) {
      if (!Number.isFinite(maxHueco)) abierto = false;
      return;
    }
    if (i - ult > maxHueco) abierto = false;
    ult = i;
    d += `${abierto ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    abierto = true;
  });
  return d;
}

export default function Grafico({ filas, finMs, habitual, ventaHabitual }: { filas: HistorialFila[]; finMs: Partial<Record<CasaId, number>>; habitual?: Partial<Record<CasaId, number>>; ventaHabitual?: Partial<Record<CasaId, number>> }) {
  const caja = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  const [hover, setHover] = useState<{ i: number; px: number } | null>(null);
  const [vis, setVis] = useState<Set<Serie>>(leerSeries);
  const alterna = (k: Serie) => setVis((a) => {
    const n = new Set(a);
    if (n.has(k)) n.delete(k); else n.add(k);
    try { localStorage.setItem(CLAVE_LS, JSON.stringify([...n])); } catch { /* preferencia no guardada */ }
    return n;
  });

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(280, el.clientWidth)));
    ro.observe(el);
    setW(Math.max(280, el.clientWidth));
    return () => ro.disconnect();
  }, []);

  const fin = useMemo(() => {
    const v = Object.values(finMs);
    return v.length ? Math.max(...v) : null;
  }, [finMs]);
  const d = useMemo(() => construir(filas, fin), [filas, fin]);
  if (!d) return <p className="muted">{tr('Sin historial para este objeto.')}</p>;

  const mIzq = w < 520 ? 78 : 104;
  const mDer = 12;
  const hP = 240;
  const hB = 90;
  const gap = 26;
  const H_TOT = 14 + hP + gap + hB + 26;
  const pw = w - mIzq - mDer;
  const xi = (i: number) => mIzq + (d.n > 1 ? (i / (d.n - 1)) * pw : pw / 2);

  const todos: number[] = [];
  for (const c of CASA_IDS) for (const p of d.series[c]) {
    if (vis.has('precio') && p.precio !== null) todos.push(p.precio);
    if (vis.has('mediana') && p.mediana !== null) todos.push(p.mediana);
    if (vis.has('ventaMin') && p.ventaMin !== null) todos.push(p.ventaMin);
    if (vis.has('ventaPrecio') && p.ventaPrecio !== null) todos.push(p.ventaPrecio);
  }
  for (const c of CASA_IDS) {
    const h = habitual?.[c];
    if (vis.has('habitual') && h) todos.push(h);
    const v = ventaHabitual?.[c];
    if (vis.has('ventaHabitual') && v) todos.push(v);
  }
  let lo = todos.length ? Math.min(...todos) : 0;
  let hi = todos.length ? Math.max(...todos) : 1;
  if (hi === lo) { hi = lo + 1; lo = Math.max(0, lo - 1); }
  const pad = (hi - lo) * 0.06;
  lo = Math.max(0, lo - pad);
  hi = hi + pad;
  const yP = (v: number) => 14 + hP - ((v - lo) / (hi - lo)) * hP;

  const maxV = Math.max(1, ...CASA_IDS.flatMap((c) => d.series[c].map((p) => p.vend)));
  const yB0 = 14 + hP + gap + hB;
  const yB = (v: number) => yB0 - (v / maxV) * hB;
  const bw = Math.max(1, Math.min(8, pw / d.n / 2 - 0.5));

  const pasos = [1, 2, 3, 6, 12, 24, 48, 168];
  const paso = pasos.find((p) => d.n / p <= 7) ?? 168;
  const ticksX: number[] = [];
  for (let i = 0; i < d.n; i++) if ((d.ini + i) % paso === 0 && xi(i) + 40 < w) ticksX.push(i);
  const fmtX = (i: number) => {
    const s = horaMadrid.format(new Date((d.ini + i) * H));
    return paso >= 24 ? s.split(',')[0].trim() : s.replace(',', '');
  };
  const ticksY = Array.from({ length: 5 }, (_, k) => lo + ((hi - lo) * k) / 4);

  const mueve = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = Math.round(((px - mIzq) / pw) * (d.n - 1));
    setHover(i < 0 || i >= d.n ? null : { i, px });
  };

  const fi = hover?.i ?? 0;
  return (
    <div>
      <div className="leyenda">
        {CASA_IDS.map((c) => (
          <span key={c}><i style={{ borderColor: COLOR[c], borderTopWidth: 6 }} />{CASAS[c].nombre}</span>
        ))}
      </div>
      <div className="chips-serie" role="group" aria-label={tr('Series visibles')}>
        {SERIES.map((x) => (
          <button key={x.k} type="button" className="chip-serie" aria-pressed={vis.has(x.k)} onClick={() => alterna(x.k)}>
            <Muestra k={x.k} />{tr(x.nombre)}
          </button>
        ))}
      </div>
      <div className="grafico-caja" ref={caja}>
        <svg viewBox={`0 0 ${w} ${H_TOT}`} width={w} height={H_TOT} role="img"
          aria-label={tr('Historial de precios y ventas')} onPointerMove={mueve} onPointerLeave={() => setHover(null)} style={{ touchAction: 'pan-y' }}>
          {ticksY.map((v, k) => (
            <g key={k}>
              <line x1={mIzq} x2={w - mDer} y1={yP(v)} y2={yP(v)} stroke="#2a2f3a" />
              <text x={mIzq - 6} y={yP(v) + 4} textAnchor="end" fontSize="11" fill="#9aa1ad">{precioTexto(Math.round(v))}</text>
            </g>
          ))}
          {ticksX.map((i) => (
            <g key={i}>
              <line x1={xi(i)} x2={xi(i)} y1={14} y2={yB0} stroke="#20242d" />
              <text x={xi(i)} y={yB0 + 16} textAnchor="middle" fontSize="11" fill="#9aa1ad">{fmtX(i)}</text>
            </g>
          ))}
          {CASA_IDS.map((c) => (
            <g key={c}>
              {vis.has('habitual') && habitual?.[c] ? <line x1={mIzq} x2={w - mDer} y1={yP(habitual[c]!)} y2={yP(habitual[c]!)} stroke={COLOR[c]} strokeWidth="2" strokeDasharray="1 5" strokeLinecap="round" opacity="0.95" /> : null}
              {vis.has('ventaHabitual') && ventaHabitual?.[c] ? <line x1={mIzq} x2={w - mDer} y1={yP(ventaHabitual[c]!)} y2={yP(ventaHabitual[c]!)} stroke={COLOR[c]} strokeWidth="2" strokeDasharray="10 3 2 3" opacity="0.95" /> : null}
              {vis.has('mediana') && <path d={trazo(d.series[c].map((p) => p.mediana), xi, yP)} fill="none" stroke={COLOR[c]} strokeWidth="1.5" strokeDasharray="5 4" opacity="0.8" />}
              {vis.has('precio') && <path d={trazo(d.series[c].map((p) => p.precio), xi, yP)} fill="none" stroke={COLOR[c]} strokeWidth="2" />}
              {vis.has('ventaMin') && (
                <>
                  <path d={trazo(d.series[c].map((p) => p.ventaMin), xi, yP, 3)} fill="none" stroke={COLOR[c]} strokeWidth="1.2" strokeDasharray="6 2 1 2" opacity="0.85" />
                  {d.series[c].map((p, i) => p.ventaMin === null ? null : <rect key={i} x={xi(i) - 2.5} y={yP(p.ventaMin) - 2.5} width="5" height="5" fill="none" stroke={COLOR[c]} strokeWidth="1.2" />)}
                </>
              )}
              {vis.has('ventaPrecio') && (
                <>
                  <path d={trazo(d.series[c].map((p) => p.ventaPrecio), xi, yP, 3)} fill="none" stroke={COLOR[c]} strokeWidth="1.2" opacity="0.85" />
                  {d.series[c].map((p, i) => p.ventaPrecio === null ? null : <circle key={i} cx={xi(i)} cy={yP(p.ventaPrecio)} r="2.5" fill={COLOR[c]} />)}
                </>
              )}
            </g>
          ))}
          <text x={mIzq} y={14 + hP + gap - 8} fontSize="11" fill="#9aa1ad">{tr('Unidades vendidas por hora')}</text>
          <line x1={mIzq} x2={w - mDer} y1={yB0} y2={yB0} stroke="#2a2f3a" />
          <text x={mIzq - 6} y={yB0} textAnchor="end" fontSize="11" fill="#9aa1ad">0</text>
          <text x={mIzq - 6} y={yB0 - hB + 10} textAnchor="end" fontSize="11" fill="#9aa1ad">{num(maxV)}</text>
          {CASA_IDS.map((c, k) =>
            d.series[c].map((p, i) =>
              p.vend > 0 ? (
                <rect key={`${c}-${i}`} x={xi(i) - bw + k * bw} y={yB(p.vend)} width={bw} height={yB0 - yB(p.vend)} fill={COLOR[c]} opacity="0.85" />
              ) : null,
            ),
          )}
          {hover && <line x1={xi(fi)} x2={xi(fi)} y1={14} y2={yB0} stroke="#d4a64a" strokeDasharray="3 3" />}
          {hover && CASA_IDS.map((c) => {
            const p = d.series[c][fi];
            return vis.has('precio') && p.precio !== null ? <circle key={c} cx={xi(fi)} cy={yP(p.precio)} r="3.5" fill={COLOR[c]} /> : null;
          })}
        </svg>
        {hover && (
          <div className="tip" style={{ left: Math.min(Math.max(hover.px + 12, 0), w - 200), top: 10 }}>
            <b>{horaMadrid.format(new Date((d.ini + fi) * H)).replace(',', '')}</b>
            {CASA_IDS.map((c) => {
              const p = d.series[c][fi];
              return (
                <div key={c} style={{ color: COLOR[c] }}>
                  {CASAS[c].nombre}:{' '}
                  {p.listadas === 0 ? tr('nada en venta') : p.precio === null ? tr('sin datos') : tr('mín {min} · med {med} · {n} en venta', { min: precioTexto(p.precio), med: precioTexto(p.mediana), n: num(p.listadas) })}
                  {' · '}{tr('{n} vendidas', { n: num(p.vend) })}
                  {p.ventaPrecio !== null && p.ventaMin !== null ? <>{' · '}{tr('venta mín {min} · precio de venta {p}', { min: precioTexto(p.ventaMin), p: precioTexto(Math.round(p.ventaPrecio)) })}</> : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <p className="muted" style={{ fontSize: 12 }}>{tr('Horas en horario de Madrid. Si falta una hora se mantiene el valor anterior; si no hay nada en venta, la línea se corta. El precio de venta es oro/unidades de cada hora (o día): no hay precio de cada venta suelta.')}</p>
    </div>
  );
}
