import { useMemo, useState } from 'react';
import Ayuda from './Ayuda';
import { ocultarPersonaje, type Datos } from './datos';
import { NombreObjeto, Precio, num, pct } from './formato';
import { DetalleMovil, SelectorOrden, TarjetaMovil, ordenarPor, useEsMovil } from './movil';
import { T, nombreObjeto as nombreIdioma, tr, trx } from './i18n';
import Barras from './Barras';
import { balancePorDia, calcularBalance, personajes, type FilaBalance, type Periodo } from './balance';
import type { Buzon } from './tipos';
import { FilaOperacion, type CtxTandas } from './TandasFabricacion';

interface Col {
  k: string;
  titulo: string;
  izq?: boolean;
  tip?: string;
  valor: (f: FilaBalance, nombre: string) => number | string | null;
}

const COLS: Col[] = [
  { k: 'objeto', titulo: T('Objeto'), izq: true, valor: (_f, n) => n.toLowerCase() },
  { k: 'vendidas', titulo: T('Vendidas'), tip: T('Unidades vendidas'), valor: (f) => f.vendidasUd },
  { k: 'ingresado', titulo: T('Ingresado'), tip: T('Lo que llegó por correo de tus ventas (ya sin comisión)'), valor: (f) => f.ingresado },
  { k: 'comision', titulo: T('Comisión'), tip: T('Comisión pagada a la casa en esas ventas (ya descontada de lo ingresado)'), valor: (f) => f.comision },
  { k: 'caducadas', titulo: T('Caducadas / canceladas'), tip: T('Subastas que terminaron sin vender'), valor: (f) => f.perdidas },
  { k: 'deposito', titulo: T('Depósito perdido'), tip: T('Exacto si el addon lo calculó; si no, estimado con el depósito de tus ventas del mismo objeto'), valor: (f) => f.depositoPerdido },
  { k: 'compradas', titulo: T('Compradas'), tip: T('Unidades compradas'), valor: (f) => f.compradasUd },
  { k: 'gastado', titulo: T('Gastado'), valor: (f) => f.gastado },
  { k: 'vendedorVende', titulo: T('Vendido al vendedor'), tip: T('Unidades y oro de lo que vendiste a vendedores (NPC), fuera de las subastas'), valor: (f) => f.vendedorIngresado },
  { k: 'vendedorCompra', titulo: T('Comprado al vendedor'), tip: T('Unidades y oro de lo que compraste a vendedores (NPC), por ejemplo viales'), valor: (f) => f.vendedorGastado },
  { k: 'balance', titulo: T('Balance'), tip: T('Ingresado + vendido al vendedor - gastado - comprado al vendedor - depósito perdido'), valor: (f) => f.balance },
];

const PERIODOS: { k: Periodo; t: string }[] = [{ k: '24h', t: T('24 horas') }, { k: '7', t: T('7 días') }, { k: '30', t: T('30 días') }, { k: 'todo', t: T('Todo') }];

function Balanceo({ v }: { v: number }) {
  return <span className={v >= 0 ? 'pos' : 'neg'}><Precio v={v} /></span>;
}

export default function BalanceBuzon({ ctxTandas, buzon, datos, ahora, error, onRecargar }: { ctxTandas?: CtxTandas | null; buzon: Buzon[] | null; datos: Datos | null; ahora: number; error: string | null; onRecargar: () => void }) {
  const movil = useEsMovil();
  const [periodo, setPeriodo] = useState<Periodo>('30');
  const [pj, setPj] = useState('');
  const [orden, setOrden] = useState({ k: 'balance', desc: true });
  const [ocultando, setOcultando] = useState(false);
  const [errorOcultar, setErrorOcultar] = useState<string | null>(null);
  const [errorOp, setErrorOp] = useState<string | null>(null);
  const pjs = useMemo(() => (buzon ? personajes(buzon) : []), [buzon]);
  const b = useMemo(() => (buzon ? calcularBalance(buzon, ahora, periodo, pjs.length > 1 && pj ? pj : null) : null), [buzon, ahora, periodo, pj, pjs.length]);
  const porDia = useMemo(() => (buzon ? balancePorDia(buzon, ahora, periodo, pjs.length > 1 && pj ? pj : null) : null), [buzon, ahora, periodo, pj, pjs.length]);
  const operaciones = useMemo(() => {
    if (!buzon) return [];
    const desde = periodo === 'todo' ? -Infinity : ahora - (periodo === '24h' ? 1 : Number(periodo)) * 86400000;
    return buzon.filter((f) => (!(pjs.length > 1 && pj) || f.pj === pj) && new Date(f.t).getTime() >= desde)
      .sort((a, b) => new Date(b.t).getTime() - new Date(a.t).getTime()).slice(0, 100);
  }, [buzon, periodo, pj, pjs.length, ahora]);
  const nombreDe = (f: FilaBalance) => (f.item !== null ? nombreIdioma(datos?.objetos.get(f.item)) : null) ?? f.nombre;
  const filas = useMemo(() => {
    if (!b) return [];
    const c = COLS.find((x) => x.k === orden.k) ?? COLS[COLS.length - 1];
    return ordenarPor(b.filas, (f) => c.valor(f, nombreDe(f)), orden.desc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b, orden, datos]);

  const objeto = (f: FilaBalance) => f.item !== null
    ? <a href={`#objeto/${f.item}`} className="enlace-objeto"><NombreObjeto id={f.item} objeto={datos?.objetos.get(f.item)} /></a>
    : <span>{f.nombre}</span>;
  const ocultar = async () => {
    if (!pj) return;
    if (!window.confirm(tr('Vas a ocultar a {pj}: se borran sus datos del balance y de las existencias y no volverá a aparecer, aunque el addon siga subiendo datos suyos. ¿Seguro?', { pj }))) return;
    setOcultando(true);
    setErrorOcultar(null);
    try {
      await ocultarPersonaje(pj);
      setPj('');
      onRecargar();
    } catch (e) {
      setErrorOcultar(e instanceof Error ? e.message : String(e));
    } finally {
      setOcultando(false);
    }
  };
  const clicOrden = (k: string) => setOrden((o) => (o.k === k ? { k, desc: !o.desc } : { k, desc: k !== 'objeto' }));

  return (
    <section className="balance-buzon">
      <h3>{tr('Tu balance (desde el buzón del juego)')}</h3>
      {error && <div className="error" role="alert">{tr('No se pudo leer tu buzón: {error}', { error })}</div>}
      {!buzon && !error && <div className="cargando">{tr('Cargando...')}</div>}
      {buzon && buzon.length === 0 && (
        <div className="nota">
          {tr('Todavía no ha llegado nada de tu buzón. Hace falta: addon 0.10.1 o superior, tu clave personal de la web en config.txt (ORDENES_CLAVE, se crea en Órdenes → "Conectar con el addon"), abrir el buzón en el juego y salir o hacer /reload.')}
        </div>
      )}
      {buzon && b && buzon.length > 0 && (
        <>
          <div className="filtros">
            <label>{tr('Periodo')}
              <select value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
                {PERIODOS.map((p) => <option key={p.k} value={p.k}>{tr(p.t)}</option>)}
              </select>
            </label>
            {pjs.length > 1 && (
              <label>{tr('Personaje')}
                <select value={pj} onChange={(e) => setPj(e.target.value)}>
                  <option value="">{tr('Todos')}</option>
                  {pjs.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
            )}
            {pjs.length > 1 && pj && (
              <button type="button" onClick={ocultar} disabled={ocultando} title={tr('Borra sus datos del balance y de las existencias y no vuelve a aparecer.')}>
                {ocultando ? tr('Ocultando...') : tr('Ocultar personaje')}
              </button>
            )}
          </div>
          {errorOcultar && <div className="error" role="alert">{tr('No se pudo ocultar el personaje: {error}', { error: errorOcultar })}</div>}

          <div className="tarjetas">
            <div className="tarjeta"><div className="muted">{tr('Ingresado por ventas')}</div><div className="valor"><Precio v={b.ingresado} /></div></div>
            <div className="tarjeta"><div className="muted">{tr('Gastado en compras')}</div><div className="valor"><Precio v={b.gastado} /></div></div>
            <div className="tarjeta" title={tr('Lo que cobraste vendiendo a vendedores (NPC); cuenta en el balance.')}><div className="muted">{tr('Vendido al vendedor')}</div><div className="valor"><Precio v={b.vendedorIngresado} /></div></div>
            <div className="tarjeta" title={tr('Lo que pagaste comprando a vendedores (NPC), por ejemplo viales; cuenta en el balance.')}><div className="muted">{tr('Comprado al vendedor')}</div><div className="valor"><Precio v={b.vendedorGastado} /></div></div>
            <div className="tarjeta" title={tr('Informativo: ya está descontada de lo ingresado.')}><div className="muted">{tr('Comisiones pagadas')} <Ayuda t="comision" /></div><div className="valor"><Precio v={b.comisiones} /></div></div>
            <div className="tarjeta"><div className="muted">{tr('Depósitos perdidos')} <Ayuda t="deposito" /></div><div className="valor"><Precio v={b.depositosPerdidos} /></div></div>
            <div className="tarjeta"><div className="muted">{tr('Balance')}</div><div className="valor"><Balanceo v={b.balance} /></div></div>
          </div>
          {porDia && (
            <div className="tarjeta">
              <h3>{tr('Balance por día (hora de Madrid)')}</h3>
              <Barras dias={porDia.dias} valores={porDia.valores} etiqueta={tr('Balance por día (hora de Madrid)')} />
            </div>
          )}
          <p className="muted nota-balance">
            {tr('Balance = ingresado + vendido al vendedor - gastado - comprado al vendedor - depósitos perdidos. Las ventas y compras a vendedores (NPC) no son subastas: no entran en el % vendido. Las comisiones ya vienen descontadas de lo ingresado: se muestran solo como dato, no se restan otra vez.')}{' '}
            {tr('El depósito de las subastas caducadas o canceladas es exacto cuando el addon lo calcula (el 20 % del precio de vendedor × unidades, en Horda). Si no viene calculado, se estima con el depósito por unidad de tus ventas del mismo objeto y casa (o de cualquier casa si no hay).')}
            {b.sinDeposito > 0 && <> <b>{b.sinDeposito === 1 ? tr('{n} subasta sin depósito conocido', { n: num(b.sinDeposito) }) : tr('{n} subastas sin depósito conocido', { n: num(b.sinDeposito) })}</b> {tr('(no cuentan en la cifra).')}</>}
          </p>
          <p>
            {trx('{v} vendidas · {c} caducadas · {x} canceladas', { v: <b>{num(b.vendidas)}</b>, c: <b>{num(b.caducadas)}</b>, x: <b>{num(b.canceladas)}</b> })}
            {' · '}{tr('% vendido:')} <b>{b.tasa === null ? '-' : pct(b.tasa)}</b>
          </p>

          {filas.length === 0 ? <p className="muted">{tr('No hay movimientos en este periodo.')}</p> : movil ? (
            <div>
              <SelectorOrden opciones={COLS} k={orden.k} desc={orden.desc}
                onCambio={(k) => setOrden({ k, desc: k !== 'objeto' })} onDir={() => setOrden((o) => ({ ...o, desc: !o.desc }))} />
              {filas.map((f) => (
                <TarjetaMovil key={f.clave}
                  titulo={objeto(f)}
                  cifras={[
                    { etiqueta: tr('Vendidas'), valor: num(f.vendidasUd) },
                    { etiqueta: tr('Ingresado'), valor: <Precio v={f.ingresado} /> },
                    { etiqueta: tr('Balance'), valor: <Balanceo v={f.balance} /> },
                  ]}
                  detalle={<DetalleMovil filas={[
                    { etiqueta: tr('Comisión'), valor: <Precio v={f.comision} /> },
                    { etiqueta: tr('Caducadas / canceladas'), valor: num(f.perdidas) },
                    { etiqueta: tr('Depósito perdido'), valor: <>{<Precio v={f.depositoPerdido} />}{f.sinDeposito > 0 && <span className="muted"> {tr('(+{n} sin dato)', { n: f.sinDeposito })}</span>}</> },
                    { etiqueta: tr('Compradas'), valor: num(f.compradasUd) },
                    { etiqueta: tr('Gastado'), valor: <Precio v={f.gastado} /> },
                    { etiqueta: tr('Vendido al vendedor'), valor: f.vendedorVendidasUd > 0 ? <>{num(f.vendedorVendidasUd)} · <Precio v={f.vendedorIngresado} /></> : '-' },
                    { etiqueta: tr('Comprado al vendedor'), valor: f.vendedorCompradasUd > 0 ? <>{num(f.vendedorCompradasUd)} · <Precio v={f.vendedorGastado} /></> : '-' },
                  ]} />}
                />
              ))}
            </div>
          ) : (
            <div className="tabla-caja">
              <table className="sinclic">
                <thead>
                  <tr>
                    {COLS.map((c) => (
                      <th key={c.k} title={c.tip ? tr(c.tip) : undefined} className={`orden ${c.izq ? 'izq' : ''} ${orden.k === c.k ? 'activa' : ''}`} onClick={() => clicOrden(c.k)}>
                        {tr(c.titulo)}{orden.k === c.k ? (orden.desc ? ' ▼' : ' ▲') : ''}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.clave}>
                      <td className="izq">{objeto(f)}</td>
                      <td>{num(f.vendidasUd)}</td>
                      <td><Precio v={f.ingresado} /></td>
                      <td><Precio v={f.comision} /></td>
                      <td>{num(f.perdidas)}</td>
                      <td><Precio v={f.depositoPerdido} />{f.sinDeposito > 0 && <span className="muted" title={tr('Subastas sin depósito conocido')}> +{f.sinDeposito}?</span>}</td>
                      <td>{num(f.compradasUd)}</td>
                      <td><Precio v={f.gastado} /></td>
                      <td>{f.vendedorVendidasUd > 0 ? <>{num(f.vendedorVendidasUd)} · <Precio v={f.vendedorIngresado} /></> : <span className="muted">-</span>}</td>
                      <td>{f.vendedorCompradasUd > 0 ? <>{num(f.vendedorCompradasUd)} · <Precio v={f.vendedorGastado} /></> : <span className="muted">-</span>}</td>
                      <td><Balanceo v={f.balance} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {ctxTandas && (
            <details className="plegable">
              <summary>{tr('Operaciones ({n})', { n: num(operaciones.length) })}</summary>
              <p className="muted">{tr('Las más recientes del periodo. Si la tanda automática no cogió una, asígnala a mano aquí.')}</p>
              {errorOp && <div className="error" role="alert">{errorOp}</div>}
              {operaciones.map((f) => <FilaOperacion key={f.id} fila={f} datos={datos} ctx={ctxTandas} onError={setErrorOp} />)}
            </details>
          )}
        </>
      )}
    </section>
  );
}
