import { useMemo, useState, type ReactNode } from 'react';
import Ayuda from './Ayuda';
import type { Datos } from './datos';
import { NombreObjeto, Precio, horaMadrid, num } from './formato';
import { nombreObjeto as nombreIdioma, tr, trx } from './i18n';
import { DetalleMovil, useEsMovil } from './movil';
import { aLocalInput, nombrePorDefecto, resumirTanda, fraseTanda, type Asignacion, type FilaMat, type FilaProducto, type OpTanda, type ResumenTanda, type Tanda } from './tandas';
import { borrarTanda, cerrarTanda, crearTandaVacia, renombrarTanda } from './tandasDatos';
import type { Buzon } from './tipos';

export type ValorAsignacion = 'auto' | 'ninguna' | number;

/** Todo lo que necesitan las pantallas para mostrar y cambiar a qué tanda va cada operación. */
export interface CtxTandas {
  tandas: Tanda[];
  asig: Asignacion;
  manuales: Map<number, number | null>;
  asignar: (buzonId: number, v: ValorAsignacion) => Promise<void>;
}

const nombreTanda = (tandas: Tanda[], id: number | null | undefined) => (id === null || id === undefined ? null : tandas.find((t) => t.id === id)?.nombre ?? null);
const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

const tipoTexto = (t: Buzon['tipo']) => {
  switch (t) {
    case 'vendida': return tr('Vendida');
    case 'comprada': return tr('Comprada');
    case 'caducada': return tr('Caducada');
    case 'cancelada': return tr('Cancelada');
    case 'vendedor_venta': return tr('Vendida al vendedor');
    case 'vendedor_compra': return tr('Comprada al vendedor');
    case 'botin_oro': return tr('Oro de botín');
    case 'mision_oro': return tr('Oro de misión');
    case 'reparacion': return tr('Reparación');
    case 'entrenador': return tr('Entrenador');
    case 'drop': return tr('Botín (objeto)');
    case 'recolecta': return tr('Recolecta');
  }
};

export function valorDe(ctx: CtxTandas, buzonId: number): ValorAsignacion {
  if (!ctx.manuales.has(buzonId)) return 'auto';
  const v = ctx.manuales.get(buzonId) ?? null;
  return v === null ? 'ninguna' : v;
}

export function SelectorTanda({ id, ctx, onError }: { id: number; ctx: CtxTandas; onError: (m: string | null) => void }) {
  const valor = valorDe(ctx, id);
  const auto = ctx.asig.de.get(id) ?? null;
  const [guardando, setGuardando] = useState(false);
  const cambiar = async (txt: string) => {
    const v: ValorAsignacion = txt === 'auto' || txt === 'ninguna' ? txt : Number(txt);
    setGuardando(true);
    onError(null);
    try { await ctx.asignar(id, v); } catch (e) { onError(mensaje(e)); } finally { setGuardando(false); }
  };
  const autoNombre = valor === 'auto' ? nombreTanda(ctx.tandas, auto) : null;
  return (
    <label className="sel-tanda">{tr('Tanda:')}
      <select value={String(valor)} disabled={guardando} onChange={(e) => void cambiar(e.target.value)}>
        <option value="auto">{autoNombre ? tr('Automático: {nombre}', { nombre: autoNombre }) : tr('Automático')}</option>
        <option value="ninguna">{tr('Ninguna')}</option>
        {ctx.tandas.map((t) => <option key={t.id} value={t.id}>{t.nombre || `#${t.id}`}</option>)}
      </select>
    </label>
  );
}

/** Una operación del buzón con el desplegable de tanda. */
export function FilaOperacion({ fila, datos, ctx, exceso, onError }: { fila: Buzon; datos: Datos | null; ctx: CtxTandas; exceso?: boolean; onError: (m: string | null) => void }) {
  const obj = fila.item !== null ? datos?.objetos.get(fila.item) : undefined;
  const nombre = nombreIdioma(obj) ?? fila.nombre;
  return (
    <div className="op-fila">
      <div className="op-linea">
        <span className="muted">{horaMadrid.format(new Date(fila.t))}</span>
        <span className={`op-tipo ${fila.tipo}`}>{tipoTexto(fila.tipo)}</span>
        <span className="op-nombre">{fila.n > 1 ? `${num(fila.n)} × ` : ''}{nombre}</span>
        {(fila.tipo === 'vendida' || fila.tipo === 'comprada' || fila.tipo === 'vendedor_venta' || fila.tipo === 'vendedor_compra') && <Precio v={fila.dinero} />}
        {exceso && <span className="ambar" title={tr('Esta operación es mayor que lo que quedaba por cubrir de lo previsto.')}>{tr('(más de lo previsto)')}</span>}
      </div>
      <SelectorTanda id={fila.id} ctx={ctx} onError={onError} />
    </div>
  );
}

function Desv({ v, sube }: { v: number | null; sube: 'bien' | 'mal' }) {
  if (v === null) return <span className="muted">-</span>;
  const r = Math.round(v * 100);
  const bien = sube === 'bien' ? v >= 0 : v <= 0;
  return <span className={r === 0 ? 'muted' : bien ? 'pos' : 'neg'}>{r > 0 ? '+' : ''}{r} %</span>;
}

function TablaProductos({ filas, datos }: { filas: FilaProducto[]; datos: Datos | null }) {
  const movil = useEsMovil();
  if (filas.length === 0) return null;
  return (
    <>
      <h4>{tr('Por producto')}</h4>
      {movil ? filas.map((p) => (
        <div className="tarjeta-movil" key={p.item}>
          <div className="tm-titulo"><NombreObjeto id={p.item} objeto={datos?.objetos.get(p.item)} /></div>
          <DetalleMovil filas={[
            { etiqueta: tr('Previstas'), valor: num(p.previstas) },
            { etiqueta: tr('Vendidas'), valor: p.alVendedor > 0 ? tr('{n} ({v} al vendedor)', { n: num(p.vendidas), v: num(p.alVendedor) }) : num(p.vendidas) },
            { etiqueta: tr('Pendientes'), valor: num(p.pendientes) },
            { etiqueta: tr('Precio previsto'), valor: <Precio v={Math.round(p.precioPrevisto)} /> },
            { etiqueta: tr('Precio medio real'), valor: <>{p.precioReal === null ? <span className="muted">-</span> : <Precio v={Math.round(p.precioReal)} />} <Desv v={p.desv} sube="bien" /></> },
            { etiqueta: tr('Caducadas / canceladas'), valor: num(p.caducadas) },
          ]} />
        </div>
      )) : (
        <div className="tabla-caja">
          <table className="sinclic">
            <thead><tr>
              <th className="izq">{tr('Producto')}</th><th>{tr('Previstas')}</th><th>{tr('Vendidas')}</th><th>{tr('Pendientes')}</th>
              <th>{tr('Precio previsto')}</th><th>{tr('Precio medio real')}</th><th>{tr('Diferencia')}</th><th>{tr('Caducadas / canceladas')}</th>
            </tr></thead>
            <tbody>
              {filas.map((p) => (
                <tr key={p.item}>
                  <td className="izq"><NombreObjeto id={p.item} objeto={datos?.objetos.get(p.item)} /></td>
                  <td>{num(p.previstas)}</td><td>{num(p.vendidas)}{p.alVendedor > 0 && <span className="muted" title={tr('Unidades vendidas al vendedor (NPC)')}> ({num(p.alVendedor)} {tr('al vendedor')})</span>}</td><td>{num(p.pendientes)}</td>
                  <td><Precio v={Math.round(p.precioPrevisto)} /></td>
                  <td>{p.precioReal === null ? <span className="muted">-</span> : <Precio v={Math.round(p.precioReal)} />}</td>
                  <td><Desv v={p.desv} sube="bien" /></td>
                  <td>{num(p.caducadas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function TablaMateriales({ filas, datos }: { filas: FilaMat[]; datos: Datos | null }) {
  const movil = useEsMovil();
  const f = filas.filter((m) => m.prevComprar > 0 || m.comprado > 0);
  if (f.length === 0) return null;
  const prev = (m: FilaMat) => <>{num(m.prevComprar)} × <Precio v={Math.round(m.prevPrecio)} /></>;
  const real = (m: FilaMat) => (m.comprado > 0 && m.precioReal !== null ? <>{num(m.comprado)} × <Precio v={Math.round(m.precioReal)} /></> : <span className="muted">-</span>);
  return (
    <>
      <h4>{tr('Por material')}</h4>
      {movil ? f.map((m) => (
        <div className="tarjeta-movil" key={m.item}>
          <div className="tm-titulo"><NombreObjeto id={m.item} objeto={datos?.objetos.get(m.item)} /></div>
          <DetalleMovil filas={[
            { etiqueta: tr('Previsto comprar'), valor: prev(m) },
            { etiqueta: tr('Comprado'), valor: <>{real(m)} <Desv v={m.desv} sube="mal" /></> },
          ]} />
        </div>
      )) : (
        <div className="tabla-caja">
          <table className="sinclic">
            <thead><tr><th className="izq">{tr('Material')}</th><th>{tr('Previsto comprar')}</th><th>{tr('Comprado')}</th><th>{tr('Diferencia')}</th></tr></thead>
            <tbody>
              {f.map((m) => (
                <tr key={m.item}>
                  <td className="izq"><NombreObjeto id={m.item} objeto={datos?.objetos.get(m.item)} /></td>
                  <td>{prev(m)}</td><td>{real(m)}</td><td><Desv v={m.desv} sube="mal" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Beneficio({ v }: { v: number }) {
  return <span className={v >= 0 ? 'pos' : 'neg'}><Precio v={Math.round(v)} /></span>;
}

function TarjetaTanda({ tanda, ops, res, abierta0, ctx, datos, onRecargar }: {
  tanda: Tanda; ops: OpTanda[]; res: ResumenTanda; abierta0: boolean; ctx: CtxTandas; datos: Datos | null; onRecargar: () => void;
}) {
  const [abierta, setAbierta] = useState(abierta0);
  const [nombre, setNombre] = useState(tanda.nombre);
  const [error, setError] = useState<string | null>(null);
  const [ocupada, setOcupada] = useState(false);
  const plan = tanda.plan;
  const cerrada = tanda.cerrada !== null;
  const ejecutar = async (f: () => Promise<void>) => {
    setOcupada(true);
    setError(null);
    try { await f(); onRecargar(); } catch (e) { setError(mensaje(e)); } finally { setOcupada(false); }
  };
  const guardarNombre = () => {
    const n = nombre.trim();
    if (n === tanda.nombre) return;
    if (n === '') { setNombre(tanda.nombre); return; }
    void ejecutar(() => renombrarTanda(tanda.id, n));
  };
  const cerrar = () => {
    if (!window.confirm(tr('Al cerrar la tanda deja de recibir operaciones nuevas (las ya asignadas se quedan) y se compara con lo que llevas. Podrás reabrirla. ¿Cerrar la tanda?'))) return;
    void ejecutar(() => cerrarTanda(tanda.id, new Date().toISOString()));
  };
  const borrar = () => {
    if (!window.confirm(tr('¿Borrar esta tanda? Se pierden su previsión y las asignaciones a mano que apuntan a ella; las operaciones del buzón no se tocan.'))) return;
    void ejecutar(() => borrarTanda(tanda.id));
  };
  const hayPrev = !res.vacia;
  const fila = (etiqueta: ReactNode, prev: ReactNode, real: ReactNode) => (
    <tr><td className="izq">{etiqueta}</td>{hayPrev && <td>{prev}</td>}<td>{real}</td></tr>
  );
  const guion = <span className="muted">-</span>;
  return (
    <div className={`tarjeta tanda ${cerrada ? 'cerrada' : ''}`}>
      <div className="tanda-cab">
        <input className="tanda-nombre" value={nombre} maxLength={80} aria-label={tr('Nombre de la tanda')} disabled={ocupada}
          onChange={(e) => setNombre(e.target.value)} onBlur={guardarNombre}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
        <button type="button" aria-expanded={abierta} onClick={() => setAbierta((a) => !a)}>{abierta ? tr('Menos ▴') : tr('Más ▾')}</button>
      </div>
      <div className="tanda-meta muted">
        <span>{horaMadrid.format(new Date(tanda.creada))}</span>
        <span className={cerrada ? '' : 'verde'}>{cerrada ? tr('Cerrada') : tr('Abierta')}</span>
        {hayPrev ? <span>{tr('vendidas {v} de {u}', { v: num(res.vendidas), u: num(res.previstas) })}</span> : <span>{tr('sin previsión')}</span>}
        <span>{ops.length === 1 ? tr('{n} operación', { n: 1 }) : tr('{n} operaciones', { n: num(ops.length) })}</span>
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      {abierta && (
        <div className="tanda-cuerpo">
          {plan.aproximado && <p className="ambar">{tr('Previsión reconstruida con precios actuales: puede no coincidir con la que tenías al fijar el plan.')}</p>}
          <p className="tanda-frase">{fraseTanda(res)}</p>
          <div className="tabla-caja">
            <table className="sinclic">
              <thead><tr><th className="izq"></th>{hayPrev && <th>{tr('Previsto')}</th>}<th>{tr('Real')}</th></tr></thead>
              <tbody>
                {fila(tr('Invertido en materiales'), <Precio v={plan.inversion} />, <Precio v={res.invertido} />)}
                {fila(tr('Ingresado neto por ventas'), <Precio v={plan.ingresoNeto} />, <Precio v={res.ingresado} />)}
                {fila(<>{tr('Comisiones (informativo)')} <Ayuda t="comision" /></>, guion, <Precio v={res.comisiones} />)}
                {fila(<>{tr('Depósitos perdidos')} <Ayuda t="deposito" /></>, guion, <><Precio v={res.depositos} />{res.sinDeposito > 0 && <span className="muted"> +{res.sinDeposito}?</span>}</>)}
                {fila(<b>{tr('Beneficio')}</b>, <Beneficio v={res.prevBeneficio} />, <Beneficio v={res.beneficio} />)}
                {hayPrev && res.vendidas > 0 && (
                  <tr className="prorrateo"><td className="izq">{tr('Beneficio de lo ya vendido')} <Ayuda t="prorrateo" /></td><td><Beneficio v={res.prevParcial} /></td><td><Beneficio v={res.realParcial} /></td></tr>
                )}
              </tbody>
            </table>
          </div>
          {hayPrev && <TablaProductos filas={res.productos} datos={datos} />}
          {hayPrev && <TablaMateriales filas={res.mats} datos={datos} />}
          <details className="plegable">
            <summary>{tr('Operaciones asignadas ({n})', { n: num(ops.length) })}</summary>
            {ops.length === 0 ? <p className="muted">{tr('Ninguna todavía.')}</p> : ops.slice(0, 200).map((o) => (
              <FilaOperacion key={o.fila.id} fila={o.fila} datos={datos} ctx={ctx} exceso={o.exceso} onError={setError} />
            ))}
          </details>
          <p className="tanda-botones">
            {cerrada
              ? <button type="button" disabled={ocupada} onClick={() => void ejecutar(() => cerrarTanda(tanda.id, null))}>{tr('Reabrir')}</button>
              : <button type="button" disabled={ocupada} onClick={cerrar}>{tr('Cerrar tanda')}</button>}
            <button type="button" className="peligro" disabled={ocupada} onClick={borrar}>{tr('Borrar')}</button>
          </p>
        </div>
      )}
    </div>
  );
}

function FormTandaVacia({ onCerrar, onCreada }: { onCerrar: () => void; onCreada: () => void }) {
  const [nombre, setNombre] = useState(() => nombrePorDefecto(Date.now()));
  const [inicio, setInicio] = useState(() => aLocalInput(new Date()));
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const t = new Date(inicio);
  const valido = nombre.trim() !== '' && !isNaN(t.getTime());
  const crear = async () => {
    setGuardando(true);
    setError(null);
    try { await crearTandaVacia(nombre.trim(), t.getTime()); onCreada(); } catch (e) { setError(mensaje(e)); } finally { setGuardando(false); }
  };
  return (
    <div className="tarjeta">
      <p className="muted">{tr('Una tanda sin previsión sirve para agrupar operaciones a mano: solo se ve lo real y las operaciones se asignan tú desde su lista o desde "Operaciones" en Tu balance.')}</p>
      <div className="filtros">
        <label>{tr('Nombre')}<input type="text" value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} /></label>
        <label>{tr('Inicio (fecha y hora)')}<input type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} /></label>
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      <p>
        <button type="button" className="primario" disabled={!valido || guardando} onClick={() => void crear()}>{guardando ? tr('Guardando...') : tr('Crear tanda')}</button>{' '}
        <button type="button" onClick={onCerrar}>{tr('Cancelar')}</button>
      </p>
    </div>
  );
}

export default function Tandas({ ctx, datos, cargando, error, estimar, onRecargar }: {
  ctx: CtxTandas | null; datos: Datos | null; cargando: boolean; error: string | null; estimar: (f: Buzon) => number | null; onRecargar: () => void;
}) {
  const [formAbierto, setFormAbierto] = useState(false);
  const lista = useMemo(() => {
    if (!ctx) return [];
    return [...ctx.tandas]
      .sort((a, b) => (a.cerrada ? 1 : 0) - (b.cerrada ? 1 : 0) || new Date(b.creada).getTime() - new Date(a.creada).getTime())
      .map((t) => {
        const ops = ctx.asig.porTanda.get(t.id) ?? [];
        return { t, ops, res: resumirTanda(t, ops, estimar) };
      });
  }, [ctx, estimar]);
  return (
    <section className="tandas">
      <h3>{tr('Tandas de fabricación')}</h3>
      {error && <div className="error" role="alert">{tr('No se pudieron leer las tandas: {error}', { error })}</div>}
      {cargando && !error && <div className="cargando">{tr('Cargando...')}</div>}
      {ctx && (
        <>
          <p className="muted">{tr('Cada plan que fijas en Fabricar crea una tanda con su previsión. Aquí se compara con lo que de verdad compraste y vendiste.')}</p>
          <p>
            {!formAbierto && <button type="button" onClick={() => setFormAbierto(true)}>{tr('Nueva tanda vacía')}</button>}
          </p>
          {formAbierto && <FormTandaVacia onCerrar={() => setFormAbierto(false)} onCreada={() => { setFormAbierto(false); onRecargar(); }} />}
          {lista.length === 0 && !formAbierto && (
            <p className="muted">{trx('Aún no hay tandas. Se crea una cada vez que pulsas Fijar este plan en {enlace}.', { enlace: <a href="#fabricar">{tr('Fabricar')}</a> })}</p>
          )}
          {lista.map(({ t, ops, res }, i) => (
            <TarjetaTanda key={t.id} tanda={t} ops={ops} res={res} abierta0={i === 0 && !t.cerrada} ctx={ctx} datos={datos} onRecargar={onRecargar} />
          ))}
        </>
      )}
    </section>
  );
}
