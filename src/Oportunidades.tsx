import { useMemo, useState } from 'react';
import { useDatosCtx, useSesion } from './contexto';
import { arbitraje, comprasAlVendedor, edadMs, fiabilidad, ventasAlVendedor, ventasDia, type Arbitraje } from './calculos';
import { RECETAS_ALQUIMIA } from './fabricar';
import { Fiabilidad, NombreObjeto, Precio, duracion, num, pct } from './formato';
import { CASAS } from './tipos';

const POR_PAGINA = 100;

function EntreCasas() {
  const { datos, ahora } = useDatosCtx();
  const { abrirOrden } = useSesion();
  const [margenMin, setMargenMin] = useState(20);
  const [ventasMin, setVentasMin] = useState(2);
  const [soloFiable, setSoloFiable] = useState(true);
  const [pagina, setPagina] = useState(0);

  const todas = useMemo(() => {
    const out: Arbitraje[] = [];
    const h = datos.porCasa.get(113);
    const a = datos.porCasa.get(116);
    if (!h || !a) return out;
    for (const [item, rh] of h) {
      const ra = a.get(item);
      if (!ra) continue;
      const apil = datos.objetos.get(item)?.apilable ?? rh.tipo === 'c';
      for (const x of [arbitraje(rh, ra, apil), arbitraje(ra, rh, apil)]) if (x) out.push(x);
    }
    return out;
  }, [datos]);

  const filas = useMemo(
    () =>
      todas
        .filter((x) => x.neto > 0 && x.unidades >= 1 && x.margen * 100 >= margenMin && ventasDia(x.destino) >= ventasMin &&
          (!soloFiable || fiabilidad(x.destino).nivel !== 'baja'))
        .sort((p, q) => q.beneficio - p.beneficio),
    [todas, margenMin, ventasMin, soloFiable],
  );

  const paginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const visibles = filas.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);
  const tip = {
    objeto: 'Objeto a comprar en una casa y vender en la otra.',
    comprar: 'Casa donde está más barato. Debajo, hace cuánto se actualizó su dato.',
    compra: 'Precio máximo al que comprar. Si en el juego está más caro, no compres.',
    vender: 'Casa donde lo venderías.',
    venta: 'Precio al que se espera vender: la media de lo vendido allí o, si aún no hay ventas, la mediana (marcada con *).',
    neto: 'Lo que te queda por unidad tras la comisión de la casa de venta, el correo y lo que pagaste.',
    margen: 'Neto dividido entre el precio de compra.',
    unid: 'Máximo recomendado: lo menor entre lo que hay barato para comprar y lo que se vende por día en destino.',
    benef: 'Neto por unidad × unidades sugeridas.',
    fiab: 'Fiabilidad de los datos de la casa donde vendes.',
  };

  return (
    <div>
      <div className="nota"><b>Compra solo hasta el precio de compra indicado. Si en el juego está más caro, no compres.</b></div>
      <div className="filtros">
        <label>Margen mínimo (%)
          <input type="number" min={0} value={margenMin} onChange={(e) => { setMargenMin(Number(e.target.value) || 0); setPagina(0); }} />
        </label>
        <label>Ventas/día mínimas en destino
          <input type="number" min={0} step={0.5} value={ventasMin} onChange={(e) => { setVentasMin(Number(e.target.value) || 0); setPagina(0); }} />
        </label>
        <label className="check">
          <input type="checkbox" checked={soloFiable} onChange={(e) => { setSoloFiable(e.target.checked); setPagina(0); }} />
          Solo fiabilidad media o alta en destino
        </label>
      </div>
      <div className="pie-tabla"><span>{num(filas.length)} oportunidades</span></div>
      <div className="tabla-caja">
        <table>
          <thead>
            <tr>
              <th className="izq" title={tip.objeto}>Objeto</th>
              <th className="izq" title={tip.comprar}>Comprar en</th>
              <th title={tip.compra}>Precio compra</th>
              <th className="izq" title={tip.vender}>Vender en</th>
              <th title={tip.venta}>Venta esperada</th>
              <th title={tip.neto}>Neto/u</th>
              <th title={tip.margen}>Margen</th>
              <th title={tip.unid}>Unidades sugeridas</th>
              <th title={tip.benef}>Beneficio estimado</th>
              <th title={tip.fiab}>Fiabilidad destino</th>
              <th title="Deja una orden de compra en la casa donde está más barato.">Orden</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((x) => {
              const cm = edadMs(x.origen, ahora);
              return (
                <tr key={`${x.item}-${x.origen.casa}`} onClick={() => { window.location.hash = `#objeto/${x.item}`; }}>
                  <td className="izq"><NombreObjeto id={x.item} objeto={datos.objetos.get(x.item)} /></td>
                  <td className="izq">{CASAS[x.origen.casa].nombre} <span className={cm > 3 * 3600000 ? 'neg' : 'muted'}>(hace {duracion(cm)})</span></td>
                  <td><Precio v={x.compra} /></td>
                  <td className="izq">{CASAS[x.destino.casa].nombre}</td>
                  <td><Precio v={Math.round(x.venta)} />{x.ventaPorMediana ? '*' : ''}</td>
                  <td><Precio v={Math.round(x.neto)} /></td>
                  <td>{pct(x.margen)}</td>
                  <td>{num(x.unidades)}</td>
                  <td><Precio v={Math.round(x.beneficio)} /></td>
                  <td><Fiabilidad r={x.destino} /></td>
                  <td><button onClick={(e) => { e.stopPropagation(); abrirOrden({ item: x.item, casa: x.origen.casa, lado: 'comprar' }); }}>Crear orden</button></td>
                </tr>
              );
            })}
            {visibles.length === 0 && (
              <tr><td colSpan={11} className="izq muted">No hay oportunidades con estos filtros.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="pie-tabla">
        <span>Página {pag + 1} de {paginas} · * = sin ventas registradas, se usa la mediana</span>
        <span>
          <button disabled={pag === 0} onClick={() => setPagina(pag - 1)}>Anterior</button>{' '}
          <button disabled={pag >= paginas - 1} onClick={() => setPagina(pag + 1)}>Siguiente</button>
        </span>
      </div>
    </div>
  );
}

function VenderAlVendedor() {
  const { datos, ahora } = useDatosCtx();
  const { abrirOrden } = useSesion();
  const [minPlata, setMinPlata] = useState(10);
  const filas = useMemo(() => ventasAlVendedor(datos.resumen, datos.objetos, minPlata * 100).slice(0, 300), [datos, minPlata]);
  return (
    <div>
      <div className="nota"><b>Compra solo mientras el precio de subasta siga por debajo de lo que paga el vendedor.</b></div>
      <div className="filtros">
        <label>Beneficio total mínimo (plata)
          <input type="number" min={0} value={minPlata} onChange={(e) => setMinPlata(Number(e.target.value) || 0)} />
        </label>
      </div>
      <div className="pie-tabla"><span>{num(filas.length)} oportunidades (máx. 300)</span></div>
      <div className="tabla-caja">
        <table>
          <thead>
            <tr>
              <th className="izq">Objeto</th>
              <th className="izq">Casa</th>
              <th title="Precio mínimo ahora en la subasta.">Precio subasta</th>
              <th title="Lo que te paga el vendedor del juego por unidad.">Paga el vendedor</th>
              <th title="Lo que ganas por unidad: lo que paga el vendedor menos el precio de subasta.">Beneficio/u</th>
              <th title="Solo las más baratas; al comprar el precio sube.">Unidades</th>
              <th title="(Paga el vendedor - precio mínimo) × unidades. Aproximado: al comprar el precio sube.">Beneficio total aprox.</th>
              <th title="Hace cuánto se actualizó el dato.">Edad</th>
              <th>Orden</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((x) => {
              const ed = edadMs(x.r, ahora);
              return (
                <tr key={`${x.r.casa}-${x.r.item}`} onClick={() => { window.location.hash = `#objeto/${x.r.item}`; }}>
                  <td className="izq"><NombreObjeto id={x.r.item} objeto={datos.objetos.get(x.r.item)} /></td>
                  <td className="izq">{CASAS[x.r.casa].nombre}</td>
                  <td><Precio v={x.precioSubasta} /></td>
                  <td><Precio v={x.paga} /></td>
                  <td><Precio v={x.beneficioUnidad} /></td>
                  <td>{num(x.unidades)}</td>
                  <td><Precio v={Math.round(x.beneficioTotal)} /></td>
                  <td className={ed > 3 * 3600000 ? 'neg' : 'muted'}>{duracion(ed)}</td>
                  <td><button onClick={(e) => { e.stopPropagation(); abrirOrden({ item: x.r.item, casa: x.r.casa, lado: 'comprar', precio: x.paga - 1 }); }}>Crear orden</button></td>
                </tr>
              );
            })}
            {filas.length === 0 && <tr><td colSpan={9} className="izq muted">No hay oportunidades con este filtro.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ComprarAlVendedor() {
  const { datos } = useDatosCtx();
  const { abrirOrden } = useSesion();
  const [soloFiable, setSoloFiable] = useState(true);
  const confirmados = useMemo(() => new Set(Object.keys(RECETAS_ALQUIMIA.vendedor).map(Number)), []);
  const filas = useMemo(() => comprasAlVendedor(datos.resumen, datos.objetos, soloFiable).slice(0, 300), [datos, soloFiable]);
  return (
    <div>
      <div className="avisos" role="alert">
        <b>Ojo: Blizzard da un precio de vendedor para casi todos los objetos, aunque ningún vendedor los venda. Comprueba en el juego que un vendedor lo vende de verdad (y si tiene existencias limitadas) antes de fiarte.</b>
      </div>
      <div className="filtros">
        <label className="check">
          <input type="checkbox" checked={soloFiable} onChange={(e) => setSoloFiable(e.target.checked)} />
          Solo fiabilidad media o alta
        </label>
      </div>
      <div className="pie-tabla"><span>{num(filas.length)} oportunidades (máx. 300)</span></div>
      <div className="tabla-caja">
        <table>
          <thead>
            <tr>
              <th className="izq">Objeto</th>
              <th className="izq">Casa</th>
              <th title="Lo que cuesta comprarlo al vendedor.">Cuesta al vendedor</th>
              <th title="Precio medio al que se ha vendido de verdad en la subasta.">Se vende a (medio)</th>
              <th title="Precio mínimo ahora en la subasta.">Precio mín ahora</th>
              <th title="Lo menor entre precio medio y mínimo actual, menos comisión, menos lo que cuesta al vendedor.">Neto/u</th>
              <th title="Neto dividido entre lo que cuesta al vendedor.">Margen</th>
              <th title="Unidades que se venden de media cada día.">Ventas/día</th>
              <th title="El 25 % de las ventas diarias.">Unidades sugeridas</th>
              <th title="Neto por unidad × unidades sugeridas.">Oro/día</th>
              <th>Orden</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((x) => (
              <tr key={`${x.r.casa}-${x.r.item}`} onClick={() => { window.location.hash = `#objeto/${x.r.item}`; }}>
                <td className="izq">
                  <NombreObjeto id={x.r.item} objeto={datos.objetos.get(x.r.item)} />
                  {confirmados.has(x.r.item) && <span className="verde" title="Sabemos por el addon que un vendedor lo vende."> · confirmado</span>}
                </td>
                <td className="izq">{CASAS[x.r.casa].nombre}</td>
                <td><Precio v={x.compra} /></td>
                <td><Precio v={Math.round(x.ventaMedia)} /></td>
                <td><Precio v={x.r.precio_min} /></td>
                <td><Precio v={Math.round(x.neto)} /></td>
                <td>{pct(x.margen)}</td>
                <td>{num(x.ventasDia, 1)}</td>
                <td>{num(x.unidades)}</td>
                <td><Precio v={Math.round(x.oroDia)} /></td>
                <td><button onClick={(e) => { e.stopPropagation(); abrirOrden({ item: x.r.item, casa: x.r.casa, lado: 'vender', precio: Math.round(x.ventaMedia * 0.9) }); }}>Crear orden</button></td>
              </tr>
            ))}
            {filas.length === 0 && <tr><td colSpan={11} className="izq muted">No hay oportunidades con estos filtros.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const SUBS = [['casas', 'Entre casas'], ['vender', 'Vender al vendedor'], ['comprar', 'Comprar al vendedor']] as const;

export default function Oportunidades() {
  const [sub, setSub] = useState<(typeof SUBS)[number][0]>('casas');
  return (
    <section>
      <h2>Oportunidades</h2>
      <div className="filtros">
        <span className="seg">
          {SUBS.map(([k, t]) => <button key={k} className={sub === k ? 'on' : ''} onClick={() => setSub(k)}>{t}</button>)}
        </span>
      </div>
      {sub === 'casas' && <EntreCasas />}
      {sub === 'vender' && <VenderAlVendedor />}
      {sub === 'comprar' && <ComprarAlVendedor />}
    </section>
  );
}
