import type { ReactNode } from 'react';
import { Precio, pct, precioTexto } from './formato';
import { tr } from './i18n';

export interface Porcion {
  clave: string;
  etiqueta: string;
  /** cobre (> 0; las de 0 se omiten) */
  valor: number;
  color: string;
}

const MAX_PORCIONES = 6;
const MIN_VISIBLE = 0.02;
export const COLOR_OTROS = '#6b7280';

/** Quita las de 0, ordena de mayor a menor y, si hay más de 6, agrupa las pequeñas en "Otros". */
function preparar(porciones: Porcion[]): Porcion[] {
  const v = porciones.filter((p) => p.valor > 0).sort((a, b) => b.valor - a.valor);
  if (v.length <= MAX_PORCIONES) return v;
  const cola = v.slice(MAX_PORCIONES - 1);
  return [...v.slice(0, MAX_PORCIONES - 1), { clave: 'otros', etiqueta: tr('Otros'), valor: cola.reduce((s, p) => s + p.valor, 0), color: COLOR_OTROS }];
}

/** Gráfico de quesito (anillo) con leyenda: categoría, importe y %. SVG propio, sin dependencias. */
export default function Quesito({ titulo, total, porciones, vacio, etiquetaAria, pie }: {
  titulo: string;
  /** total en cobre; se muestra encima del anillo */
  total: number;
  porciones: Porcion[];
  vacio: string;
  etiquetaAria: string;
  pie?: ReactNode;
}) {
  const ps = preparar(porciones);
  const suma = ps.reduce((s, p) => s + p.valor, 0);
  const R = 40, C = 50;
  // ancho mínimo de 2 % para que se vea; se renormaliza para que sumen 100
  const frac = ps.map((p) => Math.max(p.valor / suma, MIN_VISIBLE));
  const norma = frac.reduce((s, f) => s + f, 0);
  let acum = 0;
  return (
    <div className="quesito">
      <h4>{titulo}</h4>
      {ps.length === 0 ? <p className="muted quesito-vacio">{vacio}</p> : (
        <>
          <div className="quesito-total"><Precio v={total} /></div>
          <svg viewBox="0 0 100 100" role="img" aria-label={etiquetaAria} className="quesito-svg">
            <g transform={`rotate(-90 ${C} ${C})`}>
              {ps.length === 1 ? (
                <circle cx={C} cy={C} r={R} fill="none" stroke={ps[0].color} strokeWidth={16}>
                  <title>{`${ps[0].etiqueta}: ${precioTexto(ps[0].valor)} (${pct(1)})`}</title>
                </circle>
              ) : ps.map((p, i) => {
                const largo = (frac[i] / norma) * 100;
                const off = -acum;
                acum += largo;
                return (
                  <circle key={p.clave} cx={C} cy={C} r={R} fill="none" stroke={p.color} strokeWidth={16} pathLength={100}
                    strokeDasharray={`${Math.max(largo - 0.4, 0.1)} ${100 - Math.max(largo - 0.4, 0.1)}`} strokeDashoffset={off}>
                    <title>{`${p.etiqueta}: ${precioTexto(p.valor)} (${pct(p.valor / suma, 1)})`}</title>
                  </circle>
                );
              })}
            </g>
          </svg>
          <ul className="quesito-leyenda">
            {ps.map((p) => (
              <li key={p.clave} title={`${p.etiqueta}: ${precioTexto(p.valor)} (${pct(p.valor / suma, 1)})`}>
                <span className="quesito-color" style={{ background: p.color }} />
                <span className="quesito-nombre">{p.etiqueta}</span>
                <span className="quesito-valor"><Precio v={p.valor} /></span>
                <span className="quesito-pct muted">{pct(p.valor / suma)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {pie}
    </div>
  );
}
