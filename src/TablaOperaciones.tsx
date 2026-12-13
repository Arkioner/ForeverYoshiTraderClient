import { useMemo } from 'react';
import type { Datos } from './datos';
import { coincideObjeto } from './buscarObjeto';
import { NombreObjeto, Precio, nombreObjeto, num, pct } from './formato';
import { horaMadrid } from './formato';
import { DetalleMovil, SelectorOrden, TarjetaMovil, ThOrden, ordenarPor, useEsMovil, useEstadoOrden } from './movil';
import { T, tr } from './i18n';
import { fuentesSinCompra, recetasFabricacion } from './costeSinCompra';
import { operacionesPorObjeto, totalOperaciones, type OperacionesObjeto } from './misOperaciones';
import type { Periodo } from './balance';
import type { Buzon } from './tipos';

interface Col {
  k: string;
  titulo: string;
  izq?: boolean;
  tip?: string;
  valor: (f: OperacionesObjeto, nombre: string) => number | string | null;
}

const COLS: Col[] = [
  { k: 'objeto', titulo: T('Objeto'), izq: true, valor: (_f, n) => n.toLowerCase() },
  { k: 'compradas', titulo: T('Compradas'), tip: T('Unidades compradas (subasta y vendedor) en el periodo'), valor: (f) => f.compradasUd + f.vendedorCompradasUd },
  { k: 'pcompra', titulo: T('Compra media'), tip: T('Precio medio por unidad de tus compras del periodo'), valor: (f) => (f.compradasUd + f.vendedorCompradasUd > 0 ? (f.gastado + f.vendedorGastado) / (f.compradasUd + f.vendedorCompradasUd) : null) },
  { k: 'vendidas', titulo: T('Vendidas'), tip: T('Unidades vendidas (subasta y vendedor) en el periodo'), valor: (f) => f.unidadesVendidas },
  { k: 'pventa', titulo: T('Venta media (neto)'), tip: T('Precio medio por unidad de tus ventas en subasta, ya sin comisión'), valor: (f) => f.precioMedioVentaNeto },
  { k: 'beneficio', titulo: T('Beneficio consolidado'), tip: T('Solo de lo ya vendido: ingresado - coste medio de tus compras x unidades vendidas - depósitos perdidos'), valor: (f) => f.beneficio },
  { k: 'margen', titulo: T('Margen'), tip: T('Beneficio / (coste de lo vendido + depósitos perdidos)'), valor: (f) => f.margen },
  { k: 'usadas', titulo: T('Usadas en fabricar'), tip: T('Unidades de este material que se fueron en fabricar productos que ya vendiste sin comprarlos (según su receta). No cuentan como sin vender ni como coste inmovilizado; su coste va en el beneficio del producto'), valor: (f) => f.usadasFabricarUd },
  { k: 'sinvender', titulo: T('Sin vender'), tip: T('Compradas menos vendidas y menos usadas en fabricar, en todo tu historial: estimación'), valor: (f) => f.sinVenderUd },
  { k: 'inmovilizado', titulo: T('Coste inmovilizado'), tip: T('Lo sin vender a tu coste medio de compra'), valor: (f) => f.costeInmovilizado },
  { k: 'ultima', titulo: T('Última operación'), valor: (f) => f.ultimaOperacion },
];

function Ben({ v }: { v: number | null }) {
  if (v === null) return <span className="muted">-</span>;
  return <span className={v >= 0 ? 'pos' : 'neg'}><Precio v={v} /></span>;
}

export default function TablaOperaciones({ buzon, datos, ahora, periodo, pj, buscar = '' }: { buzon: Buzon[]; datos: Datos | null; ahora: number; periodo: Periodo; pj: string | null; buscar?: string }) {
  const movil = useEsMovil();
  const orden = useEstadoOrden(COLS.map((c) => ({ k: c.k, desc: c.k === 'objeto' ? false : undefined })), 'beneficio');

  const todas = useMemo(() => {
    const fuente = fuentesSinCompra(buzon, datos, ahora, pj);
    const costeSinCompra = (i: number) => { const f = fuente(i); return f && f.costeUnidad !== null && f.origen !== 'desconocido' ? f.costeUnidad : null; };
    return operacionesPorObjeto(buzon, { ahoraMs: ahora, periodo, pj, costeSinCompra, recetaSinCompra: recetasFabricacion(fuente), apilable: (id) => datos?.objetos.get(id)?.apilable ?? null });
  }, [buzon, datos, ahora, periodo, pj]);
  const nombreDe = (f: OperacionesObjeto) => nombreObjeto(f.item, datos?.objetos.get(f.item));
  const vistas = useMemo(() => todas.filter((f) => coincideObjeto(buscar, f.item, f.nombre, datos)), [todas, buscar, datos]);
  const total = useMemo(() => totalOperaciones(vistas), [vistas]);
  const filas = useMemo(() => {
    const c = COLS.find((x) => x.k === orden.k) ?? COLS[5];
    return ordenarPor(vistas, (f) => c.valor(f, nombreDe(f)), orden.desc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vistas, orden.k, orden.desc, datos]);

  const abrir = (f: OperacionesObjeto) => { window.location.hash = `#objeto/${f.item}`; };
  const objeto = (f: OperacionesObjeto) => (
    <>
      {f.cantidadDudosa && <span className="ambar" role="img" aria-label={tr('Aviso')} title={tr('Revísalo con ojo: solo hay ventas antiguas de este objeto y se guardaron como 1 unidad aunque fueran más (antes del addon 0.10.22). Las cifras salen de esos datos y no cuentan en el total; se arreglará en cuanto vuelvas a vender.')}>⚠ </span>}
      <a href={`#objeto/${f.item}`} className="enlace-objeto" onClick={(e) => e.stopPropagation()}><NombreObjeto id={f.item} objeto={datos?.objetos.get(f.item)} /></a>
    </>
  );
  const compradas = (f: OperacionesObjeto) => f.compradasUd + f.vendedorCompradasUd;
  const pCompra = (f: OperacionesObjeto) => (compradas(f) > 0 ? (f.gastado + f.vendedorGastado) / compradas(f) : null);
  const vendidas = (f: OperacionesObjeto) => (f.cantidadDudosa
    ? <span className="ambar" title={tr('Algunas ventas se guardaron como 1 unidad aunque fueran más: hasta el addon 0.10.22 el correo de venta no traía la cantidad. Las unidades, la inversión y la ganancia de este objeto no son fiables y no cuentan en el total; las ventas nuevas ya llegan bien.')}>{num(f.unidadesVendidas)}?</span>
    : f.ventasDudosas > 0
      ? <span title={tr('Sin contar {n} ventas antiguas guardadas como 1 unidad: hasta el addon 0.10.22 el correo de venta no traía la cantidad.', { n: f.ventasDudosas })}>{num(f.unidadesVendidas)}*</span>
      : num(f.unidadesVendidas));
  const margen = (f: OperacionesObjeto) => (f.margen === null ? <span className="muted">-</span> : <span className={f.margen >= 0 ? 'pos' : 'neg'}>{pct(f.margen)}</span>);
  const sinCoste = (f: OperacionesObjeto) => (f.unidadesSinCoste > 0
    ? <span className="muted" title={tr('{n} unidades vendidas sin haberlas comprado y sin coste conocido: no cuentan en el beneficio.', { n: f.unidadesSinCoste })}> +{num(f.unidadesSinCoste)}?</span>
    : null);
  const sinVender = (f: OperacionesObjeto) => (f.sinVenderUd > 0
    ? <span title={f.sinVenderIncierto ? tr('Hay ventas antiguas sin cantidad fiable: puede haber menos sin vender.') : undefined}>{num(f.sinVenderUd)}{f.sinVenderIncierto ? '?' : ''}</span>
    : <span className="muted">-</span>);
  const usadas = (f: OperacionesObjeto) => (f.fabricaciones.length > 0 && f.usadasFabricarUd > 0
    ? <span title={f.fabricaciones.map((u) => `${tr('{n} en fabricar {producto}', { n: num(Math.round(u.usadas * 100) / 100), producto: u.nombre || nombreObjeto(u.producto, datos?.objetos.get(u.producto)) })}`).join('\n')}>{num(Math.round(f.usadasFabricarUd * 100) / 100)}</span>
    : <span className="muted">-</span>);
  const ultima = (f: OperacionesObjeto) => horaMadrid.format(new Date(f.ultimaOperacion));

  return (
    <div className="ganancia-objeto">
      <h3>{tr('Mis operaciones por objeto')}</h3>
      <p className="muted nota-balance">
        {tr('Cruza lo que compraste y lo que vendiste de cada objeto: a cuánto de media, el beneficio ya consolidado (solo de las unidades vendidas: ingresado - coste medio de tus compras x unidades vendidas - depósitos perdidos) y lo que te queda sin vender, que es una estimación (compradas - vendidas - usadas en fabricar). Si vendiste más de lo que compraste, el resto se valora como fabricado (con su receta: tus compras de cada material y, si no lo compraste, el precio más barato de ahora) o botín cuando se puede y, si no, queda fuera del beneficio (?); los materiales que compraste y se gastaron en esas fabricaciones salen en Usadas en fabricar y no cuentan como sin vender. El coste medio y lo sin vender usan todo tu historial; el resto, el periodo elegido. La tabla Ganancia por objeto valora además lo fabricado o de botín y solo mira las ventas; esta tabla parte de tus compras reales.')}
      </p>
      {vistas.length === 0 ? <p className="muted">{buscar.trim() ? tr('Ningún objeto con ese nombre en este periodo.') : tr('No hay compras ni ventas en este periodo.')}</p> : (
        <>
          <p>
            {tr('Gastado:')} <b><Precio v={total.gastado} /></b>
            {' · '}{tr('Ingresado:')} <b><Precio v={total.ingresado} /></b>
            {' · '}{tr('Beneficio consolidado:')} <b><Ben v={total.beneficio} /></b>
            {' · '}{tr('Margen:')} <b>{total.margen === null ? '-' : pct(total.margen)}</b>
            {' · '}{tr('Coste inmovilizado:')} <b><Precio v={total.costeInmovilizado} /></b>
            {total.excluidos > 0 && <span className="muted"> {tr('({n} objetos sin coste o cantidad fiable no cuentan en el beneficio)', { n: total.excluidos })}</span>}
          </p>
          {movil ? (
            <div>
              <SelectorOrden opciones={COLS} k={orden.k} desc={orden.desc} onCambio={orden.elegir} onDir={orden.alternar} />
              {filas.map((f) => (
                <TarjetaMovil key={f.item}
                  titulo={objeto(f)}
                  cifras={[
                    { etiqueta: tr('Beneficio consolidado'), valor: <Ben v={f.beneficio} /> },
                    { etiqueta: tr('Margen'), valor: margen(f) },
                    { etiqueta: tr('Sin vender'), valor: sinVender(f) },
                  ]}
                  detalle={<DetalleMovil filas={[
                    { etiqueta: tr('Compradas'), valor: num(compradas(f)) },
                    { etiqueta: tr('Compra media'), valor: <Precio v={pCompra(f)} /> },
                    { etiqueta: tr('Vendidas'), valor: <>{vendidas(f)}{sinCoste(f)}</> },
                    { etiqueta: tr('Venta media (neto)'), valor: <Precio v={f.precioMedioVentaNeto === null ? null : Math.round(f.precioMedioVentaNeto)} /> },
                    { etiqueta: tr('Usadas en fabricar'), valor: usadas(f) },
                    { etiqueta: tr('Coste inmovilizado'), valor: <Precio v={f.costeInmovilizado} /> },
                    { etiqueta: tr('Última operación'), valor: ultima(f) },
                  ]} />}
                  acciones={<a href={`#objeto/${f.item}`}>{tr('Abrir objeto')}</a>}
                />
              ))}
            </div>
          ) : (
            <div className="tabla-caja">
              <table className="sinclic">
                <thead>
                  <tr>
                    {COLS.map((c) => (
                      <ThOrden key={c.k} o={orden} k={c.k} title={c.tip ? tr(c.tip) : undefined} className={c.izq ? 'izq' : ''}>{tr(c.titulo)}</ThOrden>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.item} style={{ cursor: 'pointer' }} onClick={() => abrir(f)}>
                      <td className="izq">{objeto(f)}</td>
                      <td>{compradas(f) > 0 ? num(compradas(f)) : <span className="muted">-</span>}</td>
                      <td><Precio v={pCompra(f) === null ? null : Math.round(pCompra(f)!)} /></td>
                      <td>{f.unidadesVendidas > 0 ? <>{vendidas(f)}{sinCoste(f)}</> : <span className="muted">-</span>}</td>
                      <td><Precio v={f.precioMedioVentaNeto === null ? null : Math.round(f.precioMedioVentaNeto)} /></td>
                      <td><Ben v={f.beneficio} /></td>
                      <td>{margen(f)}</td>
                      <td>{usadas(f)}</td>
                      <td>{sinVender(f)}</td>
                      <td>{f.sinVenderUd > 0 ? <Precio v={f.costeInmovilizado} /> : <span className="muted">-</span>}</td>
                      <td>{ultima(f)}</td>
                    </tr>
                  ))}
                  <tr className="fila-total">
                    <td className="izq"><b>{tr('Total')}</b></td>
                    <td /><td /><td /><td />
                    <td><b><Ben v={total.beneficio} /></b></td>
                    <td><b>{total.margen === null ? '-' : pct(total.margen)}</b></td>
                    <td /><td />
                    <td><b><Precio v={total.costeInmovilizado} /></b></td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
