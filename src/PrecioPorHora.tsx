import { useMemo } from 'react';
import { analizarHoras } from './horas';
import { DIAS_FIABLE, perfilPrecio, type PerfilPrecioCasa } from './perfilPrecio';
import { precioTexto } from './formato';
import { CASAS, CASA_IDS, type CasaId, type HistorialFila, type Perfil } from './tipos';
import { tr } from './i18n';

const COLOR: Record<CasaId, string> = { 113: '#e5604d', 116: '#4aa3df' };
const VERDE = '#4caf7a';
const AMBAR = '#d4a64a';
const W = 288;
const BW = 9.2;
const GAP = 2.6;

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** Desviación respecto a la media como texto: 0,95 -> "−5 %"; 1,04 -> "+4 %". */
export function pctRel(r: number | null): string {
  if (r === null) return '–';
  const v = Math.round((r - 1) * 100);
  return v === 0 ? '0 %' : `${v > 0 ? '+' : '−'}${Math.abs(v)} %`;
}

function Barras({ vals, color, alto, etiqueta, comprar, vender, titulo }: {
  vals: (number | null)[]; color: string; alto: number; etiqueta: string;
  comprar?: number | null; vender?: number | null; titulo: (h: number) => string;
}) {
  const mitad = (alto - 16) / 2;
  const mid = mitad + 2;
  const escala = Math.max(0.05, ...vals.map((v) => (v === null ? 0 : Math.abs(v - 1))));
  return (
    <svg viewBox={`0 0 ${W} ${alto}`} width="100%" role="img" aria-label={etiqueta} className="barras-horas">
      <line x1={0} x2={W} y1={mid} y2={mid} stroke="#2a2f3a" />
      {vals.map((v, i) => {
        const x = i * (BW + GAP);
        const d = v === null ? 0 : v - 1;
        const h = Math.max(Math.abs(d) / escala * mitad, v !== null && d !== 0 ? 1 : 0);
        const fill = i === comprar ? VERDE : i === vender ? AMBAR : color;
        return (
          <rect key={i} x={x} y={d >= 0 ? mid - h : mid} width={BW} height={h} rx={1.5} fill={fill}
            opacity={i === comprar || i === vender ? 1 : 0.5}>
            <title>{titulo(i)}</title>
          </rect>
        );
      })}
      {[0, 6, 12, 18, 23].map((i) => (
        <text key={i} x={i * (BW + GAP) + BW / 2} y={alto - 3} textAnchor={i === 0 ? 'start' : i === 23 ? 'end' : 'middle'} fontSize="10" fill="#9aa1ad">{i}h</text>
      ))}
    </svg>
  );
}

function frase(p: PerfilPrecioCasa): string {
  const casa = CASAS[p.casa].nombre;
  if (p.plano || p.mejorCompra === null || p.mejorVenta === null) {
    return tr('{casa}: el precio casi no cambia a lo largo del día (menos de un 2 % de diferencia), no compensa esperar a una hora concreta.', { casa });
  }
  const n = Math.max(1, Math.round(p.dias));
  const datos = n === 1 ? tr('Con {n} día de datos.', { n }) : tr('Con {n} días de datos.', { n });
  return tr('{casa}: más barato hacia las {c} ({pc}), más caro hacia las {v} ({pv}). {datos}', {
    casa, c: hh(p.mejorCompra), pc: pctRel(p.relCompra), v: hh(p.mejorVenta), pv: pctRel(p.relVenta), datos,
  });
}

function Casa({ p, ventas }: { p: PerfilPrecioCasa; ventas: (number | null)[] }) {
  const casa = CASAS[p.casa].nombre;
  if (!p.hayDatos) {
    return (
      <div className="cuando-casa">
        <h4 style={{ color: COLOR[p.casa] }}>{casa}</h4>
        <p className="muted">{tr('Aún no hay datos por hora de este objeto')}</p>
      </div>
    );
  }
  const n = Math.max(1, Math.round(p.dias));
  const grupos = Array.from({ length: 8 }, (_, g) => {
    const hs = p.horas.slice(g * 3, g * 3 + 3);
    const med = (f: (x: (typeof hs)[number]) => number | null) => {
      const v = hs.map(f).filter((x): x is number => x !== null);
      return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
    };
    const vs = hs.map((x) => ventas[x.hora]).filter((x): x is number => x !== null && x !== undefined);
    return {
      g, desde: g * 3, hasta: g * 3 + 3,
      precio: med((x) => x.precioRel), oferta: med((x) => x.ofertaRel), abs: med((x) => x.precioAbs),
      ventas: vs.length ? vs.reduce((s, x) => s + x, 0) / vs.length : null,
      compra: p.mejorCompra !== null && Math.floor(p.mejorCompra / 3) === g,
      venta: p.mejorVenta !== null && Math.floor(p.mejorVenta / 3) === g,
    };
  });
  return (
    <div className="cuando-casa">
      <h4 style={{ color: COLOR[p.casa] }}>{casa}</h4>
      <p><b>{frase(p)}</b></p>
      {p.dias < DIAS_FIABLE && (
        <p className="ambar">{n === 1
          ? tr('Solo hay {n} día de datos: el patrón por hora puede ser casualidad; mejorará con los días.', { n })
          : tr('Solo hay {n} días de datos: el patrón por hora puede ser casualidad; mejorará con los días.', { n })}</p>
      )}
      <p className="muted" style={{ marginBottom: 0 }}>{tr('Precio mínimo frente a la media del día')}</p>
      <Barras vals={p.horas.map((x) => x.precioRel)} color={COLOR[p.casa]} alto={84} comprar={p.mejorCompra} vender={p.mejorVenta}
        etiqueta={tr('Precio relativo por hora del día en {casa}', { casa })}
        titulo={(h) => {
          const x = p.horas[h];
          return `${hh(h)} · ${x.precioRel === null ? tr('sin datos') : tr('precio {p} frente a la media', { p: pctRel(x.precioRel) })}${x.precioAbs !== null ? tr(' · reciente {p}', { p: precioTexto(Math.round(x.precioAbs)) }) : ''}`;
        }} />
      <p className="muted" style={{ marginBottom: 0 }}>{tr('Unidades en venta frente a la media del día')}</p>
      <Barras vals={p.horas.map((x) => x.ofertaRel)} color="#8a93a6" alto={58}
        etiqueta={tr('Oferta relativa por hora del día en {casa}', { casa })}
        titulo={(h) => `${hh(h)} · ${p.horas[h].ofertaRel === null ? tr('sin datos') : tr('oferta {p} frente a la media', { p: pctRel(p.horas[h].ofertaRel) })}`} />
      <table className="tabla-precio-hora">
        <thead>
          <tr><th>{tr('Horas')}</th><th>{tr('Precio')}</th><th>{tr('Oferta')}</th><th>{tr('Ventas/h')}</th><th>{tr('Reciente')}</th></tr>
        </thead>
        <tbody>
          {grupos.map((g) => (
            <tr key={g.g} style={g.compra ? { color: VERDE } : g.venta ? { color: AMBAR } : undefined}>
              <td>{g.desde}–{g.hasta}h{g.compra ? ` ${tr('comprar')}` : g.venta ? ` ${tr('vender')}` : ''}</td>
              <td>{pctRel(g.precio)}</td>
              <td>{pctRel(g.oferta)}</td>
              <td>{g.ventas === null ? '–' : g.ventas.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
              <td>{g.abs === null ? '–' : precioTexto(Math.round(g.abs))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Tarjeta "Precio y oferta por hora del día": cuándo conviene comprar y cuándo vender en cada casa (horario de Madrid). */
export default function PrecioPorHora({ hist, perfil }: { hist: HistorialFila[]; perfil?: Perfil }) {
  const datos = useMemo(() => CASA_IDS.map((c) => {
    const ventas = analizarHoras(hist, c, perfil).franjas.map((f) => f.ventasHora);
    return { ventas, p: perfilPrecio(perfil, hist, c, ventas) };
  }), [hist, perfil]);
  const hay = datos.some((d) => d.p.hayDatos);
  return (
    <div className="tarjeta">
      <h3>{tr('Precio y oferta por hora del día')}</h3>
      {!hay ? <p className="muted">{tr('Aún no hay datos por hora de este objeto')}</p> : (
        <>
          <div className="cuando">
            {datos.map((d) => <Casa key={d.p.casa} p={d.p} ventas={d.ventas} />)}
          </div>
          <p className="muted" style={{ fontSize: 12 }}>{tr('Horario de Madrid. Verde: la hora más barata para comprar. Ámbar: la hora más cara para vender, entre las que se vende al menos la mitad que de media. Los porcentajes comparan cada hora con la media de su día; "Reciente" es el precio mínimo medio de los últimos días.')}</p>
        </>
      )}
    </div>
  );
}
