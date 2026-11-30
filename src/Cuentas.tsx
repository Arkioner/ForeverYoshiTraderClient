import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSesion } from './contexto';
import { supabase } from './datos';
import { duracion, horaMadrid, num } from './formato';
import { T, tr } from './i18n';
import { ThOrden, useOrden } from './movil';

interface Cuenta {
  email: string;
  creada: string;
  ultima_entrada: string | null;
  admin: boolean;
  clave_addon_usada: string | null;
  ordenes: number;
}

const URL_WEB = () => window.location.origin + import.meta.env.BASE_URL;

export function textoInvitacion(email: string, url: string): string {
  return [
    tr('Ya tienes acceso a Forever Yoshi Trader (análisis de las subastas de WoW Forever).'),
    tr('1. Abre {url}', { url }),
    tr('2. Escribe tu email ({email}), pulsa "Enviar enlace" y abre en ese mismo navegador el enlace que te llegue por correo (mira en spam si tarda).', { email }),
    tr('3. En la pestaña Órdenes, sección "Conectar con el addon", genera tu clave.'),
    tr('4. Pon esa clave en el config.txt del programa del PC, en la línea ORDENES_CLAVE=tu_clave.'),
  ].join('\n');
}

export default function Cuentas({ ahora }: { ahora: number }) {
  const { sesion } = useSesion();
  const uid = sesion?.user.id;
  const [filas, setFilas] = useState<Cuenta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [email, setEmail] = useState('');
  const [invitando, setInvitando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [invitacion, setInvitacion] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    const r = await supabase.rpc('web_cuentas');
    setCargando(false);
    if (r.error) setError(r.error.message);
    else setFilas((r.data ?? []) as Cuenta[]);
  }, []);
  useEffect(() => { if (uid) void cargar(); }, [uid, cargar]);

  useEffect(() => {
    if (!confirmando) return;
    const t = setTimeout(() => setConfirmando(null), 5000);
    return () => clearTimeout(t);
  }, [confirmando]);

  const invitar = async (e: FormEvent) => {
    e.preventDefault();
    const limpio = email.trim().toLowerCase();
    setMsg(null);
    setInvitacion(null);
    setCopiado(false);
    setInvitando(true);
    const r = await supabase.rpc('web_invitar', { p_email: limpio });
    setInvitando(false);
    if (r.error) {
      setMsg({ tipo: 'error', texto: tr('No se pudo invitar: {m}', { m: r.error.message }) });
      return;
    }
    if (r.data === 'invitado') {
      setMsg({ tipo: 'ok', texto: tr('{email} ya puede entrar.', { email: limpio }) });
      setInvitacion(textoInvitacion(limpio, URL_WEB()));
      setEmail('');
      void cargar();
    } else {
      setMsg({ tipo: 'ok', texto: `${limpio}: ${String(r.data)}.` });
    }
  };

  const copiar = async () => {
    if (!invitacion) return;
    try {
      await navigator.clipboard.writeText(invitacion);
      setCopiado(true);
    } catch {
      area.current?.select(); // sin permiso para el portapapeles: queda seleccionado para copiar a mano
    }
  };

  const quitar = async (c: Cuenta) => {
    if (confirmando !== c.email) {
      setConfirmando(c.email);
      return;
    }
    setConfirmando(null);
    setMsg(null);
    const r = await supabase.rpc('web_quitar_cuenta', { p_email: c.email });
    if (r.error) setMsg({ tipo: 'error', texto: tr('No se pudo quitar el acceso: {m}', { m: r.error.message }) });
    else {
      setMsg({ tipo: 'ok', texto: `${c.email}: ${String(r.data)}.` });
      void cargar();
    }
  };

  const items = useMemo(() => filas ?? [], [filas]);
  const { ordenados, orden } = useOrden(items, [
    { k: 'email', titulo: T('Email'), valor: (c: Cuenta) => c.email.toLowerCase(), desc: false },
    { k: 'creada', titulo: T('Creada'), valor: (c: Cuenta) => new Date(c.creada).getTime() },
    { k: 'entrada', titulo: T('Última entrada'), valor: (c: Cuenta) => (c.ultima_entrada ? new Date(c.ultima_entrada).getTime() : null) },
    { k: 'clave', titulo: T('Clave del addon'), valor: (c: Cuenta) => (c.clave_addon_usada ? new Date(c.clave_addon_usada).getTime() : null) },
    { k: 'ordenes', titulo: T('Órdenes'), valor: (c: Cuenta) => c.ordenes },
  ], '');

  return (
    <section>
      <h2>{tr('Cuentas')}</h2>
      <div className="tarjeta">
        <h3>{tr('Invitar por email')}</h3>
        <form className="formulario" onSubmit={invitar}>
          <label>{tr('Email')}
            <input type="text" inputMode="email" autoComplete="off" placeholder={tr('colega@email.com')} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <div><button className="primario" type="submit" disabled={invitando || !/^\S+@\S+\.\S+$/.test(email.trim())}>{invitando ? tr('Invitando...') : tr('Invitar')}</button></div>
        </form>
        <p className="muted">{tr('Al invitar, esa persona ya puede entrar: dile que abra la web, escriba su email y pulse el enlace que le llegue. El correo de Supabase permite pocos envíos por hora.')}</p>
        {msg && <div className={msg.tipo === 'ok' ? 'ok-msg' : 'error'} role="alert">{msg.texto}</div>}
        {invitacion && (
          <div>
            <p className="muted">{tr('Texto listo para mandárselo:')}</p>
            <textarea ref={area} className="nota-in" readOnly rows={7} value={invitacion} onFocus={(e) => e.currentTarget.select()} />
            <p><button onClick={() => void copiar()}>{copiado ? tr('Copiado') : tr('Copiar texto')}</button></p>
          </div>
        )}
      </div>

      <p><button onClick={() => void cargar()} disabled={cargando}>{cargando ? tr('Cargando...') : tr('Recargar')}</button></p>
      {error && <div className="error" role="alert">{tr('No se pudo cargar: {error}', { error })}</div>}
      <div className="tabla-caja">
        <table className="sinclic">
          <thead>
            <tr>
              <ThOrden o={orden} k="email" className="izq">{tr('Email')}</ThOrden>
              <ThOrden o={orden} k="creada" title={tr('Cuándo se creó la cuenta.')}>{tr('Creada')}</ThOrden>
              <ThOrden o={orden} k="entrada" title={tr('Última vez que entró en la web.')}>{tr('Última entrada')}</ThOrden>
              <ThOrden o={orden} k="clave" title={tr('Si ya ha usado su clave del addon (ORDENES_CLAVE) para subir datos o bajar órdenes.')}>{tr('Clave del addon')}</ThOrden>
              <ThOrden o={orden} k="ordenes">{tr('Órdenes')}</ThOrden>
              <th className="izq"></th>
            </tr>
          </thead>
          <tbody>
            {ordenados.map((c) => (
              <tr key={c.email}>
                <td className="izq">{c.email} {c.admin && <span className="etiqueta-origen api">{tr('admin')}</span>}</td>
                <td>{horaMadrid.format(new Date(c.creada))}</td>
                <td>{c.ultima_entrada ? tr('hace {t}', { t: duracion(ahora - new Date(c.ultima_entrada).getTime()) }) : <span className="muted">{tr('nunca')}</span>}</td>
                <td>{c.clave_addon_usada ? tr('usada hace {t}', { t: duracion(ahora - new Date(c.clave_addon_usada).getTime()) }) : <span className="muted">{tr('sin usar')}</span>}</td>
                <td>{num(c.ordenes)}</td>
                <td className="izq">
                  {!c.admin && (
                    <button className="peligro" onClick={() => void quitar(c)}>
                      {confirmando === c.email ? tr('Pulsa otra vez para confirmar') : tr('Quitar acceso')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {filas && filas.length === 0 && <tr><td colSpan={6} className="izq muted">{tr('Sin cuentas.')}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted">{tr('Quitar el acceso borra la cuenta y sus datos (órdenes, vigilados, movimientos). No se puede quitar a un administrador.')}</p>
    </section>
  );
}
