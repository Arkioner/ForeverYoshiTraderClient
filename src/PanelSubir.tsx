import { useMemo, useState, type ReactNode } from 'react';
import type { Mercado, Receta } from './fabricar';
import { costeMaterial } from './fabricar';
import { Precio, ventasTxt, num } from './formato';
import { guardarLS, leerLS } from './almacen';
import { tr, trx } from './i18n';
import { EnlaceObjeto } from './PantallaFabricar';
import { planSubida } from './subir';
import { candidatasSubida } from './subirDatos';
import type { Objeto } from './tipos';

export interface PropsSubir {
  recetas: Receta[];
  nivel: number;
  /** tope actual de habilidad del personaje; null = desconocido */
  maximo: number | null;
  /** nombre de la profesión para los textos */
  profesion: string;
  mercado: Mercado;
  vendedor: Record<string, number>;
  objetos: Map<number, Objeto>;
  tengo: (r: Receta) => boolean;
  costeAprender: (r: Receta) => number | null;
  /** unidades que tienes de cada objeto (null = no contar) */
  existencias: Map<number, number> | null;
  /** botón "Actualizar precios ahora" */
  actualizar: ReactNode;
}

const TOPE = 300;

/** Modo "Subir": el camino más barato nivel a nivel hasta el nivel objetivo. */
export default function PanelSubir(p: PropsSubir) {
  const porDefecto = p.maximo && p.maximo > p.nivel ? p.maximo : Math.min(TOPE, p.nivel + 25);
  const [txt, setTxt] = useState('');
  const [contarNo, setContarNo] = useState(true);
  const [diasTxt, setDiasTxt] = useState(() => leerLS('fyt.fab.diasVenta', '7'));
  const dias = Math.max(1, Math.min(60, Math.floor(Number(diasTxt) || 7)));
  const cambiarDias = (v: string) => { setDiasTxt(v); guardarLS('fyt.fab.diasVenta', v); };
  const objetivo = Math.min(TOPE, Math.max(p.nivel + 1, txt.trim() === '' ? porDefecto : Math.floor(Number(txt) || porDefecto)));

  const cands = useMemo(
    () => candidatasSubida(p.recetas, p.mercado, p.vendedor, p.tengo, p.costeAprender, contarNo, dias),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.recetas, p.mercado, p.vendedor, p.tengo, p.costeAprender, contarNo, dias],
  );
  const plan = useMemo(() => planSubida(cands, p.nivel, objetivo), [cands, p.nivel, objetivo]);

  const compra = plan.mats.map((m) => {
    const tienes = Math.min(m.n, p.existencias?.get(m.id) ?? 0);
    const c = costeMaterial(m.id, m.n, null, p.mercado, p.vendedor);
    const comprar = m.n - tienes;
    return { ...m, tienes, comprar, coste: c ? c.coste : null, origen: c?.origen ?? null, profundidad: c?.profundidad ?? 0 };
  }).sort((a, b) => (b.coste ?? 0) * b.comprar - (a.coste ?? 0) * a.comprar);
  const aComprar = compra.reduce((s, x) => s + (x.coste ?? 0) * x.comprar, 0);
  const yaTienes = compra.reduce((s, x) => s + (x.coste ?? 0) * x.tienes, 0);
  const llegas = plan.atasco ?? plan.objetivo;

  return (
    <div className="tarjeta plan">
      <h3>{tr('Subir {prof}', { prof: p.profesion })}</h3>
      <p className="muted">
        {tr('El camino más barato nivel a nivel: en cada nivel se elige la receta que menos cuesta por punto de habilidad ganado, contando la probabilidad de subir (naranja 100 %, amarillo menos, gris nada) y lo que recuperas vendiendo lo fabricado (en subasta si se vende, y si no al vendedor). Son valores esperados.')}
      </p>
      <div className="filtros">
        <label>{tr('Nivel objetivo')}
          <input type="number" min={p.nivel + 1} max={TOPE} placeholder={String(porDefecto)} value={txt} onChange={(e) => setTxt(e.target.value)} />
        </label>
        <label title={tr('El mercado solo absorbe cada día el 25 % de lo que se vende. Las unidades que pasen de ahí (en este plazo) solo recuperan el precio del vendedor.')}>{tr('Días para vender lo fabricado')}
          <input type="number" min={1} max={60} value={diasTxt} onChange={(e) => cambiarDias(e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={contarNo} onChange={(e) => setContarNo(e.target.checked)} />
          {tr('Contar recetas que aún no tengo (sumando lo que cuesta aprenderlas)')}
        </label>
        <span>{p.actualizar}</span>
      </div>
      {p.maximo !== null && objetivo > p.maximo && (
        <p className="ambar">{tr('Tu tope actual es {n}: para pasar de ahí tendrás que aprender el siguiente rango de la profesión.', { n: p.maximo })}</p>
      )}
      {plan.atasco !== null && (
        <p className="neg">{tr('Atascado en el nivel {n}: ninguna receta {sabida} da puntos a ese nivel (con los precios actuales). El plan llega hasta ahí.', { n: plan.atasco, sabida: contarNo ? tr('conocida ni aprendible') : tr('que conozcas') })}</p>
      )}
      {plan.tramos.length === 0 ? (
        <p className="muted">{tr('No hay ninguna receta que dé puntos desde el nivel {n}.', { n: p.nivel })}</p>
      ) : (
        <>
          <p className="plan-resumen">
            {trx('Del nivel {de} al {a}: unas {veces} fabricaciones. Materiales {mats}, recuperas {rec}: {neto}{apr}.', {
              de: <b>{p.nivel}</b>, a: <b>{llegas}</b>, veces: <b>{num(plan.veces)}</b>,
              mats: <b><Precio v={Math.round(plan.coste)} /></b>, rec: <b><Precio v={Math.round(plan.recupera)} /></b>,
              neto: plan.neto + plan.aprender >= 0 ? trx('te cuesta {v} en total', { v: <b><Precio v={Math.round(plan.neto + plan.aprender)} /></b> }) : trx('ganas {v} en total', { v: <b className="pos"><Precio v={Math.round(-(plan.neto + plan.aprender))} /></b> }),
              apr: plan.aprender > 0 ? trx(' (incluye {n} para aprender recetas)', { n: <Precio v={Math.round(plan.aprender)} /> }) : '',
            })}
          </p>
          <div className="tabla-caja">
            <table className="sinclic">
              <thead>
                <tr>
                  <th>{tr('Niveles')}</th>
                  <th className="izq">{tr('Receta')}</th>
                  <th title={tr('Fabricaciones esperadas (redondeadas hacia arriba) para cubrir todos los niveles del tramo.')}>{tr('Fabricar')}</th>
                  <th>{tr('Materiales')}</th>
                  <th title={tr('Lo que sacas vendiendo lo fabricado: venta neta en subasta (si se vende) o precio de vendedor, lo mayor.')}>{tr('Recuperas')}</th>
                  <th>{tr('Neto')}</th>
                  <th title={tr('Coste neto por nivel subido en el tramo.')}>{tr('Coste/punto')}</th>
                </tr>
              </thead>
              <tbody>
                {plan.tramos.map((t) => {
                  const r = t.cand.receta;
                  return (
                    <tr key={`${r.hechizo}-${t.desde}`}>
                      <td>{t.desde}–{t.hasta + 1}{t.prob < 1 && <span className="muted" title={tr('Probabilidad de subir un punto al empezar el tramo.')}> · {tr('prob. de punto {n} %', { n: num(t.prob * 100) })}</span>}</td>
                      <td className="izq">
                        <EnlaceObjeto id={r.producto} objeto={p.objetos.get(r.producto)} />
                        {r.cantidad > 1 && <span className="muted"> ×{r.cantidad}</span>}
                        {t.aprender > 0 && <span className="ambar"> · {tr('aprender')} <Precio v={Math.round(t.aprender)} /></span>}
                        {t.cand.aprender !== null && t.aprender === 0 && <span className="muted"> · {tr('ya aprendida arriba')}</span>}

                      </td>
                      <td>{num(t.nveces)}</td>
                      <td><Precio v={Math.round(t.coste)} /></td>
                      <td title={tr('Subasta {a} / vendedor {v} unidades', { a: num(t.unidadesSubasta), v: num(t.unidadesVendedor) })}>
                        <Precio v={Math.round(t.recupera)} />
                        <span className="muted"> ({tr('subasta {a} / vendedor {v}', { a: num(t.unidadesSubasta), v: num(t.unidadesVendedor) })})</span>
                      </td>
                      <td><Neto v={t.neto} /></td>
                      <td><Neto v={t.netoPunto} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <h4>{tr('Lista de la compra')}</h4>
          <p className="muted">
            {trx('Por comprar: {n}{ya}. Precios mínimos actuales; al comprar mucho el precio sube.', {
              n: <b><Precio v={Math.round(aComprar)} /></b>,
              ya: p.existencias && yaTienes > 0 ? trx(' (ya tienes {v} en existencias)', { v: <Precio v={Math.round(yaTienes)} /> }) : '',
            })}
          </p>
          <div className="tabla-caja">
            <table className="sinclic">
              <thead>
                <tr>
                  <th className="izq">{tr('Material')}</th>
                  <th>{tr('Necesito')}</th>
                  {p.existencias && <th>{tr('Tengo')}</th>}
                  <th>{tr('Comprar')}</th>
                  <th>{tr('Precio/u')}</th>
                  <th>{tr('Coste')}</th>
                </tr>
              </thead>
              <tbody>
                {compra.map((m) => (
                  <tr key={m.id}>
                    <td className="izq"><EnlaceObjeto id={m.id} objeto={p.objetos.get(m.id)} /></td>
                    <td>{num(m.n)}</td>
                    {p.existencias && <td>{num(m.tienes)}</td>}
                    <td>
                      {num(m.comprar)}
                      {m.comprar > m.profundidad && m.origen !== 'vendedor' && m.origen !== null && (
                        <span className="ambar" title={tr('Hay a la venta barato {n} unidades; el resto saldrá más caro.', { n: ventasTxt(m.profundidad) })}> ⚠</span>
                      )}
                    </td>
                    <td>{m.coste === null ? <span className="muted">{tr('sin precio')}</span> : <Precio v={Math.round(m.coste)} />}</td>
                    <td>{m.coste === null ? '-' : <Precio v={Math.round(m.coste * m.comprar)} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">{tr('No se cuentan los puntos que dan los pasos intermedios de una cadena (p. ej. fabricar el material antes de usarlo): es un cálculo prudente.')}</p>
        </>
      )}
    </div>
  );
}

/** Coste neto: positivo = cuesta (normal); negativo = ganas, en verde con "+". */
function Neto({ v }: { v: number }) {
  const r = Math.round(v);
  return r < 0 ? <span className="pos">+<Precio v={-r} /></span> : <Precio v={r} />;
}
