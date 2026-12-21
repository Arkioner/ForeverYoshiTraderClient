import { useEffect, useMemo, useState } from 'react';
import { useDatosCtx, useSesion } from './contexto';
import { normalizar } from './calculos';
import { cargarRebotes } from './datos';
import { NombreObjeto, Precio, nombreObjeto, num, pct, precioTexto } from './formato';
import { CASAS, CASA_IDS, type CasaId, type ParamsOrden, type ReboteFila } from './tipos';
import Estrella from './Estrella';
import { DetalleMovil, TarjetaMovil, ThOrden, useEsMovil, useOrden } from './movil';
import { T, tr } from './i18n';
import { calcularVaiven, type MomentoVaiven, type Vaiven } from './vaiven';

const POR_PAGINA = 100;

const ETIQUETA: Record<MomentoVaiven, { texto: () => string; clase: string }> = {
  comprar: { texto: () => tr('Comprar ahora'), clase: 'verde' },
  esperar: { texto: () => tr('Esperar'), clase: 'muted' },
  vender: { texto: () => tr('Vender ahora'), clase: 'ambar' },
};
const RANGO_MOMENTO: Record<MomentoVaiven, number> = { comprar: 0, esperar: 1, vender: 2 };

/** Minigráfico del precio mínimo diario, con dos líneas finas en el precio bajo y el alto. */
function ChispaSerie({ serie, bajo, alto }: { serie: number[]; bajo: number; alto: number }) {
  const W = 90;
  const H = 24;
  const PAD = 3;
  // un pico suelto muy por encima del precio alto aplastaría el dibujo: se recorta
  const tope = alto * 1.6;
  const vals = serie.filter((v) => v > 0).map((v) => Math.min(v, tope));
  if (vals.length < 2) return <span className="chispa" aria-hidden="true" />;
  const min = Math.min(...vals, bajo);
  const max = Math.max(...vals, alto);
  const py = (y: number) => (max > min ? PAD + (1 - (y - min) / (max - min)) * (H - 2 * PAD) : H / 2);
  const px = (i: number) => PAD + (i / (serie.length - 1)) * (W - 2 * PAD);
  const puntos = serie.map((v, i) => (v > 0 ? `${px(i).toFixed(1)},${py(Math.min(v, tope)).toFixed(1)}` : null)).filter(Boolean).join(' ');
  const titulo = tr('Precio barato diario: bajo {bajo}, alto {alto}', { bajo: precioTexto(bajo), alto: precioTexto(alto) });
  return (
    <span className="chispa" title={titulo} style={{ width: W, height: H }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titulo}>
        <line x1={PAD} x2={W - PAD} y1={py(bajo)} y2={py(bajo)} stroke="var(--ok)" strokeWidth={0.7} strokeDasharray="2 2" />
        <line x1={PAD} x2={W - PAD} y1={py(alto)} y2={py(alto)} stroke="var(--aviso)" strokeWidth={0.7} strokeDasharray="2 2" />
        <polyline points={puntos} fill="none" stroke="var(--suave)" strokeWidth={1.3} strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export default function VaivenTab() {
  const { datos } = useDatosCtx();
  const { abrirOrden } = useSesion();
  const movil = useEsMovil();
  const [filas, setFilas] = useState<ReboteFila[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [casa, setCasa] = useState<'todas' | CasaId>('todas');
  const [ventasMin, setVentasMin] = useState(1);
  const [margenMin, setMargenMin] = useState(20);
  const [soloComprar, setSoloComprar] = useState(false);
  const [pagina, setPagina] = useState(0);

  useEffect(() => {
    let vivo = true;
    cargarRebotes().then((r) => { if (vivo) setFilas(r); }).catch((e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, []);

  const todas = useMemo(
    () => (filas ? calcularVaiven(filas, (c, i) => datos.porCasa.get(c)?.get(i)?.precio_min ?? undefined) : []),
    [filas, datos],
  );
  const filtradas = useMemo(
    () => todas.filter((x) => (casa === 'todas' || x.casa === casa) && x.vend_dia >= ventasMin && x.margen * 100 >= margenMin && (!soloComprar || x.momento === 'comprar')),
    [todas, casa, ventasMin, margenMin, soloComprar],
  );

  const ordenOrden = (x: Vaiven): ParamsOrden => ({ item: x.item, casa: x.casa, lado: 'comprar', precio: Math.round(x.bajo), cantidad: x.unidades });

  const { ordenados, selector, orden } = useOrden(filtradas, [
    { k: 'beneficio', titulo: T('Beneficio estimado'), valor: (x: Vaiven) => x.beneficio },
    { k: 'margen', titulo: T('Margen'), valor: (x: Vaiven) => x.margen },
    { k: 'neto', titulo: T('Neto/u'), valor: (x: Vaiven) => x.neto },
    { k: 'objeto', titulo: T('Objeto'), valor: (x: Vaiven) => normalizar(nombreObjeto(x.item, datos.objetos.get(x.item))), desc: false },
    { k: 'casa', titulo: T('Casa'), valor: (x: Vaiven) => CASAS[x.casa].nombre, desc: false },
    { k: 'evol', titulo: T('Evolución'), valor: (x: Vaiven) => x.alto / Math.max(1, x.bajo) },
    { k: 'ahora', titulo: T('Ahora'), valor: (x: Vaiven) => x.precioAhora, desc: false },
    { k: 'momento', titulo: T('Momento'), valor: (x: Vaiven) => RANGO_MOMENTO[x.momento] * 1000 + x.posicion, desc: false },
    { k: 'bajo', titulo: T('Precio bajo'), valor: (x: Vaiven) => x.bajo, desc: false },
    { k: 'alto', titulo: T('Venta en días altos'), valor: (x: Vaiven) => x.venta_alta },
    { k: 'ciclos', titulo: T('Ciclos'), valor: (x: Vaiven) => x.ciclos },
    { k: 'ventas', titulo: T('Ventas/día'), valor: (x: Vaiven) => x.vend_dia },
  ], 'beneficio');

  const paginas = Math.max(1, Math.ceil(ordenados.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const visibles = ordenados.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);
  const tip = {
    objeto: tr('Objeto que baja y vuelve a subir de precio dentro de la misma casa.'),
    casa: tr('Casa de subastas donde se repite el vaivén.'),
    evol: tr('Precio barato de cada día (cuartil barato de las ofertas). Línea verde discontinua: precio bajo; ámbar: precio alto.'),
    ahora: tr('Precio mínimo en venta ahora o, si no hay dato reciente, el último precio barato diario.'),
    momento: tr('Dónde está el precio de ahora entre el bajo y el alto: en el cuarto inferior toca comprar, en el superior vender.'),
    bajo: tr('Precio bajo habitual: percentil 20 del precio barato diario.'),
    alto: tr('Precio medio real al que se vendió en los días en que el precio estaba arriba.'),
    ciclos: tr('Veces que el precio ha pasado del cuarto inferior al superior del recorrido.'),
    ventas: tr('Unidades vendidas por día de media.'),
    neto: tr('Lo que te queda por unidad comprando al precio bajo y vendiendo al precio al que se vendió de verdad en los días altos, tras la comisión de la casa.'),
    margen: tr('Neto dividido entre el precio bajo.'),
    benef: tr('Neto por unidad × unidades sugeridas (el 25 % de lo que se vende en un día alto).'),
  };
  const cambia = <A,>(f: (v: A) => void) => (v: A) => { f(v); setPagina(0); };

  const momento = (x: Vaiven) => <span className={ETIQUETA[x.momento].clase}>{ETIQUETA[x.momento].texto()}</span>;

  return (
    <div>
      <div className="nota">
        {tr('Objetos cuyo precio ha bajado y vuelto a subir varias veces en las últimas 3 semanas. Compra cuando esté cerca del precio bajo y vende cerca del alto.')}{' '}
        <b>{tr('Es histórico, no una garantía: el precio puede no volver a subir.')}</b>
      </div>
      <div className="filtros">
        <label>{tr('Casa')}
          <select value={String(casa)} onChange={(e) => cambia(setCasa)(e.target.value === 'todas' ? 'todas' : (Number(e.target.value) as CasaId))}>
            <option value="todas">{tr('Todas')}</option>
            {CASA_IDS.map((c) => <option key={c} value={c}>{CASAS[c].nombre}</option>)}
          </select>
        </label>
        <label>{tr('Ventas/día mínimas')}
          <input type="number" min={0} step={0.5} value={ventasMin} onChange={(e) => cambia(setVentasMin)(Number(e.target.value) || 0)} />
        </label>
        <label>{tr('Margen mínimo (%)')}
          <input type="number" min={0} value={margenMin} onChange={(e) => cambia(setMargenMin)(Number(e.target.value) || 0)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={soloComprar} onChange={(e) => cambia(setSoloComprar)(e.target.checked)} />
          {tr('Solo los que ahora están para comprar')}
        </label>
      </div>
      {!filas && !error && <p className="muted">{tr('Cargando...')}</p>}
      {error && <p className="error">{tr('No se pudo cargar: {e}', { e: error })}</p>}
      {filas && (
        <>
          <div className="pie-tabla"><span>{tr('{n} oportunidades', { n: num(ordenados.length) })}</span></div>
          {movil && selector}
          {movil ? (
            <div>
              {visibles.map((x) => (
                <TarjetaMovil key={`${x.item}-${x.casa}`}
                  titulo={<><Estrella item={x.item} /><a href={`#objeto/${x.item}`} className="enlace-objeto"><NombreObjeto id={x.item} objeto={datos.objetos.get(x.item)} /></a></>}
                  cifras={[
                    { etiqueta: tr('Momento'), valor: momento(x) },
                    { etiqueta: tr('Margen'), valor: pct(x.margen) },
                    { etiqueta: tr('Beneficio'), valor: <Precio v={Math.round(x.beneficio)} /> },
                  ]}
                  extra={<ChispaSerie serie={x.serie} bajo={x.bajo} alto={x.alto} />}
                  acciones={<button onClick={() => abrirOrden(ordenOrden(x))}>{tr('Crear orden')}</button>}
                  detalle={<DetalleMovil filas={[
                    { etiqueta: tr('Casa'), valor: CASAS[x.casa].nombre },
                    { etiqueta: tr('Ahora'), valor: <Precio v={x.precioAhora} /> },
                    { etiqueta: tr('Precio bajo'), valor: <Precio v={Math.round(x.bajo)} /> },
                    { etiqueta: tr('Venta en días altos'), valor: <Precio v={Math.round(x.venta_alta)} /> },
                    { etiqueta: tr('Ciclos'), valor: num(x.ciclos) },
                    { etiqueta: tr('Ventas/día'), valor: num(x.vend_dia, 1) },
                    { etiqueta: tr('Neto/u'), valor: <Precio v={Math.round(x.neto)} /> },
                    { etiqueta: tr('Unidades sugeridas'), valor: num(x.unidades) },
                  ]} />}
                />
              ))}
              {visibles.length === 0 && <p className="muted">{tr('No hay oportunidades con estos filtros.')}</p>}
            </div>
          ) : (
            <div className="tabla-caja">
              <table>
                <thead>
                  <tr>
                    <ThOrden o={orden} k="objeto" className="izq" title={tip.objeto}>{tr('Objeto')}</ThOrden>
                    <ThOrden o={orden} k="casa" className="izq" title={tip.casa}>{tr('Casa')}</ThOrden>
                    <ThOrden o={orden} k="evol" title={tip.evol}>{tr('Evolución')}</ThOrden>
                    <ThOrden o={orden} k="ahora" title={tip.ahora}>{tr('Ahora')}</ThOrden>
                    <ThOrden o={orden} k="momento" className="izq" title={tip.momento}>{tr('Momento')}</ThOrden>
                    <ThOrden o={orden} k="bajo" title={tip.bajo}>{tr('Precio bajo')}</ThOrden>
                    <ThOrden o={orden} k="alto" title={tip.alto}>{tr('Venta en días altos')}</ThOrden>
                    <ThOrden o={orden} k="ciclos" title={tip.ciclos}>{tr('Ciclos')}</ThOrden>
                    <ThOrden o={orden} k="ventas" title={tip.ventas}>{tr('Ventas/día')}</ThOrden>
                    <ThOrden o={orden} k="neto" title={tip.neto}>{tr('Neto/u')}</ThOrden>
                    <ThOrden o={orden} k="margen" title={tip.margen}>{tr('Margen')}</ThOrden>
                    <ThOrden o={orden} k="beneficio" title={tip.benef}>{tr('Beneficio estimado')}</ThOrden>
                    <th title={tr('Deja una orden de compra en esta casa al precio bajo.')}>{tr('Orden')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((x) => (
                    <tr key={`${x.item}-${x.casa}`} onClick={() => { window.location.hash = `#objeto/${x.item}`; }}>
                      <td className="izq"><Estrella item={x.item} /><NombreObjeto id={x.item} objeto={datos.objetos.get(x.item)} /></td>
                      <td className="izq">{CASAS[x.casa].nombre}</td>
                      <td><ChispaSerie serie={x.serie} bajo={x.bajo} alto={x.alto} /></td>
                      <td><Precio v={x.precioAhora} /></td>
                      <td className="izq">{momento(x)}</td>
                      <td><Precio v={Math.round(x.bajo)} /></td>
                      <td><Precio v={Math.round(x.venta_alta)} /></td>
                      <td>{num(x.ciclos)}</td>
                      <td>{num(x.vend_dia, 1)}</td>
                      <td><Precio v={Math.round(x.neto)} /></td>
                      <td>{pct(x.margen)}</td>
                      <td><Precio v={Math.round(x.beneficio)} /></td>
                      <td><button onClick={(e) => { e.stopPropagation(); abrirOrden(ordenOrden(x)); }}>{tr('Crear orden')}</button></td>
                    </tr>
                  ))}
                  {visibles.length === 0 && (
                    <tr><td colSpan={13} className="izq muted">{tr('No hay oportunidades con estos filtros.')}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          <div className="pie-tabla">
            <span>{tr('Página {a} de {b}', { a: pag + 1, b: paginas })}</span>
            <span>
              <button disabled={pag === 0} onClick={() => setPagina(pag - 1)}>{tr('Anterior')}</button>{' '}
              <button disabled={pag >= paginas - 1} onClick={() => setPagina(pag + 1)}>{tr('Siguiente')}</button>
            </span>
          </div>
        </>
      )}
    </div>
  );
}
