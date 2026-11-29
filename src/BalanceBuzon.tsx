import { useMemo, useState } from 'react';
import Ayuda from './Ayuda';
import type { Datos } from './datos';
import { NombreObjeto, Precio, num, pct } from './formato';
import { DetalleMovil, SelectorOrden, TarjetaMovil, ordenarPor, useEsMovil } from './movil';
import { calcularBalance, personajes, type FilaBalance, type Periodo } from './balance';
import type { Buzon } from './tipos';

interface Col {
  k: string;
  titulo: string;
  izq?: boolean;
  tip?: string;
  valor: (f: FilaBalance, nombre: string) => number | string | null;
}

const COLS: Col[] = [
  { k: 'objeto', titulo: 'Objeto', izq: true, valor: (_f, n) => n.toLowerCase() },
  { k: 'vendidas', titulo: 'Vendidas', tip: 'Unidades vendidas', valor: (f) => f.vendidasUd },
  { k: 'ingresado', titulo: 'Ingresado', tip: 'Lo que llegó por correo de tus ventas (ya sin comisión)', valor: (f) => f.ingresado },
  { k: 'comision', titulo: 'Comisión', tip: 'Comisión pagada a la casa en esas ventas (ya descontada de lo ingresado)', valor: (f) => f.comision },
  { k: 'caducadas', titulo: 'Caducadas / canceladas', tip: 'Subastas que terminaron sin vender', valor: (f) => f.perdidas },
  { k: 'deposito', titulo: 'Depósito perdido (est.)', tip: 'Estimado con el depósito de tus ventas del mismo objeto', valor: (f) => f.depositoPerdido },
  { k: 'compradas', titulo: 'Compradas', tip: 'Unidades compradas', valor: (f) => f.compradasUd },
  { k: 'gastado', titulo: 'Gastado', valor: (f) => f.gastado },
  { k: 'balance', titulo: 'Balance', tip: 'Ingresado - gastado - depósito perdido', valor: (f) => f.balance },
];

const PERIODOS: { k: Periodo; t: string }[] = [{ k: '7', t: '7 días' }, { k: '30', t: '30 días' }, { k: 'todo', t: 'Todo' }];

function Balanceo({ v }: { v: number }) {
  return <span className={v >= 0 ? 'pos' : 'neg'}><Precio v={v} /></span>;
}

export default function BalanceBuzon({ buzon, datos, ahora, error }: { buzon: Buzon[] | null; datos: Datos | null; ahora: number; error: string | null }) {
  const movil = useEsMovil();
  const [periodo, setPeriodo] = useState<Periodo>('30');
  const [pj, setPj] = useState('');
  const [orden, setOrden] = useState({ k: 'balance', desc: true });
  const pjs = useMemo(() => (buzon ? personajes(buzon) : []), [buzon]);
  const b = useMemo(() => (buzon ? calcularBalance(buzon, ahora, periodo, pjs.length > 1 && pj ? pj : null) : null), [buzon, ahora, periodo, pj, pjs.length]);
  const nombreDe = (f: FilaBalance) => (f.item !== null ? datos?.objetos.get(f.item)?.nombre : undefined) ?? f.nombre;
  const filas = useMemo(() => {
    if (!b) return [];
    const c = COLS.find((x) => x.k === orden.k) ?? COLS[COLS.length - 1];
    return ordenarPor(b.filas, (f) => c.valor(f, nombreDe(f)), orden.desc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b, orden, datos]);

  const objeto = (f: FilaBalance) => f.item !== null
    ? <a href={`#objeto/${f.item}`} className="enlace-objeto"><NombreObjeto id={f.item} objeto={datos?.objetos.get(f.item)} /></a>
    : <span>{f.nombre}</span>;
  const clicOrden = (k: string) => setOrden((o) => (o.k === k ? { k, desc: !o.desc } : { k, desc: k !== 'objeto' }));

  return (
    <section className="balance-buzon">
      <h3>Tu balance (desde el buzón del juego)</h3>
      {error && <div className="error" role="alert">No se pudo leer tu buzón: {error}</div>}
      {!buzon && !error && <div className="cargando">Cargando...</div>}
      {buzon && buzon.length === 0 && (
        <div className="nota">
          Todavía no ha llegado nada de tu buzón. Hace falta: addon 0.10.1 o superior, tu clave personal de la web en config.txt
          (<code>ORDENES_CLAVE</code>, se crea en Órdenes → "Conectar con el addon"), abrir el buzón en el juego y salir o hacer /reload.
        </div>
      )}
      {buzon && b && buzon.length > 0 && (
        <>
          <div className="filtros">
            <label>Periodo
              <select value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
                {PERIODOS.map((p) => <option key={p.k} value={p.k}>{p.t}</option>)}
              </select>
            </label>
            {pjs.length > 1 && (
              <label>Personaje
                <select value={pj} onChange={(e) => setPj(e.target.value)}>
                  <option value="">Todos</option>
                  {pjs.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
            )}
          </div>

          <div className="tarjetas">
            <div className="tarjeta"><div className="muted">Ingresado por ventas</div><div className="valor"><Precio v={b.ingresado} /></div></div>
            <div className="tarjeta"><div className="muted">Gastado en compras</div><div className="valor"><Precio v={b.gastado} /></div></div>
            <div className="tarjeta" title="Informativo: ya está descontada de lo ingresado."><div className="muted">Comisiones pagadas <Ayuda t="comision" /></div><div className="valor"><Precio v={b.comisiones} /></div></div>
            <div className="tarjeta"><div className="muted">Depósitos perdidos (estimado) <Ayuda t="deposito" /></div><div className="valor"><Precio v={b.depositosPerdidos} /></div></div>
            <div className="tarjeta"><div className="muted">Balance</div><div className="valor"><Balanceo v={b.balance} /></div></div>
          </div>
          <p className="muted nota-balance">
            Balance = ingresado - gastado - depósitos perdidos. Las comisiones ya vienen descontadas de lo ingresado: se muestran solo como dato, no se restan otra vez.
            El depósito de las subastas caducadas o canceladas no viene en el correo: se estima con el depósito por unidad de tus ventas del mismo objeto y casa (o de cualquier casa si no hay).
            {b.sinDeposito > 0 && <> <b>{num(b.sinDeposito)} {b.sinDeposito === 1 ? 'subasta' : 'subastas'} sin depósito conocido</b> (no cuentan en la cifra).</>}
          </p>
          <p>
            <b>{num(b.vendidas)}</b> vendidas · <b>{num(b.caducadas)}</b> caducadas · <b>{num(b.canceladas)}</b> canceladas
            {' · '}% vendido: <b>{b.tasa === null ? '-' : pct(b.tasa)}</b>
          </p>

          {filas.length === 0 ? <p className="muted">No hay movimientos en este periodo.</p> : movil ? (
            <div>
              <SelectorOrden opciones={COLS} k={orden.k} desc={orden.desc}
                onCambio={(k) => setOrden({ k, desc: k !== 'objeto' })} onDir={() => setOrden((o) => ({ ...o, desc: !o.desc }))} />
              {filas.map((f) => (
                <TarjetaMovil key={f.clave}
                  titulo={objeto(f)}
                  cifras={[
                    { etiqueta: 'Vendidas', valor: num(f.vendidasUd) },
                    { etiqueta: 'Ingresado', valor: <Precio v={f.ingresado} /> },
                    { etiqueta: 'Balance', valor: <Balanceo v={f.balance} /> },
                  ]}
                  detalle={<DetalleMovil filas={[
                    { etiqueta: 'Comisión', valor: <Precio v={f.comision} /> },
                    { etiqueta: 'Caducadas / canceladas', valor: num(f.perdidas) },
                    { etiqueta: 'Depósito perdido (est.)', valor: <>{<Precio v={f.depositoPerdido} />}{f.sinDeposito > 0 && <span className="muted"> (+{f.sinDeposito} sin dato)</span>}</> },
                    { etiqueta: 'Compradas', valor: num(f.compradasUd) },
                    { etiqueta: 'Gastado', valor: <Precio v={f.gastado} /> },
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
                      <th key={c.k} title={c.tip} className={`orden ${c.izq ? 'izq' : ''} ${orden.k === c.k ? 'activa' : ''}`} onClick={() => clicOrden(c.k)}>
                        {c.titulo}{orden.k === c.k ? (orden.desc ? ' ▼' : ' ▲') : ''}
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
                      <td><Precio v={f.depositoPerdido} />{f.sinDeposito > 0 && <span className="muted" title="Subastas sin depósito conocido"> +{f.sinDeposito}?</span>}</td>
                      <td>{num(f.compradasUd)}</td>
                      <td><Precio v={f.gastado} /></td>
                      <td><Balanceo v={f.balance} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
