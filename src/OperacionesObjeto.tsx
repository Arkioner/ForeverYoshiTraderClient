import { Fragment, useEffect, useMemo, useState } from 'react';
import { useDatosCtx, useSesion } from './contexto';
import { supabase } from './datos';
import { costesSinCompra } from './costeSinCompra';
import { gananciaVenderAhora, operacionesPorObjeto, ultimasOperaciones, type OperacionesObjeto as Ops } from './misOperaciones';
import { Precio, horaMadrid, num, pct } from './formato';
import { CASAS, CASA_IDS, type Buzon, type CasaId, type Resumen, type TipoBuzon } from './tipos';
import { T, tr, trx } from './i18n';

const NOMBRE_TIPO: Partial<Record<TipoBuzon, string>> = {
  vendida: T('Venta'), comprada: T('Compra'), vendedor_venta: T('Venta al vendedor'), vendedor_compra: T('Compra al vendedor'),
  caducada: T('Caducada'), cancelada: T('Cancelada'),
};
const COMPRAS = new Set<TipoBuzon>(['comprada', 'vendedor_compra']);

const comilla = (s: string) => `"${s.replace(/[\\"]/g, '\\$&')}"`;

/** Tarjeta "Tus operaciones con este objeto": lo que has comprado y vendido de él y cómo te ha ido. */
export default function OperacionesObjeto({ id, filas }: { id: number; filas: Partial<Record<CasaId, Resumen | undefined>> }) {
  const { datos, ahora } = useDatosCtx();
  const { sesion } = useSesion();
  const uid = sesion?.user.id;
  const obj = datos.objetos.get(id);
  const nombres = [obj?.nombre, obj?.nombre_en].filter((n): n is string => !!n);
  const claveNombres = nombres.join('|');
  // undefined = cargando, null = no disponible
  const [buzon, setBuzon] = useState<Buzon[] | null | undefined>(undefined);

  useEffect(() => {
    setBuzon(undefined);
    if (!uid) return;
    let vivo = true;
    // consulta propia filtrada por objeto (por id, y por nombre para las filas sin id): historial completo, sin el límite de la carga general
    const filtro = [`item.eq.${id}`, ...(nombres.length ? [`nombre.in.(${nombres.map(comilla).join(',')})`] : [])].join(',');
    void supabase.from('buzon').select('*').or(filtro).order('t', { ascending: false }).limit(5000).then((r) => {
      if (!vivo) return;
      setBuzon(r.error ? null : ((r.data ?? []) as Buzon[]));
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, uid, claveNombres]);

  const ops = useMemo<Ops | null>(() => {
    if (!buzon) return null;
    const costeSinCompra = costesSinCompra(buzon, datos, ahora, null);
    return operacionesPorObjeto(buzon, { ahoraMs: ahora, periodo: 'todo', pj: null, costeSinCompra, apilable: (i) => datos.objetos.get(i)?.apilable ?? null }).find((o) => o.item === id) ?? null;
  }, [buzon, datos, ahora, id]);
  const recientes = useMemo(() => (buzon ? ultimasOperaciones(buzon.filter((f) => f.item === id || f.item === null), 20) : []), [buzon, id]);

  if (!uid || buzon === null) return null;
  if (buzon === undefined) return <div className="tarjeta"><h3>{tr('Tus operaciones con este objeto')}</h3><div className="cargando">{tr('Cargando...')}</div></div>;
  if (!ops) {
    return <div className="tarjeta"><p className="muted">{tr('Aún no has comprado ni vendido este objeto.')}</p></div>;
  }

  const comprasUd = ops.compradasUd + ops.vendedorCompradasUd;
  const fecha = (t: string) => horaMadrid.format(new Date(t));
  const ben = ops.beneficio;
  const fiable = !ops.cantidadDudosa;
  return (
    <div className="tarjeta operaciones-objeto">
      <h3>{tr('Tus operaciones con este objeto')}</h3>
      <div className="resumen-operaciones">
        {comprasUd > 0 && <p>{trx('Has comprado {n} a {precio} de media.', { n: <b>{num(comprasUd)}</b>, precio: <Precio v={ops.costeMedio === null ? null : Math.round(ops.costeMedio)} /> })}</p>}
        {ops.unidadesVendidas > 0 && ops.precioMedioVentaBruto !== null && (
          <p>{trx('Has vendido {n} a {precio} de media (neto {neto}).', { n: <b>{num(ops.vendidasUd)}</b>, precio: <Precio v={Math.round(ops.precioMedioVentaBruto)} />, neto: <Precio v={Math.round(ops.precioMedioVentaNeto ?? 0)} /> })}
            {ops.cantidadDudosa && <span className="ambar" title={tr('Solo hay ventas antiguas de este objeto guardadas como 1 unidad aunque fueran más (antes del addon 0.10.22): las cifras no son fiables.')}> ⚠</span>}</p>
        )}
        {ops.vendedorVendidasUd > 0 && <p>{trx('Y {n} vendidos al vendedor por {oro}.', { n: <b>{num(ops.vendedorVendidasUd)}</b>, oro: <Precio v={ops.vendedorIngresado} /> })}</p>}
        {ben !== null && fiable && (
          <p>{trx('Beneficio ya consolidado: {b}{m}.', { b: <b className={ben >= 0 ? 'pos' : 'neg'}>{ben >= 0 ? '+' : ''}<Precio v={ben} /></b>, m: ops.margen === null ? '' : ` (${ops.margen >= 0 ? '+' : ''}${pct(ops.margen)})` })}</p>
        )}
        {ops.unidadesSinCoste > 0 && <p className="muted">{tr('{n} de lo vendido no lo compraste y no se conoce su coste: no cuentan en el beneficio.', { n: num(ops.unidadesSinCoste) })}</p>}
        {ops.unidadesExceso > 0 && ops.unidadesSinCoste === 0 && <p className="muted">{tr('{n} de lo vendido no lo compraste (fabricado o botín): se valoran por el coste de fabricarlo o a 0.', { n: num(ops.unidadesExceso) })}</p>}
        {ops.sinVenderUd > 0 && (
          <p>{trx('Te quedan ~{n} sin vender, que te costaron {coste}.', { n: <b>{num(ops.sinVenderUd)}</b>, coste: <Precio v={Math.round(ops.costeInmovilizado)} /> })}
            <span className="muted"> {tr('(según tus compras: puede que ya los hayas gastado, por ejemplo fabricando)')}{ops.sinVenderIncierto ? ` ${tr('Hay ventas antiguas sin cantidad fiable: puede que queden menos.')}` : ''}</span></p>
        )}
        {ops.perdidas > 0 && <p className="muted">{trx('Subastas caducadas o canceladas: {n}, depósitos perdidos {d}.', { n: num(ops.perdidas), d: <Precio v={ops.depositosPerdidos} /> })}{ops.sinDeposito > 0 ? ` ${tr('({n} sin depósito conocido)', { n: ops.sinDeposito })}` : ''}</p>}
        {comprasUd === 0 && ops.unidadesVendidas === 0 && ops.perdidas === 0 && <p className="muted">{tr('Aún no has comprado ni vendido este objeto.')}</p>}
      </div>

      {ops.costeMedio !== null && CASA_IDS.some((c) => filas[c]?.precio_min) && (
        <div className="comparacion-mercado">
          <b>{tr('Frente al mercado ahora')}</b>
          {CASA_IDS.map((c) => {
            const p = filas[c]?.precio_min;
            if (!p) return null;
            const g = gananciaVenderAhora(p, CASAS[c].comision, ops.costeMedio!);
            return (
              <p key={c}>{trx(g >= 0 ? T('Vendiéndolo ahora en {casa} (mín. {precio}) ganarías {g} por unidad tras comisión.') : T('Vendiéndolo ahora en {casa} (mín. {precio}) perderías {g} por unidad tras comisión.'), { casa: CASAS[c].nombre, precio: <Precio v={p} />, g: <b className={g >= 0 ? 'pos' : 'neg'}><Precio v={Math.round(Math.abs(g))} /></b> })}</p>
            );
          })}
        </div>
      )}

      <dl className="metricas">
        <dt>{tr('Compras en subasta')}</dt><dd>{ops.compradasUd > 0 ? <>{num(ops.compradasUd)} · <Precio v={ops.gastado} /></> : '-'}</dd>
        {CASA_IDS.map((c) => ops.compradasPorCasa[c].unidades > 0 && <Fragment key={c}><dt className="sub">{tr('en {casa}', { casa: CASAS[c].nombre })}</dt><dd>{num(ops.compradasPorCasa[c].unidades)} · <Precio v={Math.round(ops.compradasPorCasa[c].dinero / ops.compradasPorCasa[c].unidades)} /> {tr('c/u')}</dd></Fragment>)}
        {ops.vendedorCompradasUd > 0 && <><dt>{tr('Compras al vendedor')}</dt><dd>{num(ops.vendedorCompradasUd)} · <Precio v={ops.vendedorGastado} /></dd></>}
        <dt>{tr('Ventas en subasta')}</dt><dd>{ops.vendidasUd > 0 ? <>{num(ops.vendidasUd)} · <Precio v={ops.ingresado} /> {tr('neto')}</> : '-'}</dd>
        {ops.vendidasUd > 0 && <><dt className="sub">{tr('Comisiones pagadas')}</dt><dd><Precio v={ops.comision} /></dd></>}
        {CASA_IDS.map((c) => ops.vendidasPorCasa[c].unidades > 0 && <Fragment key={c}><dt className="sub">{tr('en {casa}', { casa: CASAS[c].nombre })}</dt><dd>{num(ops.vendidasPorCasa[c].unidades)} · <Precio v={Math.round(ops.vendidasPorCasa[c].dinero / ops.vendidasPorCasa[c].unidades)} /> {tr('c/u neto')}</dd></Fragment>)}
        <dt>{tr('Depósitos perdidos')}</dt><dd><Precio v={ops.depositosPerdidos} /></dd>
        <dt>{tr('Última compra')}</dt><dd>{ops.ultimaCompra ? <>{fecha(ops.ultimaCompra.t)} · <Precio v={Math.round(ops.ultimaCompra.precioUd)} /></> : '-'}</dd>
        <dt>{tr('Última venta')}</dt><dd>{ops.ultimaVenta ? <>{fecha(ops.ultimaVenta.t)} · <Precio v={Math.round(ops.ultimaVenta.precioUd)} /></> : '-'}</dd>
      </dl>

      {recientes.length > 0 && (
        <details className="vered-motivos">
          <summary>{tr('Últimas operaciones ({n})', { n: recientes.length })}</summary>
          <div className="tabla-caja">
            <table className="sinclic">
              <thead><tr><th className="izq">{tr('Fecha')}</th><th className="izq">{tr('Tipo')}</th><th className="izq">{tr('Personaje')}</th><th className="izq">{tr('Casa')}</th><th>{tr('Unidades')}</th><th>{tr('Precio/ud')}</th><th>{tr('Total')}</th></tr></thead>
              <tbody>
                {recientes.map((f) => {
                  const perdida = f.tipo === 'caducada' || f.tipo === 'cancelada';
                  return (
                    <tr key={f.id}>
                      <td className="izq">{fecha(f.t)}</td>
                      <td className="izq">{tr(NOMBRE_TIPO[f.tipo] ?? f.tipo)}</td>
                      <td className="izq">{f.pj}</td>
                      <td className="izq">{f.casa ? CASAS[f.casa].nombre : '-'}</td>
                      <td>{num(f.n)}</td>
                      <td>{!perdida && f.n > 0 ? <Precio v={Math.round(f.dinero / f.n)} /> : '-'}</td>
                      <td>{perdida ? (f.deposito !== null ? <span className="neg">-<Precio v={f.deposito} /> <span className="muted">{tr('depósito')}</span></span> : '-') : <span className={COMPRAS.has(f.tipo) ? 'neg' : 'pos'}>{COMPRAS.has(f.tipo) ? '-' : ''}<Precio v={f.dinero} /></span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
