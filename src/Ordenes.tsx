import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useSesion } from './contexto';
import { supabase, type Datos } from './datos';
import ClaveAddon from './ClaveAddon';
import EntradaPrecio from './EntradaPrecio';
import { NombreObjeto, Precio, PrecioMin, duracion, num, precioTexto } from './formato';
import { CASAS, type Orden } from './tipos';
import { oroComprometido } from './calculos';
import { AvisoOrden, useAvisosCompetencia } from './AvisosCompetencia';
import type { AvisoCompetencia } from './competencia';
import { DetalleMovil, TarjetaMovil, useEsMovil, useOrden } from './movil';

function Ahora({ o, datos }: { o: Orden; datos: Datos | null }) {
  const r = datos?.porCasa.get(o.casa)?.get(o.item);
  const p = r?.precio_min;
  if (!datos) return <span className="muted">-</span>;
  if (p === null || p === undefined) return <span className="muted">sin datos</span>;
  const malo = o.lado === 'comprar' ? p > o.precio : p < o.precio;
  return (
    <span className={malo ? 'ambar' : 'verde'} title={malo
      ? (o.lado === 'comprar' ? 'El mercado está por encima de tu precio límite: no se podrá comprar.' : 'El mercado está por debajo de tu precio límite: no se podrá vender.')
      : 'El precio actual está dentro de tu límite.'}>
      <PrecioMin r={r} />
    </span>
  );
}

interface TablaProps {
  ordenes: Orden[];
  datos: Datos | null;
  ahora: number;
  activas: boolean;
  onCambio: (id: number, cambios: Partial<Orden>) => void;
  onEditar: (o: Orden) => void;
  onApuntar: (o: Orden, parte: boolean) => void;
  avisos?: Map<number, AvisoCompetencia>;
}

function Tabla({ ordenes: lista, datos, ahora, activas, onCambio, onEditar, onApuntar, avisos }: TablaProps) {
  const movil = useEsMovil();
  const { ordenados: ordenes, selector } = useOrden(lista, [
    { k: 'creada', titulo: 'Más recientes', valor: (o: Orden) => new Date(o.creada).getTime() },
    { k: 'caduca', titulo: 'Caducan antes', valor: (o: Orden) => new Date(o.caduca).getTime(), desc: false },
    { k: 'precio', titulo: 'Precio límite', valor: (o: Orden) => o.precio },
    { k: 'pendiente', titulo: 'Unidades pendientes', valor: (o: Orden) => o.cantidad - o.hecha },
    { k: 'objeto', titulo: 'Nombre', valor: (o: Orden) => (datos?.objetos.get(o.item)?.nombre ?? `Objeto #${o.item}`).toLowerCase(), desc: false },
  ], 'creada');
  if (movil) {
    return (
      <div>
        {selector}
        {ordenes.map((o) => {
          const ms = new Date(o.caduca).getTime() - ahora;
          return (
            <TarjetaMovil key={o.id}
              titulo={<><a href={`#objeto/${o.item}`} className="enlace-objeto"><NombreObjeto id={o.item} objeto={datos?.objetos.get(o.item)} /></a> <span className="muted">· {o.lado === 'comprar' ? 'compro' : 'vendo'} en {CASAS[o.casa].nombre}</span></>}
              cifras={[
                { etiqueta: o.lado === 'comprar' ? 'Límite (máx.)' : 'Límite (mín.)', valor: <Precio v={o.precio} /> },
                { etiqueta: activas ? 'Ahora' : 'Estado', valor: activas ? <Ahora o={o} datos={datos} /> : o.estado === 'activa' ? 'Caducada' : o.estado === 'hecha' ? 'Hecha' : 'Cancelada' },
                { etiqueta: 'Pendiente', valor: `${num(Math.max(0, o.cantidad - o.hecha))}/${num(o.cantidad)}` },
              ]}
              extra={avisos?.get(o.id) && <AvisoOrden a={avisos.get(o.id)!} datos={datos} onEditar={onEditar} />}
              acciones={activas ? (
                <>
                  <button onClick={() => onEditar(o)}>Editar</button>
                  <button onClick={() => onApuntar(o, false)}>Marcar hecha</button>
                  <button onClick={() => onApuntar(o, true)}>Apuntar parte</button>
                  <button className="peligro" onClick={() => onCambio(o.id, { estado: 'cancelada' })}>Cancelar</button>
                </>
              ) : undefined}
              detalle={<DetalleMovil filas={[
                { etiqueta: 'Hechas', valor: `${num(o.hecha)}/${num(o.cantidad)}` },
                { etiqueta: 'Tope de oro', valor: o.oro_max ? <Precio v={o.oro_max} /> : <span className="muted">-</span> },
                { etiqueta: 'Caduca', valor: ms >= 0 ? `en ${duracion(ms)}` : `hace ${duracion(-ms)}` },
                ...(o.nota ? [{ etiqueta: 'Nota', valor: o.nota }] : []),
              ]} />}
            />
          );
        })}
      </div>
    );
  }
  return (
    <div className="tabla-caja">
      <table className="sinclic">
        <thead>
          <tr>
            <th className="izq">Objeto</th>
            <th className="izq">Casa</th>
            <th className="izq">Operación</th>
            <th title="Comprar: máximo por unidad. Vender: mínimo por unidad.">Precio límite</th>
            <th title="Unidades hechas / unidades pedidas.">Cantidad</th>
            <th title="Gasto total máximo de la orden de compra.">Tope de oro</th>
            <th title="Precio mínimo actual de esa casa. Ámbar: el mercado se ha movido fuera de tu límite.">Precio ahora</th>
            <th>Caduca</th>
            <th className="izq">{activas ? 'Acciones' : 'Estado'}</th>
          </tr>
        </thead>
        <tbody>
          {ordenes.map((o) => {
            const ms = new Date(o.caduca).getTime() - ahora;
            const av = avisos?.get(o.id);
            return (
              <Fragment key={o.id}>
              <tr className={av ? 'con-aviso' : undefined}>
                <td className="izq"><NombreObjeto id={o.item} objeto={datos?.objetos.get(o.item)} /></td>
                <td className="izq">{CASAS[o.casa].nombre}</td>
                <td className="izq">{o.lado === 'comprar' ? 'Compro' : 'Vendo'}</td>
                <td><Precio v={o.precio} /></td>
                <td>{num(o.hecha)}/{num(o.cantidad)}</td>
                <td>{o.oro_max ? <Precio v={o.oro_max} /> : <span className="muted">-</span>}</td>
                <td>{activas ? <Ahora o={o} datos={datos} /> : <span className="muted">-</span>}</td>
                <td>{ms >= 0 ? `en ${duracion(ms)}` : `hace ${duracion(-ms)}`}</td>
                <td className="izq">
                  {activas ? (
                    <span className="acciones">
                      <button onClick={() => onEditar(o)}>Editar</button>
                      <button onClick={() => onApuntar(o, false)} title="Apunta lo que has comprado o vendido de verdad y cierra la orden.">Marcar hecha</button>
                      <button onClick={() => onApuntar(o, true)} title="Apunta solo una parte de las unidades; la orden sigue activa.">Apuntar parte</button>
                      <button className="peligro" onClick={() => onCambio(o.id, { estado: 'cancelada' })}>Cancelar</button>
                    </span>
                  ) : o.estado === 'activa' ? 'Caducada' : o.estado === 'hecha' ? 'Hecha' : 'Cancelada'}
                </td>
              </tr>
              {av && <tr className="fila-aviso"><td colSpan={9} className="izq"><AvisoOrden a={av} datos={datos} onEditar={onEditar} /></td></tr>}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Ordenes({ datos, ahora }: { datos: Datos | null; ahora: number }) {
  const { sesion, version, editarOrden } = useSesion();
  const [ordenes, setOrdenes] = useState<Orden[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [apuntando, setApuntando] = useState<{ o: Orden; parte: boolean } | null>(null);
  const uid = sesion?.user.id;

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.from('orden').select('*').order('creada', { ascending: false });
    if (e) setError(e.message);
    else { setError(null); setOrdenes((data ?? []) as Orden[]); }
  }, []);

  useEffect(() => {
    if (uid) void cargar(); else setOrdenes(null);
  }, [uid, version, cargar]);

  const cambiar = async (id: number, cambios: Partial<Orden>) => {
    const { error: e } = await supabase.from('orden').update(cambios).eq('id', id);
    if (e) setError(e.message); else void cargar();
  };

  const activas = useMemo(() => (ordenes ?? []).filter((o) => o.estado === 'activa' && new Date(o.caduca).getTime() >= ahora), [ordenes, ahora]);
  const avisosLista = useAvisosCompetencia(activas, datos, ahora);
  const avisos = useMemo(() => new Map(avisosLista.map((a) => [a.orden.id, a])), [avisosLista]);

  if (!sesion) return null;

  const terminadas = (ordenes ?? []).filter((o) => !activas.includes(o));
  const comprometido = oroComprometido(activas);

  return (
    <section>
      <h2>Órdenes</h2>
      <div className="nota">
        El addon nunca compra por encima del precio límite ni gasta más del tope de oro. Revisa la columna "Precio ahora": en ámbar, el mercado se ha movido fuera de tu límite.
      </div>
      <div className="resumen-ordenes">
        <span>Oro comprometido en compras activas: <b><Precio v={comprometido} /></b></span>
        <span className="muted">{activas.length} activas</span>
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      {!ordenes && !error && <div className="cargando">Cargando órdenes...</div>}
      {ordenes && (
        <>
          <h3>Activas</h3>
          {activas.length === 0
            ? <p className="muted">No tienes órdenes activas. Crea una desde la ficha de un objeto o desde Oportunidades.</p>
            : <Tabla ordenes={activas} datos={datos} ahora={ahora} activas avisos={avisos} onCambio={cambiar} onEditar={editarOrden} onApuntar={(o, parte) => setApuntando({ o, parte })} />}
          <details className="terminadas">
            <summary>Terminadas ({terminadas.length})</summary>
            {terminadas.length === 0
              ? <p className="muted">Ninguna todavía.</p>
              : <Tabla ordenes={terminadas} datos={datos} ahora={ahora} activas={false} onCambio={cambiar} onEditar={editarOrden} onApuntar={(o, parte) => setApuntando({ o, parte })} />}
          </details>
        </>
      )}
      {apuntando && (
        <FormHecha
          orden={apuntando.o}
          datos={datos}
          parte={apuntando.parte}
          onCerrar={() => setApuntando(null)}
          onGuardada={() => { setApuntando(null); void cargar(); }}
        />
      )}
      <ClaveAddon />
    </section>
  );
}

/** Mini-formulario: apunta unidades hechas y precio real, crea el movimiento y actualiza la orden. */
function FormHecha({ orden, datos, parte, onCerrar, onGuardada }: { orden: Orden; datos: Datos | null; parte: boolean; onCerrar: () => void; onGuardada: () => void }) {
  const pendiente = Math.max(1, orden.cantidad - orden.hecha);
  const [unidades, setUnidades] = useState(String(parte ? 1 : pendiente));
  const [precio, setPrecio] = useState(orden.precio);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const n = Math.floor(Number(unidades) || 0);
  const valido = n >= 1 && n <= pendiente && precio >= 0;

  const guardar = async () => {
    setError(null);
    setGuardando(true);
    const mov = await supabase.from('movimiento').insert({ item: orden.item, casa: orden.casa, lado: orden.lado, cantidad: n, precio, orden: orden.id });
    if (mov.error) {
      setGuardando(false);
      setError(mov.error.message);
      return;
    }
    const hecha = orden.hecha + n;
    const upd = await supabase.from('orden').update(hecha >= orden.cantidad ? { hecha, estado: 'hecha' } : { hecha }).eq('id', orden.id);
    setGuardando(false);
    if (upd.error) setError(`El movimiento se apuntó, pero no se pudo actualizar la orden: ${upd.error.message}`);
    else onGuardada();
  };

  return (
    <div className="fondo-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="modal" role="dialog" aria-label="Apuntar resultado">
        <h2>{parte ? 'Apuntar parte' : 'Marcar hecha'}</h2>
        <p><NombreObjeto id={orden.item} objeto={datos?.objetos.get(orden.item)} /> · {orden.lado === 'comprar' ? 'compra' : 'venta'} en {CASAS[orden.casa].nombre}</p>
        <label className="campo">Unidades {orden.lado === 'comprar' ? 'compradas' : 'vendidas'} (pendientes: {num(pendiente)})
          <input type="number" min={1} max={pendiente} value={unidades} onChange={(e) => setUnidades(e.target.value)} />
        </label>
        <EntradaPrecio inicial={orden.precio} onCambio={setPrecio} etiqueta="Precio real por unidad (antes de comisión)" />
        <p className="muted">Precio límite de la orden: {precioTexto(orden.precio)}. Esto alimenta la pestaña Resultados.</p>
        {error && <div className="error">{error}</div>}
        <div className="modal-pie">
          <button onClick={onCerrar}>Cancelar</button>
          <button className="primario" onClick={guardar} disabled={guardando || !valido}>{guardando ? 'Guardando...' : 'Apuntar'}</button>
        </div>
      </div>
    </div>
  );
}
