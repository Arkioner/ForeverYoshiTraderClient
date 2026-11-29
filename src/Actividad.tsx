import { useCallback, useEffect, useState } from 'react';
import { useSesion } from './contexto';
import { supabase } from './datos';
import { duracion, horaMadrid, num } from './formato';
import { tr } from './i18n';

interface Fila {
  usuario: string;
  cuenta: string | null;
  subidas: number;
  primera: string;
  ultima: string;
  envios: number;
  nuevos: number;
  subidas_24h: number;
  nuevos_24h: number;
}

export default function Actividad({ ahora }: { ahora: number }) {
  const { sesion } = useSesion();
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const uid = sesion?.user.id;

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    const r = await supabase.rpc('web_actividad');
    setCargando(false);
    if (r.error) setError(r.error.message);
    else setFilas((r.data ?? []) as Fila[]);
  }, []);
  useEffect(() => { if (uid) void cargar(); }, [uid, cargar]);

  return (
    <section>
      <h2>{tr('Quién sube datos desde el juego')}</h2>
      <p className="muted">{tr('Cada subida la hace el programa del PC (descargar.ps1) con el nombre USUARIO de config.txt o, si usa la clave de la web, a nombre de su cuenta.')}</p>
      <p><button onClick={() => void cargar()} disabled={cargando}>{cargando ? tr('Cargando...') : tr('Recargar')}</button></p>
      {error && <div className="error" role="alert">{tr('No se pudo cargar: {error}', { error })}</div>}
      <div className="tabla-caja">
        <table className="sinclic">
          <thead>
            <tr>
              <th className="izq">{tr('Usuario')}</th>
              <th className="izq" title={tr('Cuenta de la web a la que está ligada la subida (por la clave ORDENES_CLAVE).')}>{tr('Cuenta')}</th>
              <th title={tr('Cuándo fue la última subida de ese usuario.')}>{tr('Última subida')}</th>
              <th>{tr('Subidas')}</th>
              <th>{tr('Datos nuevos')}</th>
              <th>{tr('Subidas 24 h')}</th>
              <th>{tr('Datos nuevos 24 h')}</th>
              <th title={tr('Primera subida registrada.')}>{tr('Desde')}</th>
            </tr>
          </thead>
          <tbody>
            {(filas ?? []).map((f) => {
              const ms = ahora - new Date(f.ultima).getTime();
              const cls = ms < 24 * 3600000 ? 'verde' : ms < 3 * 86400000 ? 'ambar' : 'muted';
              return (
                <tr key={f.usuario + "|" + (f.cuenta ?? "")}>
                  <td className="izq">{f.usuario}</td>
                  <td className="izq">{f.cuenta ?? <span className="muted">{tr('sin clave de la web')}</span>}</td>
                  <td className={cls}>{tr('hace {t}', { t: duracion(ms) })}</td>
                  <td>{num(f.subidas)}</td>
                  <td>{num(f.nuevos)}</td>
                  <td>{num(f.subidas_24h)}</td>
                  <td>{num(f.nuevos_24h)}</td>
                  <td>{horaMadrid.format(new Date(f.primera))}</td>
                </tr>
              );
            })}
            {filas && filas.length === 0 && <tr><td colSpan={8} className="izq muted">{tr('Todavía no hay subidas.')}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
