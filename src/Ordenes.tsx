import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSesion } from './contexto';
import { supabase, type Datos } from './datos';
import ClaveAddon from './ClaveAddon';
import { NombreObjeto, Precio, duracion, num } from './formato';
import { CASAS, type Orden } from './tipos';

function Entrar({ errorEnlace }: { errorEnlace: string | null }) {
  const [email, setEmail] = useState('');
  const [estado, setEstado] = useState<'libre' | 'enviando' | 'enviado'>('libre');
  const [error, setError] = useState<string | null>(null);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setEstado('enviando');
    const { error: err } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + import.meta.env.BASE_URL },
    });
    if (!err) { setEstado('enviado'); return; }
    setEstado('libre');
    const m = err.message.toLowerCase();
    if (m.includes('signups not allowed') || m.includes('not allowed for otp') || (err as { code?: string }).code === 'otp_disabled')
      setError('Ese email no tiene acceso.');
    else setError(`No se pudo enviar el enlace: ${err.message}`);
  };

  return (
    <div className="tarjeta">
      <h3>Entrar</h3>
      {errorEnlace && <div className="error">El enlace no ha funcionado: {errorEnlace} Pide uno nuevo.</div>}
      <p>Para dejar órdenes de compra y venta tienes que entrar. Te enviamos un enlace para entrar a tu email; solo pueden entrar quienes ya tienen cuenta.</p>
      {estado === 'enviado' ? (
        <div className="ok-msg">Te hemos enviado un enlace a <b>{email}</b>. Ábrelo en este mismo navegador para entrar. Si no llega en unos minutos, mira en spam.</div>
      ) : (
        <form className="formulario" onSubmit={enviar}>
          <label>Email
            <input type="text" inputMode="email" autoComplete="email" placeholder="tu@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <div><button className="primario" type="submit" disabled={estado === 'enviando' || !/^\S+@\S+\.\S+$/.test(email.trim())}>
            {estado === 'enviando' ? 'Enviando...' : 'Enviar enlace'}
          </button></div>
          <span className="muted">Te enviamos un enlace para entrar.</span>
        </form>
      )}
      {error && <div className="error" role="alert">{error}</div>}
    </div>
  );
}

function Ahora({ o, datos }: { o: Orden; datos: Datos | null }) {
  const p = datos?.porCasa.get(o.casa)?.get(o.item)?.precio_min;
  if (!datos) return <span className="muted">-</span>;
  if (p === null || p === undefined) return <span className="muted">sin datos</span>;
  const malo = o.lado === 'comprar' ? p > o.precio : p < o.precio;
  return (
    <span className={malo ? 'ambar' : 'verde'} title={malo
      ? (o.lado === 'comprar' ? 'El mercado está por encima de tu precio límite: no se podrá comprar.' : 'El mercado está por debajo de tu precio límite: no se podrá vender.')
      : 'El precio actual está dentro de tu límite.'}>
      <Precio v={p} />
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
}

function Tabla({ ordenes, datos, ahora, activas, onCambio, onEditar }: TablaProps) {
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
            return (
              <tr key={o.id}>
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
                      <button onClick={() => onCambio(o.id, { estado: 'hecha', hecha: o.cantidad })}>Marcar hecha</button>
                      <button className="peligro" onClick={() => onCambio(o.id, { estado: 'cancelada' })}>Cancelar</button>
                    </span>
                  ) : o.estado === 'activa' ? 'Caducada' : o.estado === 'hecha' ? 'Hecha' : 'Cancelada'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Ordenes({ datos, ahora }: { datos: Datos | null; ahora: number }) {
  const { sesion, listo, errorEnlace, version, editarOrden } = useSesion();
  const [ordenes, setOrdenes] = useState<Orden[] | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  if (!listo) return <div className="cargando">Comprobando sesión...</div>;
  if (!sesion) return <section><h2>Órdenes</h2><Entrar errorEnlace={errorEnlace} /></section>;

  const activas = (ordenes ?? []).filter((o) => o.estado === 'activa' && new Date(o.caduca).getTime() >= ahora);
  const terminadas = (ordenes ?? []).filter((o) => !activas.includes(o));
  const comprometido = activas
    .filter((o) => o.lado === 'comprar')
    .reduce((s, o) => s + Math.min(o.precio * Math.max(0, o.cantidad - o.hecha), o.oro_max ?? Infinity), 0);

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
            : <Tabla ordenes={activas} datos={datos} ahora={ahora} activas onCambio={cambiar} onEditar={editarOrden} />}
          <details className="terminadas">
            <summary>Terminadas ({terminadas.length})</summary>
            {terminadas.length === 0
              ? <p className="muted">Ninguna todavía.</p>
              : <Tabla ordenes={terminadas} datos={datos} ahora={ahora} activas={false} onCambio={cambiar} onEditar={editarOrden} />}
          </details>
        </>
      )}
      <ClaveAddon />
    </section>
  );
}
