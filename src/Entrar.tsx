import { useState, type FormEvent } from 'react';
import { supabase } from './datos';
import SelectorIdioma from './SelectorIdioma';
import { tr, trx } from './i18n';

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
      setError(tr('Ese email no tiene acceso.'));
    else setError(tr('No se pudo enviar el enlace: {m}', { m: err.message }));
  };

  return (
    <div className="tarjeta">
      <SelectorIdioma />
      <h2>{tr('Forever Yoshi Trader')}</h2>
      {aviso && <div className="error" role="alert">{aviso}</div>}
      {errorEnlace && <div className="error">{tr('El enlace no ha funcionado: {motivo} Pide uno nuevo.', { motivo: errorEnlace })}</div>}
      <p>{tr('Análisis de las subastas de WoW Forever. Entra con tu email para verlas; solo pueden entrar quienes ya tienen cuenta.')}</p>
      {estado === 'enviado' ? (
        <div className="ok-msg">{trx('Te hemos enviado un enlace a {email}. Ábrelo en este mismo navegador para entrar. Si no llega en unos minutos, mira en spam.', { email: <b>{email}</b> })}</div>
      ) : (
        <form className="formulario" onSubmit={enviar}>
          <label>{tr('Email')}
            <input type="text" inputMode="email" autoComplete="email" placeholder={tr('tu@email.com')} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <div><button className="primario" type="submit" disabled={estado === 'enviando' || !/^\S+@\S+\.\S+$/.test(email.trim())}>
            {estado === 'enviando' ? tr('Enviando...') : tr('Enviar enlace')}
          </button></div>
          <span className="muted">{tr('Te enviamos un enlace para entrar.')}</span>
        </form>
      )}
      {error && <div className="error" role="alert">{error}</div>}
      <p className="muted"><a href="#guia">{tr('Qué es esto (Guía)')}</a></p>
    </div>
  );
}

