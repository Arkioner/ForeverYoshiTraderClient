import { useState } from 'react';
import { useSesion } from './contexto';
import { supabase, type Datos } from './datos';
import EntradaPrecio from './EntradaPrecio';
import { NombreObjeto } from './formato';
import { CASAS, CASA_IDS, type CasaId, type Sentido, type Vigilado } from './tipos';
import { tr } from './i18n';

/** Mini-formulario para vigilar un objeto: favorito (sin precio) o alerta de precio. */
export default function FormVigilar({ datos, item, existente, onCerrar }: { datos: Datos; item: number; existente?: Vigilado; onCerrar: () => void }) {
  const { sesion, recargarVigilados } = useSesion();
  const [casa, setCasa] = useState<CasaId | 0>(existente?.casa ?? 0);
  const [sentido, setSentido] = useState<Sentido>(existente?.sentido ?? 'baja');
  const [precio, setPrecio] = useState(existente?.precio ?? 0);
  const [nota, setNota] = useState(existente?.nota ?? '');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    if (!sesion) return;
    setGuardando(true);
    setError(null);
    const r = await supabase.from('vigilado').upsert(
      { usuario: sesion.user.id, item, casa: casa === 0 ? null : casa, precio: precio > 0 ? precio : null, sentido, nota: nota.trim() || null },
      { onConflict: 'usuario,item' },
    );
    setGuardando(false);
    if (r.error) setError(r.error.message);
    else { recargarVigilados(); onCerrar(); }
  };
  const quitar = async () => {
    setGuardando(true);
    const r = await supabase.from('vigilado').delete().eq('item', item);
    setGuardando(false);
    if (r.error) setError(r.error.message);
    else { recargarVigilados(); onCerrar(); }
  };

  return (
    <div className="fondo-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="modal" role="dialog" aria-label={tr('Vigilar objeto')}>
        <h2>{tr('Vigilar')}</h2>
        <p><NombreObjeto id={item} objeto={datos.objetos.get(item)} /></p>
        <label className="campo">{tr('Casa')}
          <select value={casa} onChange={(e) => setCasa(Number(e.target.value) as CasaId | 0)}>
            <option value={0}>{tr('Cualquiera')}</option>
            {CASA_IDS.map((c) => <option key={c} value={c}>{CASAS[c].nombre}</option>)}
          </select>
        </label>
        <label className="campo">{tr('Avísame cuando el precio mínimo')}
          <select value={sentido} onChange={(e) => setSentido(e.target.value as Sentido)}>
            <option value="baja">{tr('baje de')}</option>
            <option value="sube">{tr('suba de')}</option>
          </select>
        </label>
        <EntradaPrecio inicial={existente?.precio ?? 0} onCambio={setPrecio} etiqueta={tr('Precio (vacío o 0 = solo favorito, sin alerta)')} />
        <label className="campo">{tr('Nota (opcional)')}
          <input type="text" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} />
        </label>
        {error && <div className="error">{error}</div>}
        <div className="modal-pie">
          {existente && <button className="peligro" onClick={quitar} disabled={guardando}>{tr('Quitar')}</button>}
          <button onClick={onCerrar}>{tr('Cancelar')}</button>
          <button className="primario" onClick={guardar} disabled={guardando}>{guardando ? tr('Guardando...') : tr('Guardar')}</button>
        </div>
      </div>
    </div>
  );
}
