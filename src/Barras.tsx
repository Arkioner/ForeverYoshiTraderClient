import { tr } from './i18n';

/** Gráfico de barras por día; positivas y negativas. Con muchos días solo se rotulan unos 10. */
export default function Barras({ dias, valores, etiqueta }: { dias: string[]; valores: number[]; etiqueta: string }) {
  const W = 700, H = 200, ml = 8, mb = 26, mt = 14;
  const max = Math.max(1, ...valores.map(Math.abs));
  const hay = valores.some((v) => v < 0);
  const base = hay ? mt + (H - mt - mb) / 2 : H - mb;
  const escala = (hay ? (H - mt - mb) / 2 : H - mb - mt) / max;
  const ancho = (W - ml * 2) / dias.length;
  const paso = Math.max(1, Math.ceil(dias.length / 10));
  return (
    <div className="barras-caja">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={etiqueta}>
        <line x1={ml} x2={W - ml} y1={base} y2={base} stroke="var(--borde)" />
        {valores.map((v, i) => {
          const h = Math.abs(v) * escala;
          const x = ml + i * ancho + ancho * 0.15;
          const y = v >= 0 ? base - h : base;
          return (
            <g key={dias[i]}>
              <rect x={x} y={y} width={ancho * 0.7} height={Math.max(v !== 0 ? 1 : 0, h)} className={v >= 0 ? 'pos-b' : 'neg-b'}>
                <title>{tr('{dia}: {n} oro', { dia: dias[i], n: `${v >= 0 ? '' : '-'}${Math.abs(Math.round(v / 100)) / 100}` })}</title>
              </rect>
              {(dias.length - 1 - i) % paso === 0 && <text x={x + ancho * 0.35} y={H - 8} textAnchor="middle">{dias[i].slice(8)}/{dias[i].slice(5, 7)}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
