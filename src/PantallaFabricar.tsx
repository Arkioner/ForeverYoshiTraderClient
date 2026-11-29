import { Fragment, useMemo, useState } from 'react';
import { useDatosCtx, useSesion } from './contexto';
import { supabase, type Datos } from './datos';
import {
  FACTOR_VENTA_MIN, INVERSION_AVISO, calcularRecetas, construirOrdenes, desgloseCompra, materialesNecesarios, mejorOpcion, planificar, seleccionarCandidatas, vendedorConfirmado,
  type FilaPlan, type OpcionVenta, type OrigenMat, type Receta,
} from './fabricar';
import { Fiabilidad, NombreObjeto, Precio, PrecioMin, nombreObjeto, num, pct, precioTexto } from './formato';
import { CASAS, CASA_IDS, type CasaId, type Objeto } from './tipos';
import { guardarLS, leerPrefsFabricar } from './almacen';
import Estrella from './Estrella';
import { DetalleMovil, TarjetaMovil, useEsMovil, useOrden } from './movil';
import { T, tr, trx } from './i18n';

const nombreOrigen = (o: OrigenMat) => (o === 'vendedor' ? tr('Vendedor') : CASAS[o].nombre);

const tip = {
  pocion: T('Lo que fabricas. "requiere receta" = hay que tener aprendida una receta que se compra aparte; entre paréntesis, lo que cuesta ahora en subasta.'),
  nivel: T('Nivel de alquimia que pide la receta.'),
  vender: T('Casa de subastas donde más oro al día sale. Pulsa la fila para ver la otra.'),
  coste: T('Lo que cuestan los materiales para fabricar una unidad, comprando lo más barato (vendedor o subasta, con correo si hay que moverlos).'),
  venta: T('Lo que te queda por unidad al vender: precio medio al que se ha vendido de verdad, menos la comisión de la casa.'),
  beneficio: T('Venta neta menos coste, por unidad.'),
  margen: T('Beneficio dividido entre el coste.'),
  ventas: T('Unidades que se venden de media cada día en la casa donde vendes.'),
  unidades: T('Cuántas unidades fabricar: lo menor entre el 25 % de las ventas diarias y lo que hay barato de materiales. Con presupuesto, lo que reparte el plan.'),
  inversion: T('Oro que gastas en materiales para esas unidades.'),
  orodia: T('Beneficio por unidad × unidades que fabricar.'),
  fiab: T('Fiabilidad de los datos de venta del producto en la casa donde vendes.'),
};

interface FilaTabla {
  receta: Receta;
  opcion: OpcionVenta;
  otra: OpcionVenta | undefined;
  unidades: number;
}

export default function Fabricar() {
  const { datos, ahora } = useDatosCtx();
  const { sesion, abrirOrden } = useSesion();
  const [prefs] = useState(leerPrefsFabricar);
  const [tengoOvr, setTengoOvr] = useState<Record<number, boolean>>(prefs.tengoOvr);
  const [nivel, setNivel] = useState(prefs.nivel);
  const [presupuesto, setPresupuesto] = useState(prefs.presupuesto);
  const [soloFiable, setSoloFiable] = useState(true);
  const [margenMin, setMargenMin] = useState(15);
  const [abiertas, setAbiertas] = useState<Set<number>>(new Set());
  const [confirmar, setConfirmar] = useState<FilaPlan[] | null>(null);

  const resultados = useMemo(() => {
    return calcularRecetas(datos, ahora, vendedorConfirmado(datos.vendedorItems.values()));
  }, [datos, ahora]);
  const presCobre = presupuesto.trim() !== '' && Number(presupuesto) > 0 ? Math.round(Number(presupuesto) * 10000) : null;

  const tengo = (r: Receta) => tengoOvr[r.hechizo] ?? r.objetoReceta === false;
  const marcarTengo = (r: Receta, v: boolean) => {
    guardarLS(`fyt.fab.tengo.${r.hechizo}`, v ? '1' : '0');
    setTengoOvr((o) => ({ ...o, [r.hechizo]: v }));
  };

  const candidatas = useMemo(() => {
    return seleccionarCandidatas(resultados, nivel, tengo, soloFiable, margenMin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultados, nivel, soloFiable, margenMin, tengoOvr]);

  /** Recetas que no tengo, con lo que ganaría si las tuviera y lo que cuesta aprenderlas. */
  const aprender = useMemo(() => {
    const out: FilaAprender[] = [];
    for (const r of resultados) {
      if (r.receta.skill > nivel + 25 || tengo(r.receta)) continue;
      const opcion = mejorOpcion(r.opciones, soloFiable);
      if (!opcion || opcion.beneficioUnidad <= 0 || opcion.margen * 100 < margenMin) continue;
      const coste = costeAprender(r.receta, datos);
      const oro = opcion.oroDia;
      out.push({ receta: r.receta, opcion, coste, dias: coste && oro > 0 ? coste.precio / oro : null });
    }
    return out.sort((a, b) => (a.dias ?? Infinity) - (b.dias ?? Infinity) || b.opcion.oroDia - a.opcion.oroDia);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultados, nivel, soloFiable, margenMin, tengoOvr, datos]);

  const plan = useMemo(() => planificar(candidatas, presCobre ?? Infinity), [candidatas, presCobre]);
  const desglose = useMemo(() => desgloseCompra(plan.filas), [plan]);

  const filasBase: FilaTabla[] = useMemo(() => candidatas.map((c) => ({
    ...c,
    unidades: presCobre ? (plan.filas.find((f) => f.receta.hechizo === c.receta.hechizo)?.unidades ?? 0) : c.opcion.unidades,
  })), [candidatas, presCobre, plan]);
  const movil = useEsMovil();
  const { ordenados: filas, selector } = useOrden(filasBase, [
    { k: 'oroDia', titulo: T('Oro/día'), valor: (f: FilaTabla) => f.opcion.oroDia },
    { k: 'beneficio', titulo: T('Beneficio por unidad'), valor: (f: FilaTabla) => f.opcion.beneficioUnidad },
    { k: 'margen', titulo: T('Margen'), valor: (f: FilaTabla) => f.opcion.margen },
    { k: 'unidades', titulo: T('Unidades a fabricar'), valor: (f: FilaTabla) => f.unidades },
  ], 'oroDia');

  const sinDatos = resultados.filter((r) => r.motivo !== null && r.receta.skill <= nivel);

  const precioReceta = (id: number | false): number | null => {
    if (id === false) return null;
    const ps = [113, 116].map((c) => datos.porCasa.get(c)?.get(id)?.precio_min).filter((p): p is number => typeof p === 'number' && p > 0);
    return ps.length ? Math.min(...ps) : null;
  };
  const nombre = (id: number) => nombreObjeto(id, datos.objetos.get(id));
  const alternar = (h: number) =>
    setAbiertas((s) => {
      const n = new Set(s);
      if (n.has(h)) n.delete(h);
      else n.add(h);
      return n;
    });

  const filaPlan = (f: FilaTabla): FilaPlan => ({ receta: f.receta, opcion: f.opcion, unidades: f.unidades });

  return (
    <section>
      <h2>{tr('Fabricar (alquimia)')}</h2>
      <div className="nota">
        <b>{tr('Compra solo hasta el precio máximo indicado y no fabriques más de lo sugerido:')}</b> {tr('solo contamos con llevarnos el 25 % de las ventas diarias de cada poción.')}
      </div>
      <div className="filtros">
        <label>{tr('Mi nivel de alquimia')}
          <input type="number" min={1} max={300} value={nivel}
            onChange={(e) => { const v = Math.min(300, Math.max(1, Math.floor(Number(e.target.value) || 1))); setNivel(v); guardarLS('fyt.fab.nivel', String(v)); }} />
        </label>
        <label>{tr('Presupuesto de oro (vacío = sin límite)')}
          <input type="number" min={0} step="any" value={presupuesto}
            onChange={(e) => { setPresupuesto(e.target.value); guardarLS('fyt.fab.presupuesto', e.target.value); }} />
        </label>
        <label>{tr('Margen mínimo (%)')}
          <input type="number" min={0} value={margenMin} onChange={(e) => setMargenMin(Number(e.target.value) || 0)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={soloFiable} onChange={(e) => setSoloFiable(e.target.checked)} />
          {tr('Solo fiabilidad media o alta')}
        </label>
      </div>

      <div className="tarjeta plan">
        <h3>{tr('Plan de hoy')}</h3>
        {plan.filas.length === 0 ? (
          <p className="muted">{tr('Con este presupuesto y estos filtros no sale ninguna fabricación.')}</p>
        ) : (
          <>
            <p className="plan-resumen">
              {trx(plan.filas.length === 1 ? 'Inviertes {inv}, fabricas {n} pociones de {tipos} tipo y esperas ganar {ben} (si se vende todo al precio medio).' : 'Inviertes {inv}, fabricas {n} pociones de {tipos} tipos y esperas ganar {ben} (si se vende todo al precio medio).', {
                inv: <b><Precio v={Math.round(plan.inversion)} /></b>, n: <b>{num(plan.filas.reduce((s, f) => s + f.unidades, 0))}</b>, tipos: <b>{num(plan.filas.length)}</b>, ben: <b><Precio v={Math.round(plan.beneficio)} /></b>,
              })}
            </p>

            <h4 className="paso"><span className="num-paso">1</span> {tr('Comprar')}</h4>
            <div className="tabla-caja">
              <table className="sinclic">
                <thead>
                  <tr>
                    <th className="izq">{tr('Material')}</th>
                    <th className="izq">{tr('Dónde')}</th>
                    <th>{tr('Cantidad')}</th>
                    <th title={tr('Precio máximo por unidad: el precio visto + 5 %. Si está más caro, no compres.')}>{tr('Precio máximo')}</th>
                    <th>{tr('Coste total')}</th>
                    <th className="izq">{tr('Para')}</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.compra.map((l) => (
                    <tr key={`${l.id}-${l.origen}`}>
                      <td className="izq"><EnlaceObjeto id={l.id} objeto={datos.objetos.get(l.id)} /></td>
                      <td className="izq">{nombreOrigen(l.origen)}</td>
                      <td>{num(l.cantidad)}</td>
                      <td><Precio v={l.precioMax} /></td>
                      <td><Precio v={l.precioMax * l.cantidad} /></td>
                      <td className="izq muted">
                        {(desglose.get(`${l.id}:${l.origen}`) ?? []).map((d, i) => (
                          <Fragment key={d.producto}>{i > 0 && ', '}{num(d.cantidad)} × {nombre(d.producto)}</Fragment>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h4 className="paso"><span className="num-paso">2</span> {tr('Fabricar')}</h4>
            <div className="recetas-plan">
              {plan.filas.map((f) => {
                const o = f.opcion;
                const crafts = Math.ceil(f.unidades / f.receta.cantidad);
                return (
                  <div className="receta-plan" key={f.receta.hechizo}>
                    <FormulaReceta receta={f.receta} opcion={o} objetos={datos.objetos} />
                    <p>
                      {trx(crafts === 1 ? 'Repite {n} vez → obtienes {u} pociones.' : 'Repite {n} veces → obtienes {u} pociones.', { n: <b>{num(crafts)}</b>, u: <b>{num(f.unidades)}</b> })}
                      <span className="muted"> {tr('Alquimia')} {f.receta.skill}{f.receta.transmutacion ? tr(' · Transmutación (1 al día)') : ''}.</span>
                    </p>
                    <p className="muted">
                      {trx('Coste {coste} → venta neta {neta} → beneficio {ben} por unidad.', { coste: <Precio v={Math.round(o.costeUnidad)} />, neta: <Precio v={Math.round(o.ventaNeta)} />, ben: <b><Precio v={Math.round(o.beneficioUnidad)} /></b> })}
                    </p>
                  </div>
                );
              })}
            </div>

            <h4 className="paso"><span className="num-paso">3</span> {tr('Vender')}</h4>
            <div className="recetas-plan">
              {plan.filas.map((f) => {
                const o = f.opcion;
                return (
                  <div className="receta-plan" key={f.receta.hechizo}>
                    <p>
                      {trx('{n} × {objeto} en {casa}.', { n: <b>{num(f.unidades)}</b>, objeto: <EnlaceObjeto id={f.receta.producto} objeto={datos.objetos.get(f.receta.producto)} />, casa: <b>{CASAS[o.casa].nombre}</b> })}
                      {' '}{trx('Ponlas a {precio} (precio medio de venta); no aceptes menos de {min}.', { precio: <Precio v={Math.round(o.precioVenta)} />, min: <Precio v={Math.max(1, Math.round(o.precioVenta * FACTOR_VENTA_MIN))} /> })}
                    </p>
                    <p className="muted">
                      {tr('Se venden {n} al día en {casa}: tus {u} son el {p} de las ventas diarias.', { n: num(o.ventasDia, 1), casa: CASAS[o.casa].nombre, u: num(f.unidades), p: pct(o.ventasDia > 0 ? f.unidades / o.ventasDia : 0) })}
                      {' '}{trx('Ingreso neto esperado: {precio}.', { precio: <Precio v={Math.round(o.ventaNeta * f.unidades)} /> })}
                      {o.casa === 116 && ' ' + tr('Se envía por correo al alt.')}
                    </p>
                  </div>
                );
              })}
            </div>
            <p><button className="primario" onClick={() => setConfirmar(plan.filas)}>{tr('Crear órdenes del plan')}</button></p>
          </>
        )}
      </div>

      <div className="pie-tabla"><span>{tr('{n} recetas rentables', { n: num(filas.length) })}</span></div>
      {movil && selector}
      {movil ? (
        <div>
          {filas.map((f) => {
            const o = f.opcion;
            return (
              <TarjetaMovil key={f.receta.hechizo}
                titulo={<>
                  <Estrella item={f.receta.producto} /><EnlaceObjeto id={f.receta.producto} objeto={datos.objetos.get(f.receta.producto)} />
                  {o.viejo && <span className="neg" title={tr('Algún dato tiene más de 3 horas.')}> {tr('· dato viejo')}</span>}
                </>}
                cifras={[
                  { etiqueta: tr('Beneficio/u'), valor: <Precio v={Math.round(o.beneficioUnidad)} /> },
                  { etiqueta: tr('Fabricar'), valor: num(f.unidades) },
                  { etiqueta: tr('Oro/día'), valor: <Precio v={Math.round(o.beneficioUnidad * f.unidades)} /> },
                ]}
                extra={<Fiabilidad r={o.producto} />}
                acciones={<>
                  <button disabled={f.unidades <= 0} onClick={() => setConfirmar([filaPlan(f)])}>{tr('Crear órdenes')}</button>
                  <label className="check-mini"><input type="checkbox" checked aria-label={tr('La tengo')} onChange={() => marcarTengo(f.receta, false)} /> {tr('la tengo')}</label>
                </>}
                detalle={<>
                  <DetalleMovil filas={[
                    { etiqueta: tr('Nivel'), valor: f.receta.skill },
                    { etiqueta: tr('Vender en'), valor: CASAS[o.casa].nombre },
                    { etiqueta: tr('Coste/u'), valor: <Precio v={Math.round(o.costeUnidad)} /> },
                    { etiqueta: tr('Venta neta/u'), valor: <Precio v={Math.round(o.ventaNeta)} /> },
                    { etiqueta: tr('Margen'), valor: pct(o.margen) },
                    { etiqueta: tr('Ventas/día'), valor: num(o.ventasDia, 1) },
                    { etiqueta: tr('Inversión'), valor: <Precio v={Math.round(o.costeUnidad * f.unidades)} /> },
                  ]} />
                  <Detalle f={f} nombre={nombre} datos={datos} />
                </>}
              />
            );
          })}
          {filas.length === 0 && <p className="muted">{tr('No hay recetas rentables con estos filtros.')}</p>}
        </div>
      ) : (
      <div className="tabla-caja">
        <table>
          <thead>
            <tr>
              <th className="izq" title={tr(tip.pocion)}>{tr('Poción')}</th>
              <th title={tr(tip.nivel)}>{tr('Nivel')}</th>
              <th className="izq" title={tr(tip.vender)}>{tr('Vender en')}</th>
              <th title={tr(tip.coste)}>{tr('Coste/u')}</th>
              <th title={tr(tip.venta)}>{tr('Venta neta/u')}</th>
              <th title={tr(tip.beneficio)}>{tr('Beneficio/u')}</th>
              <th title={tr(tip.margen)}>{tr('Margen')}</th>
              <th title={tr(tip.ventas)}>{tr('Ventas/día')}</th>
              <th title={tr(tip.unidades)}>{tr('Fabricar')}</th>
              <th title={tr(tip.inversion)}>{tr('Inversión')}</th>
              <th title={tr(tip.orodia)}>{tr('Oro/día')}</th>
              <th title={tr(tip.fiab)}>{tr('Fiabilidad')}</th>
              <th>{tr('Orden')}</th>
              <th title={tr('Desmarca si NO tienes aprendida esta receta: saldrá del plan y pasará a \'Qué receta aprender\'.')}>{tr('La tengo')}</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const o = f.opcion;
              const abierta = abiertas.has(f.receta.hechizo);
              const pr = precioReceta(f.receta.objetoReceta);
              return (
                <Fragment key={f.receta.hechizo}>
                  <tr onClick={() => alternar(f.receta.hechizo)} style={f.unidades === 0 ? { opacity: 0.6 } : undefined}>
                    <td className="izq">
                      {abierta ? '▾ ' : '▸ '}
                      <Estrella item={f.receta.producto} />
                      <NombreObjeto id={f.receta.producto} objeto={datos.objetos.get(f.receta.producto)} />
                      {f.receta.objetoReceta !== false && (
                        <span className="muted" title={tr(tip.pocion)}> · {tr('requiere receta')}{pr !== null ? ` (${precioTexto(pr)})` : ''}</span>
                      )}
                      {f.receta.transmutacion && (
                        <span className="muted" title={tr('Tiene tiempo de reutilización compartido: solo una transmutación cada cierto tiempo. Elige la de mayor beneficio por unidad.')}> {tr('· Transmutación (1 al día)')}</span>
                      )}
                      {o.viejo && <span className="neg" title={tr('Algún dato tiene más de 3 horas.')}> {tr('· dato viejo')}</span>}
                    </td>
                    <td>{f.receta.skill}</td>
                    <td className="izq">{CASAS[o.casa].nombre}</td>
                    <td><Precio v={Math.round(o.costeUnidad)} /></td>
                    <td><Precio v={Math.round(o.ventaNeta)} /></td>
                    <td><Precio v={Math.round(o.beneficioUnidad)} /></td>
                    <td>{pct(o.margen)}</td>
                    <td>{num(o.ventasDia, 1)}</td>
                    <td>{num(f.unidades)}</td>
                    <td><Precio v={Math.round(o.costeUnidad * f.unidades)} /></td>
                    <td><Precio v={Math.round(o.beneficioUnidad * f.unidades)} /></td>
                    <td><Fiabilidad r={o.producto} /></td>
                    <td>
                      <button disabled={f.unidades <= 0} onClick={(e) => { e.stopPropagation(); setConfirmar([filaPlan(f)]); }}>{tr('Crear órdenes')}</button>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked aria-label={tr('La tengo')} onChange={() => marcarTengo(f.receta, false)} />
                    </td>
                  </tr>
                  {abierta && (
                    <tr className="detalle">
                      <td colSpan={14} className="izq">
                        <Detalle f={f} nombre={nombre} datos={datos} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {filas.length === 0 && <tr><td colSpan={14} className="izq muted">{tr('No hay recetas rentables con estos filtros.')}</td></tr>}
          </tbody>
        </table>
      </div>
      )}

      <details className="tarjeta plegable">
        <summary>{tr('Qué receta aprender ({n})', { n: num(aprender.length) })}</summary>
        <p className="muted">
          {tr('Recetas que marcas como "no la tengo" (por defecto, las que se aprenden con un objeto). Se muestra lo que ganarías si las tuvieras, lo que cuesta aprenderlas y en cuántos días se pagan solas. Incluye recetas de hasta 25 niveles por encima del tuyo.')}
        </p>
        <div className="tabla-caja">
          <table className="sinclic">
            <thead>
              <tr>
                <th className="izq">{tr('Poción')}</th>
                <th title={tr('Nivel de alquimia que pide la receta.')}>{tr('Nivel')}</th>
                <th title={tr('Precio mínimo actual del objeto de receta en subasta (casa más barata), o el precio del vendedor o instructor.')}>{tr('Coste de aprenderla')}</th>
                <th title={tr('Beneficio por unidad × unidades que fabricarías al día.')}>{tr('Oro/día')}</th>
                <th title={tr('Coste de aprenderla dividido entre el oro/día estimado.')}>{tr('Se paga sola en')}</th>
                <th>{tr('Fiabilidad')}</th>
                <th className="izq">{tr('Avisos')}</th>
                <th>{tr('Orden')}</th>
                <th title={tr('Marca cuando la hayas aprendido.')}>{tr('La tengo')}</th>
              </tr>
            </thead>
            <tbody>
              {aprender.map((a) => (
                <tr key={a.receta.hechizo}>
                  <td className="izq"><EnlaceObjeto id={a.receta.producto} objeto={datos.objetos.get(a.receta.producto)} /></td>
                  <td>{a.receta.skill}{a.receta.skill > nivel && <span className="ambar" title={tr('Necesitas alquimia {n}', { n: a.receta.skill })}> · {tr('necesitas nivel {n}', { n: a.receta.skill })}</span>}</td>
                  <td>
                    {a.coste ? <><Precio v={a.coste.precio} /> <span className="muted">({a.coste.origen === 'subasta' && a.coste.casa ? tr('subasta {casa}', { casa: CASAS[a.coste.casa].nombre }) : tr(a.coste.origen)})</span></> : <span className="muted">{tr('sin precio')}</span>}
                  </td>
                  <td><Precio v={Math.round(a.opcion.oroDia)} /></td>
                  <td>{a.dias === null ? <span className="muted">-</span> : tr('{n} días', { n: num(a.dias, a.dias < 10 ? 1 : 0) })}</td>
                  <td><Fiabilidad r={a.opcion.producto} /></td>
                  <td className="izq">
                    {a.receta.seLiga && <span className="ambar" title={tr('Se liga al recogerla: si te equivocas, no la puedes revender.')}> {tr('se liga al recogerla (no se puede revender)')}</span>}
                  </td>
                  <td>
                    {a.coste?.casa && a.receta.objetoReceta !== false ? (
                      <button onClick={() => abrirOrden({ item: a.receta.objetoReceta as number, casa: a.coste!.casa!, lado: 'comprar', precio: a.coste!.precio, cantidad: 1 })}>{tr('Crear orden de compra de la receta')}</button>
                    ) : <span className="muted">-</span>}
                  </td>
                  <td><input type="checkbox" checked={false} aria-label={tr('La tengo')} onChange={() => marcarTengo(a.receta, true)} /></td>
                </tr>
              ))}
              {aprender.length === 0 && <tr><td colSpan={9} className="izq muted">{tr('Ninguna receta pendiente con estos filtros.')}</td></tr>}
            </tbody>
          </table>
        </div>
      </details>

      <details className="tarjeta" style={{ marginTop: 14 }}>
        <summary>{tr('{n} recetas no recomendadas (sin datos o sin ventas)', { n: num(sinDatos.length) })}</summary>
        <ul>
          {sinDatos.map((r) => (
            <li key={r.receta.hechizo}>
              <label title={tr('Desmarca si no tienes esta receta.')}>
                <input type="checkbox" checked={tengo(r.receta)} onChange={(e) => marcarTengo(r.receta, e.target.checked)} /> {tr('la tengo')}
              </label>{' '}
              {nombre(r.receta.producto)} ({tr('nivel {n}', { n: r.receta.skill })}):{' '}
              {r.motivo === 'sin-datos'
                ? tr('falta precio de {lista}', { lista: r.faltan.map(nombre).join(', ') })
                : tr('aún no hay ventas registradas, no se recomienda')}
            </li>
          ))}
        </ul>
      </details>

      {confirmar && (
        <Confirmar
          filas={confirmar}
          nombre={nombre}
                  haySesion={!!sesion}
          onCerrar={() => setConfirmar(null)}
        />
      )}
    </section>
  );
}

interface FilaAprender {
  receta: Receta;
  opcion: OpcionVenta;
  coste: { precio: number; origen: string; casa: CasaId | null } | null;
  dias: number | null;
}

/** Lo más barato entre subasta (objeto de receta), vendedor e instructor. */
function costeAprender(r: Receta, datos: Datos): FilaAprender['coste'] {
  const opciones: NonNullable<FilaAprender['coste']>[] = [];
  if (r.objetoReceta !== false) {
    let mejor: { precio: number; casa: CasaId } | null = null;
    for (const c of CASA_IDS) {
      const p = datos.porCasa.get(c)?.get(r.objetoReceta)?.precio_min;
      if (typeof p === 'number' && p > 0 && (!mejor || p < mejor.precio)) mejor = { precio: p, casa: c };
    }
    if (mejor) opciones.push({ precio: mejor.precio, origen: 'subasta', casa: mejor.casa });
  }
  if (typeof r.costeVendedor === 'number') opciones.push({ precio: r.costeVendedor, origen: 'vendedor', casa: null });
  if (typeof r.costeInstructor === 'number') opciones.push({ precio: r.costeInstructor, origen: 'instructor', casa: null });
  return opciones.sort((a, b) => a.precio - b.precio)[0] ?? null;
}

function EnlaceObjeto({ id, objeto }: { id: number; objeto?: Objeto }) {
  return <a href={`#objeto/${id}`} className="enlace-objeto"><NombreObjeto id={id} objeto={objeto} /></a>;
}

/** `2 × A + 1 × B → 1 × Poción`, con iconos; parte en líneas en pantallas estrechas. */
function FormulaReceta({ receta, opcion, objetos }: { receta: Receta; opcion: OpcionVenta; objetos: Map<number, Objeto> }) {
  return (
    <div className="formula">
      {opcion.mats.map((m, i) => (
        <Fragment key={m.id}>
          {i > 0 && <span className="op">+</span>}
          <span className="term">{m.n} × <EnlaceObjeto id={m.id} objeto={objetos.get(m.id)} /></span>
        </Fragment>
      ))}
      <span className="op">→</span>
      <span className="term">{receta.cantidad} × <EnlaceObjeto id={receta.producto} objeto={objetos.get(receta.producto)} /></span>
    </div>
  );
}

function Detalle({ f, nombre, datos }: { f: FilaTabla; nombre: (id: number) => string; datos: ReturnType<typeof useDatosCtx>['datos'] }) {
  const o = f.opcion;
  const u = f.unidades || o.unidades;
  const lista = materialesNecesarios(f.receta, o, u);
  return (
    <div>
      <FormulaReceta receta={f.receta} opcion={o} objetos={datos.objetos} />
      <p className="muted">
        {tr(f.receta.cantidad > 1 ? 'Para {u} unidades ({c} fabricaciones de {q} unidades).' : 'Para {u} unidades ({c} fabricaciones de {q} unidad).', { u: num(u), c: num(Math.ceil(u / f.receta.cantidad)), q: f.receta.cantidad })}
        {' '}{tr('Tope por mercado: {a}/día (25 % de las ventas). Tope por materiales: {b}.', { a: num(o.maxDia), b: Number.isFinite(o.topeMat) ? num(o.topeMat) : tr('sin límite') })}
      </p>
      <div className="tabla-caja">
      <table className="sinclic">
        <thead>
          <tr><th className="izq">{tr('Material')}</th><th>{tr('Por receta')}</th><th className="izq">{tr('Comprar en')}</th><th>{tr('Precio')}</th><th>{tr('Disponible')}</th><th>{tr('Total a comprar')}</th></tr>
        </thead>
        <tbody>
          {lista.map(({ mat, cantidad }) => (
            <tr key={mat.id}>
              <td className="izq"><NombreObjeto id={mat.id} objeto={datos.objetos.get(mat.id)} /></td>
              <td>{mat.n}</td>
              <td className="izq">{nombreOrigen(mat.origen)}{mat.origen !== 'vendedor' && mat.origen !== o.casa ? ' ' + tr('(por correo)') : ''}</td>
              <td>{mat.resumen ? <PrecioMin r={mat.resumen} /> : <Precio v={mat.precio} />}</td>
              <td>{Number.isFinite(mat.profundidad) ? num(mat.profundidad) : tr('ilimitado')}</td>
              <td>{num(cantidad)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <p>
        {trx('Vender en {casa}: venta neta {neta}, beneficio {ben} por unidad.', { casa: <b>{CASAS[o.casa].nombre}</b>, neta: <Precio v={Math.round(o.ventaNeta)} />, ben: <Precio v={Math.round(o.beneficioUnidad)} /> })}{' '}
        {f.otra ? (
          <>
            {trx('En {casa}: venta neta {neta}, coste {coste}, beneficio {ben}, margen {margen}, {u} unidades, oro/día {oro}.', {
              casa: <b>{CASAS[f.otra.casa].nombre}</b>, neta: <Precio v={Math.round(f.otra.ventaNeta)} />, coste: <Precio v={Math.round(f.otra.costeUnidad)} />,
              ben: <Precio v={Math.round(f.otra.beneficioUnidad)} />, margen: pct(f.otra.margen), u: num(f.otra.unidades), oro: <Precio v={Math.round(f.otra.oroDia)} />,
            })}
          </>
        ) : (
          <span className="muted">{tr('En la otra casa no hay ventas registradas de {nombre}.', { nombre: nombre(f.receta.producto) })}</span>
        )}
      </p>
    </div>
  );
}

function Confirmar({ filas, nombre, haySesion, onCerrar }: { filas: FilaPlan[]; nombre: (id: number) => string; haySesion: boolean; onCerrar: () => void }) {
  const { ordenes, alVendedor } = useMemo(() => construirOrdenes(filas, nombre, Date.now()), [filas, nombre]);
  const [riesgo, setRiesgo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const comprometido = ordenes.filter((o) => o.lado === 'comprar').reduce((s, o) => s + (o.oro_max ?? 0), 0);
  const inversion = filas.reduce((s, f) => s + f.opcion.costeUnidad * f.unidades, 0);
  const avisos: string[] = [];
  for (const f of filas) {
    const n = nombre(f.receta.producto);
    if (f.opcion.viejo) avisos.push(tr('{n}: algún dato (producto o materiales) tiene más de 3 horas.', { n }));
    if (f.opcion.fiab === 'baja') avisos.push(tr('{n}: la fiabilidad de los datos de venta en {casa} es baja.', { n, casa: CASAS[f.opcion.casa].nombre }));
  }
  if (inversion > INVERSION_AVISO) avisos.push(tr('La inversión ({precio}) supera los 1000 oro.', { precio: precioTexto(Math.round(inversion)) }));

  const crear = async () => {
    setError(null);
    setGuardando(true);
    const res = await supabase.from('orden').insert(ordenes);
    setGuardando(false);
    if (res.error) setError(res.error.message);
    else {
      onCerrar();
      window.location.hash = '#ordenes';
    }
  };

  return (
    <div className="fondo-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="modal" role="dialog" aria-label={tr('Crear órdenes de fabricación')}>
        <h2>{tr('Crear órdenes')}</h2>
        <p>
          {trx('Se crearán {n} órdenes ({c} de compra y {v} de venta), que caducan en 24 horas. Oro comprometido en compras (tope): {oro}.', {
            n: <b>{num(ordenes.length)}</b>, c: num(ordenes.filter((o) => o.lado === 'comprar').length), v: num(ordenes.filter((o) => o.lado === 'vender').length), oro: <b><Precio v={comprometido} /></b>,
          })}
        </p>
        {alVendedor.length > 0 && (
          <p>
            {tr('Comprar al vendedor (sin orden):')}{' '}
            {alVendedor.map((v) => tr('{n} × {nombre} ({precio} c/u)', { n: v.cantidad, nombre: nombre(v.id), precio: precioTexto(v.precio) })).join(', ')}.
          </p>
        )}
        {avisos.length > 0 && (
          <div className="avisos" role="alert">
            <b>{tr('Ojo, revisa esto antes de crear las órdenes:')}</b>
            <ul>{avisos.map((a) => <li key={a}>{a}</li>)}</ul>
            <label>
              <input type="checkbox" checked={riesgo} onChange={(e) => setRiesgo(e.target.checked)} />
              {tr('Entiendo el riesgo')}
            </label>
          </div>
        )}
        {error && <div className="error">{tr('No se pudieron crear: {error}', { error })}</div>}
        {!haySesion && <p className="muted">{tr('Tienes que entrar con tu email para crear órdenes.')}</p>}
        <div className="modal-pie">
          <button onClick={onCerrar}>{tr('Cancelar')}</button>
          <button className="primario" onClick={crear} disabled={guardando || !haySesion || ordenes.length === 0 || (avisos.length > 0 && !riesgo)}>
            {guardando ? tr('Creando...') : tr('Crear órdenes')}
          </button>
        </div>
      </div>
    </div>
  );
}
