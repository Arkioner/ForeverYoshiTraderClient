import { useMemo, useState } from 'react';
import { useDatosCtx, useSesion } from './contexto';
import { arbitrajesEntreCasas, comprasAlVendedor, nivelFiab, normalizar, type CompraAlVendedor, edadMs, filtrarArbitrajes, ventasAlVendedor } from './calculos';
import { RECETAS_ALQUIMIA } from './fabricar';
import { Fiabilidad, NombreObjeto, Precio, duracion, nombreObjeto, num, pct, ventasTxt } from './formato';
import { CASAS, type ParamsOrden } from './tipos';
import Estrella from './Estrella';
import FabricarTodas from './FabricarTodas';
import { DetalleMovil, TarjetaMovil, ThOrden, useEsMovil, useOrden } from './movil';
import { T, tr } from './i18n';
import { FotosLibro } from './PantallaFabricar';
import VaivenTab from './OportunidadesVaiven';
import { useLibro } from './useLibro';
import { arbitrajesConLibro, ventasConLibro, type ArbitrajeReal, type VentaVendedorReal } from './oportunidadesLibro';

const POR_PAGINA = 100;
/** Cuántos de los mejores candidatos se recalculan con las ofertas reales (2 peticiones de 200 como mucho). */
const MAX_CANDIDATAS = 300;

const ORIENTATIVO_TIP = () => tr('Aún no tenemos las ofertas reales: cifra calculada con el resumen de la foto anterior.');

/** Hora de la foto de ofertas y botón para volver a pedirlas. */
function OfertasReales({ libro, estado, error, ahora, hay, onActualizar }: { libro: Parameters<typeof FotosLibro>[0]['libro']; estado: Parameters<typeof FotosLibro>[0]['estado']; error: string | null; ahora: number; hay: boolean; onActualizar: () => void }) {
  if (!hay) return null;
  return (
    <div className="ofertas-reales">
      <FotosLibro libro={libro} estado={estado} error={error} ahora={ahora} />
      <button type="button" onClick={onActualizar} disabled={estado === 'cargando'}>{estado === 'cargando' ? tr('Actualizando...') : tr('Actualizar ofertas')}</button>
    </div>
  );
}

function EntreCasas() {
  const { datos, ahora } = useDatosCtx();
  const { abrirOrden } = useSesion();
  const ordenEntreCasas = (x: ArbitrajeReal): ParamsOrden => (x.orientativo
    ? { item: x.item, casa: x.origen.casa, lado: 'comprar' }
    : { item: x.item, casa: x.origen.casa, lado: 'comprar', precio: x.precioMax, cantidad: x.unidades });
  const [margenMin, setMargenMin] = useState(20);
  const [ventasMin, setVentasMin] = useState(2);
  const [soloFiable, setSoloFiable] = useState(true);
  const [pagina, setPagina] = useState(0);

  const todas = useMemo(() => arbitrajesEntreCasas(datos.porCasa, datos.objetos), [datos]);

  const filtradas = useMemo(() => filtrarArbitrajes(todas, margenMin, ventasMin, soloFiable), [todas, margenMin, ventasMin, soloFiable]);
  const movil = useEsMovil();
  // Las ofertas reales se piden de los mejores candidatos (los demás no se muestran con libro).
  const candidatas = useMemo(() => filtradas.slice(0, MAX_CANDIDATAS), [filtradas]);
  const idsLibro = useMemo(() => [...new Set(candidatas.map((x) => x.item))], [candidatas]);
  const { libro, estado: estadoLibro, error: errorLibro, actualizar: actualizarLibro } = useLibro(idsLibro);
  const reales = useMemo(() => arbitrajesConLibro(libro ? candidatas : filtradas, libro, margenMin), [candidatas, filtradas, libro, margenMin]);
  const { ordenados: filas, selector, orden } = useOrden(reales, [
    { k: 'beneficio', titulo: T('Beneficio estimado'), valor: (x: ArbitrajeReal) => x.beneficio },
    { k: 'margen', titulo: T('Margen'), valor: (x: ArbitrajeReal) => x.margen },
    { k: 'neto', titulo: T('Neto por unidad'), valor: (x: ArbitrajeReal) => x.neto },
    { k: 'unidades', titulo: T('Unidades sugeridas'), valor: (x: ArbitrajeReal) => x.unidades },
    { k: 'compra', titulo: T('Precio de compra'), valor: (x: ArbitrajeReal) => x.compra, desc: false },
    { k: 'objeto', titulo: T('Objeto'), valor: (x: ArbitrajeReal) => normalizar(nombreObjeto(x.item, datos.objetos.get(x.item))), desc: false },
    { k: 'origen', titulo: T('Comprar en'), valor: (x: ArbitrajeReal) => CASAS[x.origen.casa].nombre, desc: false },
    { k: 'destino', titulo: T('Vender en'), valor: (x: ArbitrajeReal) => CASAS[x.destino.casa].nombre, desc: false },
    { k: 'venta', titulo: T('Venta esperada'), valor: (x: ArbitrajeReal) => x.venta },
    { k: 'fiab', titulo: T('Fiabilidad destino'), valor: (x: ArbitrajeReal) => nivelFiab(x.destino) },
  ], 'beneficio');

  const paginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const visibles = filas.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);
  const tip = {
    objeto: tr('Objeto a comprar en una casa y vender en la otra.'),
    comprar: tr('Casa donde está más barato. Debajo, hace cuánto se actualizó su dato.'),
    compra: tr('Precio máximo al que comprar. Si en el juego está más caro, no compres.'),
    vender: tr('Casa donde lo venderías.'),
    venta: tr('Precio al que se espera vender: la media de lo vendido allí o, si aún no hay ventas, la mediana (marcada con *).'),
    neto: tr('Lo que te queda por unidad tras la comisión de la casa de venta, el correo y lo que pagaste.'),
    margen: tr('Neto dividido entre el precio de compra.'),
    unid: tr('Máximo recomendado: lo menor entre lo que hay ahora a un precio con el que aún sale el margen (según las ofertas reales) y el 25 % de lo que se vende al día en destino.'),
    benef: tr('Neto por unidad × unidades sugeridas.'),
    fiab: tr('Fiabilidad de los datos de la casa donde vendes.'),
  };

  return (
    <div>
      <div className="nota"><b>{tr('Compra solo hasta el precio de compra indicado. Si en el juego está más caro, no compres.')}</b></div>
      <div className="filtros">
        <label>{tr('Margen mínimo (%)')}
          <input type="number" min={0} value={margenMin} onChange={(e) => { setMargenMin(Number(e.target.value) || 0); setPagina(0); }} />
        </label>
        <label>{tr('Ventas/día mínimas en destino')}
          <input type="number" min={0} step={0.5} value={ventasMin} onChange={(e) => { setVentasMin(Number(e.target.value) || 0); setPagina(0); }} />
        </label>
        <label className="check">
          <input type="checkbox" checked={soloFiable} onChange={(e) => { setSoloFiable(e.target.checked); setPagina(0); }} />
          {tr('Solo fiabilidad media o alta en destino')}
        </label>
      </div>
      <OfertasReales libro={libro} estado={estadoLibro} error={errorLibro} ahora={ahora} hay={idsLibro.length > 0} onActualizar={actualizarLibro} />
      <div className="pie-tabla"><span>{tr('{n} oportunidades', { n: num(filas.length) })}{filtradas.length > MAX_CANDIDATAS && ` ${tr('(las {n} mejores)', { n: MAX_CANDIDATAS })}`}</span></div>
      {movil && selector}
      {movil ? (
        <div>
          {visibles.map((x) => (
            <TarjetaMovil key={`${x.item}-${x.origen.casa}`}
              titulo={<><Estrella item={x.item} /><a href={`#objeto/${x.item}`} className="enlace-objeto"><NombreObjeto id={x.item} objeto={datos.objetos.get(x.item)} /></a></>}
              cifras={[
                { etiqueta: tr('Comprar en → vender en'), valor: <span className="texto-cifra">{CASAS[x.origen.casa].nombre} → {CASAS[x.destino.casa].nombre}</span> },
                { etiqueta: tr('Margen'), valor: pct(x.margen) },
                { etiqueta: tr('Beneficio'), valor: <Precio v={Math.round(x.beneficio)} /> },
              ]}
              acciones={<button onClick={() => abrirOrden(ordenEntreCasas(x))}>{tr('Crear orden')}</button>}
              detalle={<DetalleMovil filas={[
                { etiqueta: tr('Precio compra'), valor: <Precio v={x.compra} /> },
                { etiqueta: tr('Venta esperada'), valor: <><Precio v={Math.round(x.venta)} />{x.ventaPorMediana ? '*' : ''}</> },
                { etiqueta: tr('Neto/u'), valor: <Precio v={Math.round(x.neto)} /> },
                { etiqueta: tr('Unidades sugeridas'), valor: <>{num(x.unidades)}{x.orientativo && <span className="ambar"> {tr('orientativo')}</span>}</> },
                { etiqueta: tr('Fiabilidad destino'), valor: <Fiabilidad r={x.destino} /> },
                { etiqueta: tr('Dato de compra'), valor: <span className={edadMs(x.origen, ahora) > 3 * 3600000 ? 'neg' : ''}>{tr('hace {t}', { t: duracion(edadMs(x.origen, ahora)) })}</span> },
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
              <ThOrden o={orden} k="origen" className="izq" title={tip.comprar}>{tr('Comprar en')}</ThOrden>
              <ThOrden o={orden} k="compra" title={tip.compra}>{tr('Precio compra')}</ThOrden>
              <ThOrden o={orden} k="destino" className="izq" title={tip.vender}>{tr('Vender en')}</ThOrden>
              <ThOrden o={orden} k="venta" title={tip.venta}>{tr('Venta esperada')}</ThOrden>
              <ThOrden o={orden} k="neto" title={tip.neto}>{tr('Neto/u')}</ThOrden>
              <ThOrden o={orden} k="margen" title={tip.margen}>{tr('Margen')}</ThOrden>
              <ThOrden o={orden} k="unidades" title={tip.unid}>{tr('Unidades sugeridas')}</ThOrden>
              <ThOrden o={orden} k="beneficio" title={tip.benef}>{tr('Beneficio estimado')}</ThOrden>
              <ThOrden o={orden} k="fiab" title={tip.fiab}>{tr('Fiabilidad destino')}</ThOrden>
              <th title={tr('Deja una orden de compra en la casa donde está más barato.')}>{tr('Orden')}</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((x) => {
              const cm = edadMs(x.origen, ahora);
              return (
                <tr key={`${x.item}-${x.origen.casa}`} onClick={() => { window.location.hash = `#objeto/${x.item}`; }}>
                  <td className="izq"><Estrella item={x.item} /><NombreObjeto id={x.item} objeto={datos.objetos.get(x.item)} /></td>
                  <td className="izq">{CASAS[x.origen.casa].nombre} <span className={cm > 3 * 3600000 ? 'neg' : 'muted'}>({tr('hace {t}', { t: duracion(cm) })})</span></td>
                  <td><Precio v={x.compra} /></td>
                  <td className="izq">{CASAS[x.destino.casa].nombre}</td>
                  <td><Precio v={Math.round(x.venta)} />{x.ventaPorMediana ? '*' : ''}</td>
                  <td><Precio v={Math.round(x.neto)} /></td>
                  <td>{pct(x.margen)}</td>
                  <td>{num(x.unidades)}{x.orientativo && <span className="ambar" title={ORIENTATIVO_TIP()}> {tr('orientativo')}</span>}</td>
                  <td><Precio v={Math.round(x.beneficio)} /></td>
                  <td><Fiabilidad r={x.destino} /></td>
                  <td><button onClick={(e) => { e.stopPropagation(); abrirOrden(ordenEntreCasas(x)); }}>{tr('Crear orden')}</button></td>
                </tr>
              );
            })}
            {visibles.length === 0 && (
              <tr><td colSpan={11} className="izq muted">{tr('No hay oportunidades con estos filtros.')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      )}
      <div className="pie-tabla">
        <span>{tr('Página {a} de {b}', { a: pag + 1, b: paginas })} · {tr('* = sin ventas registradas, se usa la mediana')}</span>
        <span>
          <button disabled={pag === 0} onClick={() => setPagina(pag - 1)}>{tr('Anterior')}</button>{' '}
          <button disabled={pag >= paginas - 1} onClick={() => setPagina(pag + 1)}>{tr('Siguiente')}</button>
        </span>
      </div>
    </div>
  );
}

function VenderAlVendedor() {
  const { datos, ahora } = useDatosCtx();
  const { abrirOrden } = useSesion();
  const [minPlata, setMinPlata] = useState(10);
  // Candidatos: los mejores por el resumen de la foto anterior; con el libro se recalculan con las ofertas reales.
  const candidatas = useMemo(() => ventasAlVendedor(datos.resumen, datos.objetos, 0).slice(0, MAX_CANDIDATAS), [datos]);
  const idsLibro = useMemo(() => [...new Set(candidatas.map((x) => x.r.item))], [candidatas]);
  const { libro, estado: estadoLibro, error: errorLibro, actualizar: actualizarLibro } = useLibro(idsLibro);
  const filtradas = useMemo(() => ventasConLibro(candidatas, libro, minPlata * 100), [candidatas, libro, minPlata]);
  const movil = useEsMovil();
  const ordenDe = (x: VentaVendedorReal): ParamsOrden => (x.orientativo
    ? { item: x.r.item, casa: x.r.casa, lado: 'comprar', precio: x.precioMax }
    : { item: x.r.item, casa: x.r.casa, lado: 'comprar', precio: x.precioMax, cantidad: x.unidades });
  const hayN = (x: VentaVendedorReal) => tr('Hay {n} a ese precio o menos ahora; puede haber menos cuando llegues.', { n: num(x.unidades) });
  const { ordenados: filas, selector, orden } = useOrden(filtradas, [
    { k: 'total', titulo: T('Beneficio total'), valor: (x: VentaVendedorReal) => x.beneficioTotal },
    { k: 'unidad', titulo: T('Beneficio por unidad'), valor: (x: VentaVendedorReal) => x.beneficioUnidad },
    { k: 'unidades', titulo: T('Unidades'), valor: (x: VentaVendedorReal) => x.unidades },
    { k: 'precio', titulo: T('Precio de subasta'), valor: (x: VentaVendedorReal) => x.precioSubasta, desc: false },
    { k: 'objeto', titulo: T('Objeto'), valor: (x: VentaVendedorReal) => normalizar(nombreObjeto(x.r.item, datos.objetos.get(x.r.item))), desc: false },
    { k: 'casa', titulo: T('Casa'), valor: (x: VentaVendedorReal) => CASAS[x.r.casa].nombre, desc: false },
    { k: 'paga', titulo: T('Paga el vendedor'), valor: (x: VentaVendedorReal) => x.paga },
    { k: 'edad', titulo: T('Edad'), valor: (x: VentaVendedorReal) => edadMs(x.r, ahora), desc: false },
  ], 'total');
  return (
    <div>
      <div className="nota"><b>{tr('Compra solo mientras el precio de subasta siga por debajo de lo que paga el vendedor.')}</b></div>
      <div className="filtros">
        <label>{tr('Beneficio total mínimo (plata)')}
          <input type="number" min={0} value={minPlata} onChange={(e) => setMinPlata(Number(e.target.value) || 0)} />
        </label>
      </div>
      <OfertasReales libro={libro} estado={estadoLibro} error={errorLibro} ahora={ahora} hay={idsLibro.length > 0} onActualizar={actualizarLibro} />
      <div className="pie-tabla"><span>{tr('{n} oportunidades (máx. 300)', { n: num(filas.length) })}</span></div>
      {movil && selector}
      {movil ? (
        <div>
          {filas.map((x) => (
            <TarjetaMovil key={`${x.r.casa}-${x.r.item}`}
              titulo={<><Estrella item={x.r.item} /><a href={`#objeto/${x.r.item}`} className="enlace-objeto"><NombreObjeto id={x.r.item} objeto={datos.objetos.get(x.r.item)} /></a></>}
              cifras={[
                { etiqueta: tr('Precio subasta'), valor: <Precio v={x.precioSubasta} /> },
                { etiqueta: tr('Paga el vendedor'), valor: <Precio v={x.paga} /> },
                { etiqueta: tr('Beneficio total'), valor: <Precio v={Math.round(x.beneficioTotal)} /> },
              ]}
              acciones={<button onClick={() => abrirOrden(ordenDe(x))}>{tr('Crear orden')}</button>}
              detalle={<DetalleMovil filas={[
                { etiqueta: tr('Casa'), valor: CASAS[x.r.casa].nombre },
                { etiqueta: tr('Beneficio/u'), valor: <Precio v={x.beneficioUnidad} /> },
                { etiqueta: tr('Unidades'), valor: <>{num(x.unidades)}{x.orientativo && <span className="ambar"> {tr('orientativo')}</span>}</> },
                ...(x.orientativo ? [] : [{ etiqueta: tr('Precio máximo de compra'), valor: <Precio v={x.precioMax} /> }]),
                ...(x.orientativo ? [] : [{ etiqueta: tr('Disponibilidad'), valor: <span className="muted">{hayN(x)}</span> }]),
                { etiqueta: tr('Edad del dato'), valor: <span className={edadMs(x.r, ahora) > 3 * 3600000 ? 'neg' : ''}>{duracion(edadMs(x.r, ahora))}</span> },
              ]} />}
            />
          ))}
          {filas.length === 0 && <p className="muted">{tr('No hay oportunidades con este filtro.')}</p>}
        </div>
      ) : (
      <div className="tabla-caja">
        <table>
          <thead>
            <tr>
              <ThOrden o={orden} k="objeto" className="izq">{tr('Objeto')}</ThOrden>
              <ThOrden o={orden} k="casa" className="izq">{tr('Casa')}</ThOrden>
              <ThOrden o={orden} k="precio" title={tr('Precio mínimo ahora en la subasta.')}>{tr('Precio subasta')}</ThOrden>
              <ThOrden o={orden} k="paga" title={tr('Lo que te paga el vendedor del juego por unidad.')}>{tr('Paga el vendedor')}</ThOrden>
              <ThOrden o={orden} k="unidad" title={tr('Lo que ganas por unidad: lo que paga el vendedor menos el precio de subasta.')}>{tr('Beneficio/u')}</ThOrden>
              <ThOrden o={orden} k="unidades" title={tr('Las que hay ahora a un precio menor que lo que paga el vendedor, según las ofertas reales.')}>{tr('Unidades')}</ThOrden>
              <ThOrden o={orden} k="total" title={tr('Lo que paga el vendedor por esas unidades menos lo que cuesta comprarlas recorriendo las ofertas reales (el precio sube al comprar).')}>{tr('Beneficio total')}</ThOrden>
              <ThOrden o={orden} k="edad" title={tr('Hace cuánto se actualizó el dato.')}>{tr('Edad')}</ThOrden>
              <th>{tr('Orden')}</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((x) => {
              const ed = edadMs(x.r, ahora);
              return (
                <tr key={`${x.r.casa}-${x.r.item}`} onClick={() => { window.location.hash = `#objeto/${x.r.item}`; }}>
                  <td className="izq"><Estrella item={x.r.item} /><NombreObjeto id={x.r.item} objeto={datos.objetos.get(x.r.item)} />{!x.orientativo && <div className="muted nota-fila">{hayN(x)}</div>}</td>
                  <td className="izq">{CASAS[x.r.casa].nombre}</td>
                  <td><Precio v={x.precioSubasta} /></td>
                  <td><Precio v={x.paga} /></td>
                  <td><Precio v={Math.round(x.beneficioUnidad)} /></td>
                  <td>{num(x.unidades)}{x.orientativo && <span className="ambar" title={ORIENTATIVO_TIP()}> {tr('orientativo')}</span>}</td>
                  <td><Precio v={Math.round(x.beneficioTotal)} /></td>
                  <td className={ed > 3 * 3600000 ? 'neg' : 'muted'}>{duracion(ed)}</td>
                  <td><button onClick={(e) => { e.stopPropagation(); abrirOrden(ordenDe(x)); }}>{tr('Crear orden')}</button></td>
                </tr>
              );
            })}
            {filas.length === 0 && <tr><td colSpan={9} className="izq muted">{tr('No hay oportunidades con este filtro.')}</td></tr>}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}

function ComprarAlVendedor() {
  const { datos } = useDatosCtx();
  const { abrirOrden } = useSesion();
  const { ahora } = useDatosCtx();
  const [soloFiable, setSoloFiable] = useState(true);
  const items = datos.vendedorItems;

  const confirmados = useMemo(() => {
    const m = new Map<number, { precio: number; limitado: boolean }>();
    for (const [id, p] of Object.entries(RECETAS_ALQUIMIA.vendedor)) m.set(Number(id), { precio: p, limitado: false });
    for (const v of items.values()) m.set(v.item, { precio: v.precio, limitado: v.limitado });
    return m;
  }, [items]);
  const filtradas = useMemo(
    () => comprasAlVendedor(datos.resumen, soloFiable, confirmados).slice(0, 300),
    [datos, soloFiable, confirmados],
  );
  const movil = useEsMovil();
  const { ordenados: filas, selector, orden } = useOrden(filtradas, [
    { k: 'oroDia', titulo: T('Oro/día'), valor: (x: CompraAlVendedor) => x.oroDia },
    { k: 'margen', titulo: T('Margen'), valor: (x: CompraAlVendedor) => x.margen },
    { k: 'neto', titulo: T('Neto por unidad'), valor: (x: CompraAlVendedor) => x.neto },
    { k: 'ventas', titulo: T('Ventas/día'), valor: (x: CompraAlVendedor) => x.ventasDia },
    { k: 'objeto', titulo: T('Objeto'), valor: (x: CompraAlVendedor) => normalizar(nombreObjeto(x.r.item, datos.objetos.get(x.r.item))), desc: false },
    { k: 'casa', titulo: T('Casa'), valor: (x: CompraAlVendedor) => CASAS[x.r.casa].nombre, desc: false },
    { k: 'compra', titulo: T('Cuesta al vendedor'), valor: (x: CompraAlVendedor) => x.compra, desc: false },
    { k: 'ventaMedia', titulo: T('Se vende a (medio)'), valor: (x: CompraAlVendedor) => x.ventaMedia },
    { k: 'minAhora', titulo: T('Precio mín ahora'), valor: (x: CompraAlVendedor) => x.r.precio_min },
    { k: 'unidades', titulo: T('Unidades sugeridas'), valor: (x: CompraAlVendedor) => x.unidades },
  ], 'oroDia');
  return (
    <div>
      <div className="nota">
        {tr('Solo se muestran objetos que un vendedor vende de verdad: los que el addon ha visto al abrir un vendedor en el juego (se rellena solo) y los materiales de las recetas de alquimia, con su precio real. Si el vendedor tiene existencias limitadas se avisa.')}
      </div>
      <div className="filtros">
        <label className="check">
          <input type="checkbox" checked={soloFiable} onChange={(e) => setSoloFiable(e.target.checked)} />
          {tr('Solo fiabilidad media o alta')}
        </label>
      </div>
      <div className="pie-tabla"><span>{tr('{n} oportunidades (máx. 300)', { n: num(filas.length) })}</span></div>
      {movil && selector}
      {movil ? (
        <div>
          {filas.map((x) => (
            <TarjetaMovil key={`${x.r.casa}-${x.r.item}`}
              titulo={<>
                <Estrella item={x.r.item} /><a href={`#objeto/${x.r.item}`} className="enlace-objeto"><NombreObjeto id={x.r.item} objeto={datos.objetos.get(x.r.item)} /></a>
                {x.limitado && <span className="ambar"> {tr('· limitado')}</span>}
              </>}
              cifras={[
                { etiqueta: tr('Cuesta al vendedor'), valor: <Precio v={x.compra} /> },
                { etiqueta: tr('Margen'), valor: pct(x.margen) },
                { etiqueta: tr('Oro/día'), valor: <Precio v={Math.round(x.oroDia)} /> },
              ]}
              acciones={<>
                <button onClick={() => abrirOrden({ item: x.r.item, casa: x.r.casa, lado: 'vender', precio: Math.round(x.ventaMedia * 0.9) })}>{tr('Crear orden')}</button>
              </>}
              detalle={<DetalleMovil filas={[
                { etiqueta: tr('Casa'), valor: CASAS[x.r.casa].nombre },
                { etiqueta: tr('Se vende a (medio)'), valor: <Precio v={Math.round(x.ventaMedia)} /> },
                { etiqueta: tr('Precio mín ahora'), valor: <Precio v={x.r.precio_min} /> },
                { etiqueta: tr('Neto/u'), valor: <Precio v={Math.round(x.neto)} /> },
                { etiqueta: tr('Ventas/día'), valor: ventasTxt(x.ventasDia) },
                { etiqueta: tr('Unidades sugeridas'), valor: num(x.unidades) },
                { etiqueta: tr('Edad del dato'), valor: duracion(edadMs(x.r, ahora)) },
              ]} />}
            />
          ))}
          {filas.length === 0 && <p className="muted">{tr('No hay oportunidades con estos filtros.')}</p>}
        </div>
      ) : (
      <div className="tabla-caja">
        <table className="sinclic">
          <thead>
            <tr>
              <ThOrden o={orden} k="objeto" className="izq">{tr('Objeto')}</ThOrden>
              <ThOrden o={orden} k="casa" className="izq">{tr('Casa')}</ThOrden>
              <ThOrden o={orden} k="compra" title={tr('Lo que cuesta comprarlo al vendedor.')}>{tr('Cuesta al vendedor')}</ThOrden>
              <ThOrden o={orden} k="ventaMedia" title={tr('Precio medio al que se ha vendido de verdad en la subasta.')}>{tr('Se vende a (medio)')}</ThOrden>
              <ThOrden o={orden} k="minAhora" title={tr('Precio mínimo ahora en la subasta.')}>{tr('Precio mín ahora')}</ThOrden>
              <ThOrden o={orden} k="neto" title={tr('Lo menor entre precio medio y mínimo actual, menos comisión, menos lo que cuesta al vendedor.')}>{tr('Neto/u')}</ThOrden>
              <ThOrden o={orden} k="margen" title={tr('Neto dividido entre lo que cuesta al vendedor.')}>{tr('Margen')}</ThOrden>
              <ThOrden o={orden} k="ventas" title={tr('Unidades que se venden de media cada día.')}>{tr('Ventas/día')}</ThOrden>
              <ThOrden o={orden} k="unidades" title={tr('El 25 % de las ventas diarias.')}>{tr('Unidades sugeridas')}</ThOrden>
              <ThOrden o={orden} k="oroDia" title={tr('Neto por unidad × unidades sugeridas.')}>{tr('Oro/día')}</ThOrden>
              <th>{tr('Orden')}</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((x) => (
              <tr key={`${x.r.casa}-${x.r.item}`}>
                <td className="izq">
                  <Estrella item={x.r.item} /><NombreObjeto id={x.r.item} objeto={datos.objetos.get(x.r.item)} />
                  {x.limitado && <span className="ambar"> {tr('· existencias limitadas')}</span>}
                </td>
                <td className="izq">{CASAS[x.r.casa].nombre}</td>
                <td><Precio v={x.compra} /></td>
                <td><Precio v={Math.round(x.ventaMedia)} /></td>
                <td><Precio v={x.r.precio_min} /></td>
                <td><Precio v={Math.round(x.neto)} /></td>
                <td>{pct(x.margen)}</td>
                <td>{ventasTxt(x.ventasDia)}</td>
                <td>{num(x.unidades)}</td>
                <td><Precio v={Math.round(x.oroDia)} /></td>
                <td><button onClick={() => abrirOrden({ item: x.r.item, casa: x.r.casa, lado: 'vender', precio: Math.round(x.ventaMedia * 0.9) })}>{tr('Crear orden')}</button></td>
              </tr>
            ))}
            {filas.length === 0 && <tr><td colSpan={11} className="izq muted">{tr('No hay oportunidades con estos filtros.')}</td></tr>}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}

const SUBS = [['casas', T('Entre casas')], ['vender', T('Vender al vendedor')], ['comprar', T('Comprar al vendedor')], ['fabricar', T('Fabricar (todas las profesiones)')], ['vaiven', T('Vaivén')]] as const;

export default function Oportunidades() {
  const [sub, setSub] = useState<(typeof SUBS)[number][0]>('casas');
  return (
    <section>
      <h2>{tr('Oportunidades')}</h2>
      <div className="filtros">
        <span className="seg">
          {SUBS.map(([k, t]) => <button key={k} className={sub === k ? 'on' : ''} onClick={() => setSub(k)}>{tr(t)}</button>)}
        </span>
      </div>
      {sub === 'casas' && <EntreCasas />}
      {sub === 'vender' && <VenderAlVendedor />}
      {sub === 'comprar' && <ComprarAlVendedor />}
      {sub === 'fabricar' && <FabricarTodas />}
      {sub === 'vaiven' && <VaivenTab />}
    </section>
  );
}
