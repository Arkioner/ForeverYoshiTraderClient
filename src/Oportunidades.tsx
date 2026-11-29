import { useMemo, useState } from 'react';
import { useDatosCtx, useSesion } from './contexto';
import { arbitrajesEntreCasas, comprasAlVendedor, type Arbitraje, type CompraAlVendedor, type VentaAlVendedor, edadMs, filtrarArbitrajes, normalizar, ventasAlVendedor } from './calculos';
import { RECETAS_ALQUIMIA } from './fabricar';
import { Fiabilidad, NombreObjeto, Precio, duracion, num, partesPrecio, pct } from './formato';
import { supabase } from './datos';
import { CASAS, type Objeto, type VendedorItem } from './tipos';
import Estrella from './Estrella';
import FabricarTodas from './FabricarTodas';
import { DetalleMovil, TarjetaMovil, useEsMovil, useOrden } from './movil';

const POR_PAGINA = 100;

function EntreCasas() {
  const { datos, ahora } = useDatosCtx();
  const { abrirOrden } = useSesion();
  const [margenMin, setMargenMin] = useState(20);
  const [ventasMin, setVentasMin] = useState(2);
  const [soloFiable, setSoloFiable] = useState(true);
  const [pagina, setPagina] = useState(0);

  const todas = useMemo(() => arbitrajesEntreCasas(datos.porCasa, datos.objetos), [datos]);

  const filtradas = useMemo(() => filtrarArbitrajes(todas, margenMin, ventasMin, soloFiable), [todas, margenMin, ventasMin, soloFiable]);
  const movil = useEsMovil();
  const { ordenados: filas, selector } = useOrden(filtradas, [
    { k: 'beneficio', titulo: 'Beneficio estimado', valor: (x: Arbitraje) => x.beneficio },
    { k: 'margen', titulo: 'Margen', valor: (x: Arbitraje) => x.margen },
    { k: 'neto', titulo: 'Neto por unidad', valor: (x: Arbitraje) => x.neto },
    { k: 'unidades', titulo: 'Unidades sugeridas', valor: (x: Arbitraje) => x.unidades },
    { k: 'compra', titulo: 'Precio de compra', valor: (x: Arbitraje) => x.compra, desc: false },
  ], 'beneficio');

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
      {movil && selector}
      {movil ? (
        <div>
          {visibles.map((x) => (
            <TarjetaMovil key={`${x.item}-${x.origen.casa}`}
              titulo={<><Estrella item={x.item} /><a href={`#objeto/${x.item}`} className="enlace-objeto"><NombreObjeto id={x.item} objeto={datos.objetos.get(x.item)} /></a></>}
              cifras={[
                { etiqueta: 'Comprar en → vender en', valor: <span className="texto-cifra">{CASAS[x.origen.casa].nombre} → {CASAS[x.destino.casa].nombre}</span> },
                { etiqueta: 'Margen', valor: pct(x.margen) },
                { etiqueta: 'Beneficio', valor: <Precio v={Math.round(x.beneficio)} /> },
              ]}
              acciones={<button onClick={() => abrirOrden({ item: x.item, casa: x.origen.casa, lado: 'comprar' })}>Crear orden</button>}
              detalle={<DetalleMovil filas={[
                { etiqueta: 'Precio compra', valor: <Precio v={x.compra} /> },
                { etiqueta: 'Venta esperada', valor: <><Precio v={Math.round(x.venta)} />{x.ventaPorMediana ? '*' : ''}</> },
                { etiqueta: 'Neto/u', valor: <Precio v={Math.round(x.neto)} /> },
                { etiqueta: 'Unidades sugeridas', valor: num(x.unidades) },
                { etiqueta: 'Fiabilidad destino', valor: <Fiabilidad r={x.destino} /> },
                { etiqueta: 'Dato de compra', valor: <span className={edadMs(x.origen, ahora) > 3 * 3600000 ? 'neg' : ''}>hace {duracion(edadMs(x.origen, ahora))}</span> },
              ]} />}
            />
          ))}
          {visibles.length === 0 && <p className="muted">No hay oportunidades con estos filtros.</p>}
        </div>
      ) : (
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
                  <td className="izq"><Estrella item={x.item} /><NombreObjeto id={x.item} objeto={datos.objetos.get(x.item)} /></td>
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
      )}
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
  const filtradas = useMemo(() => ventasAlVendedor(datos.resumen, datos.objetos, minPlata * 100).slice(0, 300), [datos, minPlata]);
  const movil = useEsMovil();
  const { ordenados: filas, selector } = useOrden(filtradas, [
    { k: 'total', titulo: 'Beneficio total', valor: (x: VentaAlVendedor) => x.beneficioTotal },
    { k: 'unidad', titulo: 'Beneficio por unidad', valor: (x: VentaAlVendedor) => x.beneficioUnidad },
    { k: 'unidades', titulo: 'Unidades', valor: (x: VentaAlVendedor) => x.unidades },
    { k: 'precio', titulo: 'Precio de subasta', valor: (x: VentaAlVendedor) => x.precioSubasta, desc: false },
  ], 'total');
  return (
    <div>
      <div className="nota"><b>Compra solo mientras el precio de subasta siga por debajo de lo que paga el vendedor.</b></div>
      <div className="filtros">
        <label>Beneficio total mínimo (plata)
          <input type="number" min={0} value={minPlata} onChange={(e) => setMinPlata(Number(e.target.value) || 0)} />
        </label>
      </div>
      <div className="pie-tabla"><span>{num(filas.length)} oportunidades (máx. 300)</span></div>
      {movil && selector}
      {movil ? (
        <div>
          {filas.map((x) => (
            <TarjetaMovil key={`${x.r.casa}-${x.r.item}`}
              titulo={<><Estrella item={x.r.item} /><a href={`#objeto/${x.r.item}`} className="enlace-objeto"><NombreObjeto id={x.r.item} objeto={datos.objetos.get(x.r.item)} /></a></>}
              cifras={[
                { etiqueta: 'Precio subasta', valor: <Precio v={x.precioSubasta} /> },
                { etiqueta: 'Paga el vendedor', valor: <Precio v={x.paga} /> },
                { etiqueta: 'Beneficio total', valor: <Precio v={Math.round(x.beneficioTotal)} /> },
              ]}
              acciones={<button onClick={() => abrirOrden({ item: x.r.item, casa: x.r.casa, lado: 'comprar', precio: x.paga - 1 })}>Crear orden</button>}
              detalle={<DetalleMovil filas={[
                { etiqueta: 'Casa', valor: CASAS[x.r.casa].nombre },
                { etiqueta: 'Beneficio/u', valor: <Precio v={x.beneficioUnidad} /> },
                { etiqueta: 'Unidades', valor: num(x.unidades) },
                { etiqueta: 'Edad del dato', valor: <span className={edadMs(x.r, ahora) > 3 * 3600000 ? 'neg' : ''}>{duracion(edadMs(x.r, ahora))}</span> },
              ]} />}
            />
          ))}
          {filas.length === 0 && <p className="muted">No hay oportunidades con este filtro.</p>}
        </div>
      ) : (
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
                  <td className="izq"><Estrella item={x.r.item} /><NombreObjeto id={x.r.item} objeto={datos.objetos.get(x.r.item)} /></td>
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
      )}
    </div>
  );
}

interface BorradorVendedor {
  item: number;
  precio: number;
  limitado: boolean;
  nota: string;
}

function FormVendedor({ ini, onCerrar, onGuardado }: { ini: BorradorVendedor; onCerrar: () => void; onGuardado: () => void }) {
  const { datos } = useDatosCtx();
  const { sesion } = useSesion();
  const p0 = partesPrecio(ini.precio);
  const [oro, setOro] = useState(String(p0.o));
  const [plata, setPlata] = useState(String(p0.p));
  const [cobre, setCobre] = useState(String(p0.c));
  const [limitado, setLimitado] = useState(ini.limitado);
  const [nota, setNota] = useState(ini.nota);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const precio = (Number(oro) || 0) * 10000 + (Number(plata) || 0) * 100 + (Number(cobre) || 0);
  const guardar = async () => {
    if (!sesion) return;
    setError(null);
    setGuardando(true);
    const r = await supabase.from('vendedor_item').upsert(
      { item: ini.item, precio, limitado, nota: nota.trim() || null, usuario: sesion.user.id },
      { onConflict: 'item' },
    );
    setGuardando(false);
    if (r.error) setError(r.error.message);
    else onGuardado();
  };
  return (
    <div className="fondo-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="modal" role="dialog" aria-label="Objeto que vende un vendedor">
        <h2>Lo vende un vendedor</h2>
        <p><NombreObjeto id={ini.item} objeto={datos.objetos.get(ini.item)} /></p>
        <div className="campo">
          Precio al que lo vende el vendedor (por unidad)
          <div className="precio-input">
            <input type="number" min={0} aria-label="Oro" value={oro} onChange={(e) => setOro(e.target.value)} /><span className="oro">oro</span>
            <input type="number" min={0} max={99} aria-label="Plata" value={plata} onChange={(e) => setPlata(e.target.value)} /><span className="plata">plata</span>
            <input type="number" min={0} max={99} aria-label="Cobre" value={cobre} onChange={(e) => setCobre(e.target.value)} /><span className="cobre">cobre</span>
          </div>
        </div>
        <label className="campo check">
          <input type="checkbox" checked={limitado} onChange={(e) => setLimitado(e.target.checked)} /> Existencias limitadas
        </label>
        <label className="campo">Nota (opcional)
          <input type="text" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} />
        </label>
        {error && <div className="error">No se pudo guardar: {error}</div>}
        <div className="modal-pie">
          <button onClick={onCerrar}>Cancelar</button>
          <button className="primario" disabled={guardando || precio <= 0 || !sesion} onClick={guardar}>{guardando ? 'Guardando...' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  );
}

function ComprarAlVendedor() {
  const { datos } = useDatosCtx();
  const { abrirOrden } = useSesion();
  const { ahora } = useDatosCtx();
  const [soloFiable, setSoloFiable] = useState(true);
  const [candidatos, setCandidatos] = useState(false);
  const [items, setItems] = useState<Map<number, VendedorItem>>(datos.vendedorItems);
  const [busca, setBusca] = useState('');
  const [form, setForm] = useState<BorradorVendedor | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recargarItems = async () => {
    const r = await supabase.from('vendedor_item').select('*');
    if (r.error) setError(r.error.message);
    else setItems(new Map((r.data as VendedorItem[]).map((v) => [v.item, v])));
  };
  const quitar = async (item: number) => {
    setError(null);
    const r = await supabase.from('vendedor_item').delete().eq('item', item);
    if (r.error) setError(r.error.message);
    else await recargarItems();
  };

  const confirmados = useMemo(() => {
    const m = new Map<number, { precio: number; limitado: boolean }>();
    for (const [id, p] of Object.entries(RECETAS_ALQUIMIA.vendedor)) m.set(Number(id), { precio: p, limitado: false });
    for (const v of items.values()) m.set(v.item, { precio: v.precio, limitado: v.limitado });
    return m;
  }, [items]);
  const filtradas = useMemo(
    () => comprasAlVendedor(datos.resumen, datos.objetos, soloFiable, confirmados, candidatos).slice(0, 300),
    [datos, soloFiable, confirmados, candidatos],
  );
  const movil = useEsMovil();
  const { ordenados: filas, selector } = useOrden(filtradas, [
    { k: 'oroDia', titulo: 'Oro/día', valor: (x: CompraAlVendedor) => x.oroDia },
    { k: 'margen', titulo: 'Margen', valor: (x: CompraAlVendedor) => x.margen },
    { k: 'neto', titulo: 'Neto por unidad', valor: (x: CompraAlVendedor) => x.neto },
    { k: 'ventas', titulo: 'Ventas/día', valor: (x: CompraAlVendedor) => x.ventasDia },
  ], 'oroDia');
  const encontrados = useMemo(() => {
    const q = normalizar(busca.trim());
    if (q.length < 2) return [];
    const out: Objeto[] = [];
    for (const o of datos.objetos.values()) {
      if (String(o.id) === q || (o.nombre && normalizar(o.nombre).includes(q))) {
        out.push(o);
        if (out.length >= 8) break;
      }
    }
    return out;
  }, [busca, datos]);

  const abrirForm = (item: number) => {
    const o = datos.objetos.get(item);
    const v = items.get(item);
    setForm({ item, precio: v?.precio ?? (o?.compra && o.compra > 1 ? o.compra : 0), limitado: v?.limitado ?? false, nota: v?.nota ?? '' });
  };

  return (
    <div>
      <div className="nota">
        Solo se muestran objetos <b>confirmados</b> como vendidos por un vendedor (los añadidos a mano y los de las recetas de alquimia), con su precio real.
      </div>
      <div className="filtros">
        <label>Añadir objeto que vende un vendedor
          <input type="search" value={busca} placeholder="Nombre o id" onChange={(e) => setBusca(e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={soloFiable} onChange={(e) => setSoloFiable(e.target.checked)} />
          Solo fiabilidad media o alta
        </label>
        <label className="check">
          <input type="checkbox" checked={candidatos} onChange={(e) => setCandidatos(e.target.checked)} />
          Ver candidatos sin confirmar
        </label>
      </div>
      {encontrados.length > 0 && (
        <div className="tarjeta">
          {encontrados.map((o) => (
            <div key={o.id} style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 4 }}>
              <NombreObjeto id={o.id} objeto={o} />
              <span className="muted">#{o.id}</span>
              <button onClick={() => { abrirForm(o.id); setBusca(''); }}>Elegir</button>
            </div>
          ))}
        </div>
      )}
      {candidatos && (
        <div className="avisos" role="alert">
          <b>Ojo: Blizzard da un precio de vendedor para casi todos los objetos, aunque ningún vendedor los venda. Comprueba en el juego que un vendedor lo vende de verdad (y si tiene existencias limitadas) antes de fiarte.</b>
        </div>
      )}
      {error && <div className="error" role="alert">{error}</div>}
      <div className="pie-tabla"><span>{num(filas.length)} oportunidades (máx. 300)</span></div>
      {movil && selector}
      {movil ? (
        <div>
          {filas.map((x) => (
            <TarjetaMovil key={`${x.r.casa}-${x.r.item}`}
              titulo={<>
                <Estrella item={x.r.item} /><a href={`#objeto/${x.r.item}`} className="enlace-objeto"><NombreObjeto id={x.r.item} objeto={datos.objetos.get(x.r.item)} /></a>
                {x.confirmado ? <span className="verde"> · confirmado</span> : <span className="ambar"> · sin confirmar</span>}
                {x.limitado && <span className="ambar"> · limitado</span>}
              </>}
              cifras={[
                { etiqueta: 'Cuesta al vendedor', valor: <Precio v={x.compra} /> },
                { etiqueta: 'Margen', valor: pct(x.margen) },
                { etiqueta: 'Oro/día', valor: <Precio v={Math.round(x.oroDia)} /> },
              ]}
              acciones={<>
                {x.confirmado
                  ? items.has(x.r.item) && <button className="peligro" onClick={() => void quitar(x.r.item)}>Quitar</button>
                  : <button onClick={() => abrirForm(x.r.item)}>Lo vende un vendedor</button>}
                <button onClick={() => abrirOrden({ item: x.r.item, casa: x.r.casa, lado: 'vender', precio: Math.round(x.ventaMedia * 0.9) })}>Crear orden</button>
              </>}
              detalle={<DetalleMovil filas={[
                { etiqueta: 'Casa', valor: CASAS[x.r.casa].nombre },
                { etiqueta: 'Se vende a (medio)', valor: <Precio v={Math.round(x.ventaMedia)} /> },
                { etiqueta: 'Precio mín ahora', valor: <Precio v={x.r.precio_min} /> },
                { etiqueta: 'Neto/u', valor: <Precio v={Math.round(x.neto)} /> },
                { etiqueta: 'Ventas/día', valor: num(x.ventasDia, 1) },
                { etiqueta: 'Unidades sugeridas', valor: num(x.unidades) },
                { etiqueta: 'Edad del dato', valor: duracion(edadMs(x.r, ahora)) },
              ]} />}
            />
          ))}
          {filas.length === 0 && <p className="muted">No hay oportunidades con estos filtros.</p>}
        </div>
      ) : (
      <div className="tabla-caja">
        <table className="sinclic">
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
              <th>Vendedor</th>
              <th>Orden</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((x) => (
              <tr key={`${x.r.casa}-${x.r.item}`}>
                <td className="izq">
                  <Estrella item={x.r.item} /><NombreObjeto id={x.r.item} objeto={datos.objetos.get(x.r.item)} />
                  {x.confirmado ? <span className="verde" title="Confirmado: un vendedor lo vende."> · confirmado</span> : <span className="ambar" title="Solo el precio de Blizzard: no se sabe si lo vende alguien."> · sin confirmar</span>}
                  {x.limitado && <span className="ambar"> · existencias limitadas</span>}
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
                <td>
                  {x.confirmado
                    ? items.has(x.r.item) && <button className="peligro" onClick={() => void quitar(x.r.item)}>Quitar</button>
                    : <button onClick={() => abrirForm(x.r.item)}>Lo vende un vendedor</button>}
                </td>
                <td><button onClick={() => abrirOrden({ item: x.r.item, casa: x.r.casa, lado: 'vender', precio: Math.round(x.ventaMedia * 0.9) })}>Crear orden</button></td>
              </tr>
            ))}
            {filas.length === 0 && <tr><td colSpan={12} className="izq muted">No hay oportunidades con estos filtros.</td></tr>}
          </tbody>
        </table>
      </div>
      )}
      {form && <FormVendedor ini={form} onCerrar={() => setForm(null)} onGuardado={() => { setForm(null); void recargarItems(); }} />}
    </div>
  );
}

const SUBS = [['casas', 'Entre casas'], ['vender', 'Vender al vendedor'], ['comprar', 'Comprar al vendedor'], ['fabricar', 'Fabricar (todas las profesiones)']] as const;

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
      {sub === 'fabricar' && <FabricarTodas />}
    </section>
  );
}
