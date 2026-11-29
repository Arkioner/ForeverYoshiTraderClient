import { useEffect, useState } from 'react';
import { useSesion } from './contexto';
import { supabase } from './datos';
import type { Vigilado } from './tipos';
import { tr } from './i18n';

/** Estrella de favoritos: añade o quita el objeto de `vigilado` (sin precio). Optimista, con vuelta atrás si falla. */
export default function Estrella({ item }: { item: number }) {
  const { vigilados, setVigilados, sesion } = useSesion();
  const fav = vigilados.find((v) => v.item === item);
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmar) return;
    const t = setTimeout(() => setConfirmar(false), 6000);
    return () => clearTimeout(t);
  }, [confirmar]);

  const anadir = async () => {
    if (!sesion) return;
    const nuevo: Vigilado = { usuario: sesion.user.id, item, casa: null, precio: null, sentido: 'baja', nota: null };
    setVigilados((p) => [...p.filter((v) => v.item !== item), nuevo]);
    const r = await supabase.from('vigilado').upsert(
      { usuario: sesion.user.id, item, casa: null, precio: null, sentido: 'baja', nota: null },
      { onConflict: 'usuario,item' },
    );
    if (r.error) {
      setVigilados((p) => p.filter((v) => v.item !== item));
      setError(r.error.message);
    }
  };
  const quitar = async (previo: Vigilado) => {
    setConfirmar(false);
    setVigilados((p) => p.filter((v) => v.item !== item));
    const r = await supabase.from('vigilado').delete().eq('item', item);
    if (r.error) {
      setVigilados((p) => (p.some((v) => v.item === item) ? p : [...p, previo]));
      setError(r.error.message);
    }
  };
  const alternar = () => {
    setError(null);
    if (!fav) void anadir();
    else if (fav.precio !== null && !confirmar) setConfirmar(true);
    else void quitar(fav);
  };

  return (
    <span className="estrella-raiz" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="estrella" aria-pressed={!!fav} onClick={alternar}
        aria-label={fav ? tr('Quitar de favoritos') : tr('Añadir a favoritos')}
        title={fav ? (fav.precio !== null ? tr('Vigilado con alerta de precio: pulsa para quitarlo (borra la alerta)') : tr('Favorito: pulsa para quitarlo')) : tr('Añadir a favoritos')}>
        <span className={fav ? 'ambar' : 'muted'}>{fav ? '★' : '☆'}</span>
      </button>
      {confirmar && (
        <span className="estrella-conf" role="alert">
          {tr('Esto borra la alerta.')}{' '}
          <button type="button" className="peligro" onClick={() => fav && void quitar(fav)}>{tr('Quitar')}</button>{' '}
          <button type="button" onClick={() => setConfirmar(false)}>{tr('No')}</button>
        </span>
      )}
      {error && <span className="neg" title={error} role="alert"> {tr('No se pudo guardar')}</span>}
    </span>
  );
}
