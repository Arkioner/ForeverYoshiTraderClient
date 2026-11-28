import { useState, type FormEvent } from 'react';
import { supabase } from './datos';

export default function Entrar({ errorEnlace, aviso }: { errorEnlace: string | null; aviso: string | null }) {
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
      <h2>Forever Yoshi Trader</h2>
      {aviso && <div className="error" role="alert">{aviso}</div>}
      {errorEnlace && <div className="error">El enlace no ha funcionado: {errorEnlace} Pide uno nuevo.</div>}
      <p>Análisis de las subastas de WoW Forever. Entra con tu email para verlas; solo pueden entrar quienes ya tienen cuenta.</p>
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
      <p className="muted"><a href="#guia">Qué es esto (Guía)</a></p>
    </div>
  );
}

