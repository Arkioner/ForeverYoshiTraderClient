import { useCallback, useEffect, useState } from 'react';
import { supabase } from './datos';
import { horaMadrid } from './formato';

interface EstadoClave {
  creada: string;
  usada: string | null;
}

export default function ClaveAddon() {
  const [estado, setEstado] = useState<EstadoClave | null | undefined>(undefined);
  const [clave, setClave] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiada, setCopiada] = useState(false);
  const [trabajando, setTrabajando] = useState(false);

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('estado_clave_addon');
    if (e) setError(e.message);
    else setEstado(((data ?? []) as EstadoClave[])[0] ?? null);
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  const generar = async () => {
    if (estado && !window.confirm('Generar otra clave invalida la anterior: tendrás que ponerla de nuevo en config.txt. ¿Seguir?')) return;
    setError(null);
    setTrabajando(true);
    const { data, error: e } = await supabase.rpc('nueva_clave_addon');
    setTrabajando(false);
    if (e) { setError(e.message); return; }
    setClave(String(data));
    setCopiada(false);
    void cargar();
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(`ORDENES_CLAVE=${clave}`);
      setCopiada(true);
    } catch {
      setError('No se pudo copiar: selecciona la clave a mano.');
    }
  };

  const fecha = (s: string) => horaMadrid.format(new Date(s));

  return (
    <div className="tarjeta">
      <h3>Conectar con el addon</h3>
      <p>El addon no tiene internet. El programa <b>descargar.ps1</b> de tu PC usa esta clave para bajar tus órdenes y para que tus subidas de datos queden a tu nombre.</p>
      {estado === undefined && !error && <p className="muted">Comprobando...</p>}
      {estado === null && <p className="muted">Todavía no has creado ninguna clave.</p>}
      {estado && (
        <p>
          Clave creada el {fecha(estado.creada)}.{' '}
          {estado.usada ? <>Último uso: {fecha(estado.usada)}.</> : <span className="muted">Aún no se ha usado.</span>}
        </p>
      )}
      {clave && (
        <div className="ok-msg">
          <b>Tu clave (solo se muestra ahora, cópiala):</b>
          <div className="clave">{clave}</div>
          <p>
            Añade esta línea al archivo <code>config.txt</code> de la carpeta del addon ForeverYoshiTrader_API:
          </p>
          <div className="clave">ORDENES_CLAVE={clave}</div>
          <p><button onClick={copiar}>{copiada ? 'Copiada' : 'Copiar línea'}</button></p>
        </div>
      )}
      {error && <div className="error">{error}</div>}
      <button onClick={generar} disabled={trabajando}>{trabajando ? 'Generando...' : 'Generar clave nueva'}</button>
      <p className="muted">Generar otra clave invalida la anterior.</p>
    </div>
  );
}
