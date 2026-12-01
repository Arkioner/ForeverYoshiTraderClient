import { useMemo } from 'react';
import { avisoPocosDias, analizarHoras, fraseHoras, NOMBRES_DIA, type AnalisisHoras } from './horas';
import { Precio, num, precioTexto } from './formato';
import { CASAS, CASA_IDS, type CasaId, type HistorialFila, type Perfil } from './tipos';
import { perfilPrecio, type PerfilPrecioCasa } from './perfilPrecio';
import { tr, trx } from './i18n';

const COLOR: Record<CasaId, string> = { 113: '#e5604d', 116: '#4aa3df' };
const W = 288;
const H = 84;
const BASE = 66;
const ALTO = 56;
const BW = 9.2;
const GAP = 2.6;

function Barras({ a }: { a: AnalisisHoras }) {
  const vals = a.franjas.map((f) => f.ventasHora ?? 0);
  const max = Math.max(...vals, 0.0001);
  const dentro = new Set<number>();
  if (a.tramo) for (let i = 0; i < a.tramo.n; i++) dentro.add((a.tramo.desde + i) % 24);
  const aria = tr('Ventas por hora del día en {casa}. {frase}', { casa: CASAS[a.casa].nombre, frase: fraseHoras(a) });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={aria} className="barras-horas">
      <line x1={0} x2={W} y1={BASE} y2={BASE} stroke="#2a2f3a" />
      {a.franjas.map((f, i) => {
        const h = (vals[i] / max) * ALTO;
        const x = i * (BW + GAP);
        const precio = f.precioMedio !== null ? tr(' · precio medio {p}', { p: precioTexto(Math.round(f.precioMedio)) }) : '';
        return (
          <g key={i}>
            <rect x={x} y={BASE - h} width={BW} height={Math.max(h, vals[i] > 0 ? 1 : 0)} rx={1.5}
              fill={COLOR[a.casa]} opacity={dentro.has(i) ? 1 : 0.45}>
              <title>{`${i}:00 h · ${f.ventasHora === null ? tr('sin datos') : tr('{n} ventas por hora', { n: num(f.ventasHora, 2) })}${precio}`}</title>
            </rect>
            {dentro.has(i) && <rect x={x} y={BASE + 3} width={BW} height={2.5} rx={1} fill="#d4a64a" />}
          </g>
        );
      })}
      {[0, 6, 12, 18, 23].map((i) => (
        <text key={i} x={i * (BW + GAP) + BW / 2} y={H - 4} textAnchor={i === 0 ? 'start' : i === 23 ? 'end' : 'middle'} fontSize="10" fill="#9aa1ad">{i}h</text>
      ))}
    </svg>
  );
}

function BarrasSemana({ a }: { a: AnalisisHoras }) {
  const sem = a.semana!;
  const max = Math.max(...sem.map((d) => d.ventasHora ?? 0), 0.0001);
  return (
    <svg viewBox="0 0 288 70" width="100%" role="img" aria-label={tr('Ventas por día de la semana')} className="barras-horas">
      <line x1={0} x2={288} y1={50} y2={50} stroke="#2a2f3a" />
      {sem.map((d, i) => {
        const h = ((d.ventasHora ?? 0) / max) * 44;
        const x = i * 41 + 4;
        return (
          <g key={i}>
            <rect x={x} y={50 - h} width={33} height={h} rx={2} fill={COLOR[a.casa]} opacity={d.dia === a.mejorDia ? 1 : 0.45}>
              <title>{`${tr(NOMBRES_DIA[d.dia])}: ${d.ventasHora === null ? tr('sin datos') : tr('{n} ventas por hora', { n: num(d.ventasHora, 2) })}`}</title>
            </rect>
            <text x={x + 16.5} y={64} textAnchor="middle" fontSize="10" fill="#9aa1ad">{tr(NOMBRES_DIA[d.dia]).slice(0, 3)}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Línea "para comprar": la hora del día con el precio mínimo más bajo frente a la media de su día. */
function Compra({ p }: { p: PerfilPrecioCasa }) {
  if (!p.hayDatos || p.mejorCompra === null || p.relCompra === null) return null;
  if (p.plano) return <p><b>{tr('Para comprar:')}</b> {tr('el precio casi no cambia a lo largo del día, da igual la hora.')}</p>;
  const abs = p.horas[p.mejorCompra].precioAbs;
  const pct = `${num(Math.abs(p.relCompra - 1) * 100, 1)} %`;
  return (
    <p>
      <b>{tr('Para comprar:')}</b>{' '}
      {tr('lo más barato suele estar hacia las {h}:00, un {pct} por debajo de la media del día.', { h: p.mejorCompra, pct })}
      {abs !== null && <> {trx('Últimamente a esa hora el mínimo ha rondado {p}.', { p: <Precio v={Math.round(abs)} /> })}</>}
    </p>
  );
}

function Casa({ a, p }: { a: AnalisisHoras; p: PerfilPrecioCasa }) {
  const aviso = avisoPocosDias(a);
  return (
    <div className="cuando-casa">
      <h4 style={{ color: COLOR[a.casa] }}>{CASAS[a.casa].nombre}</h4>
      {a.estado === 'sin-datos' && <p className="muted">{tr('Aún no hay datos suficientes.')}</p>}
      {a.estado === 'insuficiente' && <p className="muted">{tr('Aún no hay datos suficientes: hacen falta al menos 24 horas de datos y unas 20 ventas.')}</p>}
      {a.estado === 'ok' && (
        <>
          <Barras a={a} />
          <p><b>{fraseHoras(a)}</b></p>
          {a.tramo && a.tramo.precioTramo !== null && a.tramo.precioResto !== null && (
            <p className="muted">{trx('En ese tramo se ha vendido a {a} de media; el resto del día, a {b}.', { a: <Precio v={Math.round(a.tramo.precioTramo)} />, b: <Precio v={Math.round(a.tramo.precioResto)} /> })}</p>
          )}
          <Compra p={p} />
          {aviso && <p className="ambar">{aviso}</p>}
          {a.semana && (
            <>
              <BarrasSemana a={a} />
              <p>{a.mejorDia !== null ? trx('El día que más se vende es el {dia}.', { dia: <b>{tr(NOMBRES_DIA[a.mejorDia])}</b> }) : tr('No se nota un día de la semana mejor que otro.')}</p>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Tarjeta "¿Cuándo se vende mejor?": ventas por hora del día (horario de Madrid) en cada casa. */
export default function CuandoSeVende({ hist, perfil }: { hist: HistorialFila[]; perfil?: Perfil }) {
  const analisis = useMemo(() => CASA_IDS.map((c) => analizarHoras(hist, c, perfil)), [hist, perfil]);
  const precios = useMemo(() => analisis.map((a) => perfilPrecio(perfil, hist, a.casa, a.franjas.map((f) => f.ventasHora))), [analisis, hist, perfil]);
  if (analisis.every((a) => a.estado === 'sin-datos')) return null;
  return (
    <div className="tarjeta">
      <h3>{tr('¿Cuándo se vende y cuándo se compra mejor?')}</h3>
      <div className="cuando">
        {analisis.map((a, i) => <Casa key={a.casa} a={a} p={precios[i]} />)}
      </div>
      <p className="muted" style={{ fontSize: 12 }}>{tr('Ventas por hora del día, en horario de Madrid. Barras más altas = se vende más a esa hora. Es una media de los días con datos, no una promesa. La hora de compra sale del precio mínimo de cada hora frente a la media de su día; el detalle está en la tarjeta de abajo.')}</p>
    </div>
  );
}
