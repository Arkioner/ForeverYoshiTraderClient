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

const nombreOrigen = (o: OrigenMat) => (o === 'vendedor' ? 'Vendedor' : CASAS[o].nombre);

const tip = {
  pocion: 'Lo que fabricas. "requiere receta" = hay que tener aprendida una receta que se compra aparte; entre paréntesis, lo que cuesta ahora en subasta.',
  nivel: 'Nivel de alquimia que pide la receta.',
  vender: 'Casa de subastas donde más oro al día sale. Pulsa la fila para ver la otra.',
  coste: 'Lo que cuestan los materiales para fabricar una unidad, comprando lo más barato (vendedor o subasta, con correo si hay que moverlos).',
  venta: 'Lo que te queda por unidad al vender: precio medio al que se ha vendido de verdad, menos la comisión de la casa.',
  beneficio: 'Venta neta menos coste, por unidad.',
  margen: 'Beneficio dividido entre el coste.',
  ventas: 'Unidades que se venden de media cada día en la casa donde vendes.',
  unidades: 'Cuántas unidades fabricar: lo menor entre el 25 % de las ventas diarias y lo que hay barato de materiales. Con presupuesto, lo que reparte el plan.',
  inversion: 'Oro que gastas en materiales para esas unidades.',
  orodia: 'Beneficio por unidad × unidades que fabricar.',
  fiab: 'Fiabilidad de los datos de venta del producto en la casa donde vendes.',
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
    { k: 'oroDia', titulo: 'Oro/día', valor: (f: FilaTabla) => f.opcion.oroDia },
    { k: 'beneficio', titulo: 'Beneficio por unidad', valor: (f: FilaTabla) => f.opcion.beneficioUnidad },
    { k: 'margen', titulo: 'Margen', valor: (f: FilaTabla) => f.opcion.margen },
    { k: 'unidades', titulo: 'Unidades a fabricar', valor: (f: FilaTabla) => f.unidades },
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
      <h2>Fabricar (alquimia)</h2>
      <div className="nota">
        <b>Compra solo hasta el precio máximo indicado y no fabriques más de lo sugerido:</b> solo contamos con llevarnos el 25 % de las ventas diarias de cada poción.
      </div>
      <div className="filtros">
        <label>Mi nivel de alquimia
          <input type="number" min={1} max={300} value={nivel}
            onChange={(e) => { const v = Math.min(300, Math.max(1, Math.floor(Number(e.target.value) || 1))); setNivel(v); guardarLS('fyt.fab.nivel', String(v)); }} />
        </label>
        <label>Presupuesto de oro (vacío = sin límite)
          <input type="number" min={0} step="any" value={presupuesto}
            onChange={(e) => { setPresupuesto(e.target.value); guardarLS('fyt.fab.presupuesto', e.target.value); }} />
        </label>
        <label>Margen mínimo (%)
          <input type="number" min={0} value={margenMin} onChange={(e) => setMargenMin(Number(e.target.value) || 0)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={soloFiable} onChange={(e) => setSoloFiable(e.target.checked)} />
          Solo fiabilidad media o alta
        </label>
      </div>

      <div className="tarjeta plan">
        <h3>Plan de hoy</h3>
        {plan.filas.length === 0 ? (
          <p className="muted">Con este presupuesto y estos filtros no sale ninguna fabricación.</p>
        ) : (
          <>
            <p className="plan-resumen">
              Inviertes <b><Precio v={Math.round(plan.inversion)} /></b>, fabricas <b>{num(plan.filas.reduce((s, f) => s + f.unidades, 0))}</b> pociones
              de <b>{num(plan.filas.length)}</b> {plan.filas.length === 1 ? 'tipo' : 'tipos'} y esperas ganar <b><Precio v={Math.round(plan.beneficio)} /></b>{' '}
              (si se vende todo al precio medio).
            </p>

            <h4 className="paso"><span className="num-paso">1</span> Comprar</h4>
            <div className="tabla-caja">
              <table className="sinclic">
                <thead>
                  <tr>
                    <th className="izq">Material</th>
                    <th className="izq">Dónde</th>
                    <th>Cantidad</th>
                    <th title="Precio máximo por unidad: el precio visto + 5 %. Si está más caro, no compres.">Precio máximo</th>
                    <th>Coste total</th>
                    <th className="izq">Para</th>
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

            <h4 className="paso"><span className="num-paso">2</span> Fabricar</h4>
            <div className="recetas-plan">
              {plan.filas.map((f) => {
                const o = f.opcion;
                const crafts = Math.ceil(f.unidades / f.receta.cantidad);
                return (
                  <div className="receta-plan" key={f.receta.hechizo}>
                    <FormulaReceta receta={f.receta} opcion={o} objetos={datos.objetos} />
                    <p>
                      Repite <b>{num(crafts)}</b> {crafts === 1 ? 'vez' : 'veces'} → obtienes <b>{num(f.unidades)}</b> pociones.
                      <span className="muted"> Alquimia {f.receta.skill}{f.receta.transmutacion ? ' · Transmutación (1 al día)' : ''}.</span>
                    </p>
                    <p className="muted">
                      Coste <Precio v={Math.round(o.costeUnidad)} /> → venta neta <Precio v={Math.round(o.ventaNeta)} /> → beneficio <b><Precio v={Math.round(o.beneficioUnidad)} /></b> por unidad.
                    </p>
                  </div>
                );
              })}
            </div>

            <h4 className="paso"><span className="num-paso">3</span> Vender</h4>
            <div className="recetas-plan">
              {plan.filas.map((f) => {
                const o = f.opcion;
                return (
                  <div className="receta-plan" key={f.receta.hechizo}>
                    <p>
                      <b>{num(f.unidades)}</b> × <EnlaceObjeto id={f.receta.producto} objeto={datos.objetos.get(f.receta.producto)} /> en <b>{CASAS[o.casa].nombre}</b>.
                      Ponlas a <Precio v={Math.round(o.precioVenta)} /> (precio medio de venta); no aceptes menos de <Precio v={Math.max(1, Math.round(o.precioVenta * FACTOR_VENTA_MIN))} />.
                    </p>
                    <p className="muted">
                      Se venden {num(o.ventasDia, 1)} al día en {CASAS[o.casa].nombre}: tus {num(f.unidades)} son el {pct(o.ventasDia > 0 ? f.unidades / o.ventasDia : 0)} de las ventas diarias.
                      Ingreso neto esperado: <Precio v={Math.round(o.ventaNeta * f.unidades)} />.
                      {o.casa === 116 && ' Se envía por correo al alt.'}
                    </p>
                  </div>
                );
              })}
            </div>
            <p><button className="primario" onClick={() => setConfirmar(plan.filas)}>Crear órdenes del plan</button></p>
          </>
        )}
      </div>

      <div className="pie-tabla"><span>{num(filas.length)} recetas rentables</span></div>
      {movil && selector}
      {movil ? (
        <div>
          {filas.map((f) => {
            const o = f.opcion;
            return (
              <TarjetaMovil key={f.receta.hechizo}
                titulo={<>
                  <Estrella item={f.receta.producto} /><EnlaceObjeto id={f.receta.producto} objeto={datos.objetos.get(f.receta.producto)} />
                  {o.viejo && <span className="neg" title="Algún dato tiene más de 3 horas."> · dato viejo</span>}
                </>}
                cifras={[
                  { etiqueta: 'Beneficio/u', valor: <Precio v={Math.round(o.beneficioUnidad)} /> },
                  { etiqueta: 'Fabricar', valor: num(f.unidades) },
                  { etiqueta: 'Oro/día', valor: <Precio v={Math.round(o.beneficioUnidad * f.unidades)} /> },
                ]}
                extra={<Fiabilidad r={o.producto} />}
                acciones={<>
                  <button disabled={f.unidades <= 0} onClick={() => setConfirmar([filaPlan(f)])}>Crear órdenes</button>
                  <label className="check-mini"><input type="checkbox" checked aria-label="La tengo" onChange={() => marcarTengo(f.receta, false)} /> la tengo</label>
                </>}
                detalle={<>
                  <DetalleMovil filas={[
                    { etiqueta: 'Nivel', valor: f.receta.skill },
                    { etiqueta: 'Vender en', valor: CASAS[o.casa].nombre },
                    { etiqueta: 'Coste/u', valor: <Precio v={Math.round(o.costeUnidad)} /> },
                    { etiqueta: 'Venta neta/u', valor: <Precio v={Math.round(o.ventaNeta)} /> },
                    { etiqueta: 'Margen', valor: pct(o.margen) },
                    { etiqueta: 'Ventas/día', valor: num(o.ventasDia, 1) },
                    { etiqueta: 'Inversión', valor: <Precio v={Math.round(o.costeUnidad * f.unidades)} /> },
                  ]} />
                  <Detalle f={f} nombre={nombre} datos={datos} />
                </>}
              />
            );
          })}
          {filas.length === 0 && <p className="muted">No hay recetas rentables con estos filtros.</p>}
        </div>
      ) : (
      <div className="tabla-caja">
        <table>
          <thead>
            <tr>
              <th className="izq" title={tip.pocion}>Poción</th>
              <th title={tip.nivel}>Nivel</th>
              <th className="izq" title={tip.vender}>Vender en</th>
              <th title={tip.coste}>Coste/u</th>
              <th title={tip.venta}>Venta neta/u</th>
              <th title={tip.beneficio}>Beneficio/u</th>
              <th title={tip.margen}>Margen</th>
              <th title={tip.ventas}>Ventas/día</th>
              <th title={tip.unidades}>Fabricar</th>
              <th title={tip.inversion}>Inversión</th>
              <th title={tip.orodia}>Oro/día</th>
              <th title={tip.fiab}>Fiabilidad</th>
              <th>Orden</th>
              <th title="Desmarca si NO tienes aprendida esta receta: saldrá del plan y pasará a 'Qué receta aprender'.">La tengo</th>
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
                        <span className="muted" title={tip.pocion}> · requiere receta{pr !== null ? ` (${precioTexto(pr)})` : ''}</span>
                      )}
                      {f.receta.transmutacion && (
                        <span className="muted" title="Tiene tiempo de reutilización compartido: solo una transmutación cada cierto tiempo. Elige la de mayor beneficio por unidad."> · Transmutación (1 al día)</span>
                      )}
                      {o.viejo && <span className="neg" title="Algún dato tiene más de 3 horas."> · dato viejo</span>}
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
                      <button disabled={f.unidades <= 0} onClick={(e) => { e.stopPropagation(); setConfirmar([filaPlan(f)]); }}>Crear órdenes</button>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked aria-label="La tengo" onChange={() => marcarTengo(f.receta, false)} />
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
            {filas.length === 0 && <tr><td colSpan={14} className="izq muted">No hay recetas rentables con estos filtros.</td></tr>}
          </tbody>
        </table>
      </div>
      )}

      <details className="tarjeta plegable">
        <summary>Qué receta aprender ({num(aprender.length)})</summary>
        <p className="muted">
          Recetas que marcas como "no la tengo" (por defecto, las que se aprenden con un objeto). Se muestra lo que ganarías si las tuvieras, lo que cuesta aprenderlas
          y en cuántos días se pagan solas. Incluye recetas de hasta 25 niveles por encima del tuyo.
        </p>
        <div className="tabla-caja">
          <table className="sinclic">
            <thead>
              <tr>
                <th className="izq">Poción</th>
                <th title="Nivel de alquimia que pide la receta.">Nivel</th>
                <th title="Precio mínimo actual del objeto de receta en subasta (casa más barata), o el precio del vendedor o instructor.">Coste de aprenderla</th>
                <th title="Beneficio por unidad × unidades que fabricarías al día.">Oro/día</th>
                <th title="Coste de aprenderla dividido entre el oro/día estimado.">Se paga sola en</th>
                <th>Fiabilidad</th>
                <th className="izq">Avisos</th>
                <th>Orden</th>
                <th title="Marca cuando la hayas aprendido.">La tengo</th>
              </tr>
            </thead>
            <tbody>
              {aprender.map((a) => (
                <tr key={a.receta.hechizo}>
                  <td className="izq"><EnlaceObjeto id={a.receta.producto} objeto={datos.objetos.get(a.receta.producto)} /></td>
                  <td>{a.receta.skill}{a.receta.skill > nivel && <span className="ambar" title={`Necesitas alquimia ${a.receta.skill}`}> · necesitas nivel {a.receta.skill}</span>}</td>
                  <td>
                    {a.coste ? <><Precio v={a.coste.precio} /> <span className="muted">({a.coste.origen})</span></> : <span className="muted">sin precio</span>}
                  </td>
                  <td><Precio v={Math.round(a.opcion.oroDia)} /></td>
                  <td>{a.dias === null ? <span className="muted">-</span> : `${num(a.dias, a.dias < 10 ? 1 : 0)} días`}</td>
                  <td><Fiabilidad r={a.opcion.producto} /></td>
                  <td className="izq">
                    {a.receta.seLiga && <span className="ambar" title="Se liga al recogerla: si te equivocas, no la puedes revender."> se liga al recogerla (no se puede revender)</span>}
                  </td>
                  <td>
                    {a.coste?.casa && a.receta.objetoReceta !== false ? (
                      <button onClick={() => abrirOrden({ item: a.receta.objetoReceta as number, casa: a.coste!.casa!, lado: 'comprar', precio: a.coste!.precio, cantidad: 1 })}>Crear orden de compra de la receta</button>
                    ) : <span className="muted">-</span>}
                  </td>
                  <td><input type="checkbox" checked={false} aria-label="La tengo" onChange={() => marcarTengo(a.receta, true)} /></td>
                </tr>
              ))}
              {aprender.length === 0 && <tr><td colSpan={9} className="izq muted">Ninguna receta pendiente con estos filtros.</td></tr>}
            </tbody>
          </table>
        </div>
      </details>

      <details className="tarjeta" style={{ marginTop: 14 }}>
        <summary>{num(sinDatos.length)} recetas no recomendadas (sin datos o sin ventas)</summary>
        <ul>
          {sinDatos.map((r) => (
            <li key={r.receta.hechizo}>
              <label title="Desmarca si no tienes esta receta.">
                <input type="checkbox" checked={tengo(r.receta)} onChange={(e) => marcarTengo(r.receta, e.target.checked)} /> la tengo
              </label>{' '}
              {nombre(r.receta.producto)} (nivel {r.receta.skill}):{' '}
              {r.motivo === 'sin-datos'
                ? `falta precio de ${r.faltan.map(nombre).join(', ')}`
                : 'aún no hay ventas registradas, no se recomienda'}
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
    if (mejor) opciones.push({ precio: mejor.precio, origen: `subasta ${CASAS[mejor.casa].nombre}`, casa: mejor.casa });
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
        Para {num(u)} unidades ({num(Math.ceil(u / f.receta.cantidad))} fabricaciones de {f.receta.cantidad} unidad{f.receta.cantidad > 1 ? 'es' : ''}).
        Tope por mercado: {num(o.maxDia)}/día (25 % de las ventas). Tope por materiales: {Number.isFinite(o.topeMat) ? num(o.topeMat) : 'sin límite'}.
      </p>
      <div className="tabla-caja">
      <table className="sinclic">
        <thead>
          <tr><th className="izq">Material</th><th>Por receta</th><th className="izq">Comprar en</th><th>Precio</th><th>Disponible</th><th>Total a comprar</th></tr>
        </thead>
        <tbody>
          {lista.map(({ mat, cantidad }) => (
            <tr key={mat.id}>
              <td className="izq"><NombreObjeto id={mat.id} objeto={datos.objetos.get(mat.id)} /></td>
              <td>{mat.n}</td>
              <td className="izq">{nombreOrigen(mat.origen)}{mat.origen !== 'vendedor' && mat.origen !== o.casa ? ' (por correo)' : ''}</td>
              <td>{mat.resumen ? <PrecioMin r={mat.resumen} /> : <Precio v={mat.precio} />}</td>
              <td>{Number.isFinite(mat.profundidad) ? num(mat.profundidad) : 'ilimitado'}</td>
              <td>{num(cantidad)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <p>
        Vender en <b>{CASAS[o.casa].nombre}</b>: venta neta <Precio v={Math.round(o.ventaNeta)} />, beneficio <Precio v={Math.round(o.beneficioUnidad)} /> por unidad.{' '}
        {f.otra ? (
          <>
            En <b>{CASAS[f.otra.casa].nombre}</b>: venta neta <Precio v={Math.round(f.otra.ventaNeta)} />, coste <Precio v={Math.round(f.otra.costeUnidad)} />,
            beneficio <Precio v={Math.round(f.otra.beneficioUnidad)} />, margen {pct(f.otra.margen)}, {num(f.otra.unidades)} unidades, oro/día <Precio v={Math.round(f.otra.oroDia)} />.
          </>
        ) : (
          <span className="muted">En la otra casa no hay ventas registradas de {nombre(f.receta.producto)}.</span>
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
    if (f.opcion.viejo) avisos.push(`${n}: algún dato (producto o materiales) tiene más de 3 horas.`);
    if (f.opcion.fiab === 'baja') avisos.push(`${n}: la fiabilidad de los datos de venta en ${CASAS[f.opcion.casa].nombre} es baja.`);
  }
  if (inversion > INVERSION_AVISO) avisos.push(`La inversión (${precioTexto(Math.round(inversion))}) supera los 1000 oro.`);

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
      <div className="modal" role="dialog" aria-label="Crear órdenes de fabricación">
        <h2>Crear órdenes</h2>
        <p>
          Se crearán <b>{num(ordenes.length)}</b> órdenes ({num(ordenes.filter((o) => o.lado === 'comprar').length)} de compra y {num(ordenes.filter((o) => o.lado === 'vender').length)} de venta),
          que caducan en 24 horas. Oro comprometido en compras (tope): <b><Precio v={comprometido} /></b>.
        </p>
        {alVendedor.length > 0 && (
          <p>
            Comprar al vendedor (sin orden):{' '}
            {alVendedor.map((v) => `${v.cantidad} × ${nombre(v.id)} (${precioTexto(v.precio)} c/u)`).join(', ')}.
          </p>
        )}
        {avisos.length > 0 && (
          <div className="avisos" role="alert">
            <b>Ojo, revisa esto antes de crear las órdenes:</b>
            <ul>{avisos.map((a) => <li key={a}>{a}</li>)}</ul>
            <label>
              <input type="checkbox" checked={riesgo} onChange={(e) => setRiesgo(e.target.checked)} />
              Entiendo el riesgo
            </label>
          </div>
        )}
        {error && <div className="error">No se pudieron crear: {error}</div>}
        {!haySesion && <p className="muted">Tienes que entrar con tu email para crear órdenes.</p>}
        <div className="modal-pie">
          <button onClick={onCerrar}>Cancelar</button>
          <button className="primario" onClick={crear} disabled={guardando || !haySesion || ordenes.length === 0 || (avisos.length > 0 && !riesgo)}>
            {guardando ? 'Creando...' : 'Crear órdenes'}
          </button>
        </div>
      </div>
    </div>
  );
}
