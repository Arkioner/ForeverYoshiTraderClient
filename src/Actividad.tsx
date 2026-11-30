import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSesion } from './contexto';
import { supabase } from './datos';
import { duracion, horaMadrid, num } from './formato';
import { T, tr } from './i18n';
import { ThOrden, useOrden } from './movil';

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

  const items = useMemo(() => filas ?? [], [filas]);
  const t = (x: string) => new Date(x).getTime();
  const { ordenados, orden } = useOrden(items, [
    { k: 'usuario', titulo: T('Usuario'), valor: (f: Fila) => f.usuario.toLowerCase(), desc: false },
    { k: 'cuenta', titulo: T('Cuenta'), valor: (f: Fila) => f.cuenta?.toLowerCase() ?? null, desc: false },
    { k: 'ultima', titulo: T('Última subida'), valor: (f: Fila) => t(f.ultima) },
    { k: 'subidas', titulo: T('Subidas'), valor: (f: Fila) => f.subidas },
    { k: 'nuevos', titulo: T('Datos nuevos'), valor: (f: Fila) => f.nuevos },
    { k: 'subidas24', titulo: T('Subidas 24 h'), valor: (f: Fila) => f.subidas_24h },
    { k: 'nuevos24', titulo: T('Datos nuevos 24 h'), valor: (f: Fila) => f.nuevos_24h },
    { k: 'desde', titulo: T('Desde'), valor: (f: Fila) => t(f.primera) },
  ], '');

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
              <ThOrden o={orden} k="usuario" className="izq">{tr('Usuario')}</ThOrden>
              <ThOrden o={orden} k="cuenta" className="izq" title={tr('Cuenta de la web a la que está ligada la subida (por la clave ORDENES_CLAVE).')}>{tr('Cuenta')}</ThOrden>
              <ThOrden o={orden} k="ultima" title={tr('Cuándo fue la última subida de ese usuario.')}>{tr('Última subida')}</ThOrden>
              <ThOrden o={orden} k="subidas">{tr('Subidas')}</ThOrden>
              <ThOrden o={orden} k="nuevos">{tr('Datos nuevos')}</ThOrden>
              <ThOrden o={orden} k="subidas24">{tr('Subidas 24 h')}</ThOrden>
              <ThOrden o={orden} k="nuevos24">{tr('Datos nuevos 24 h')}</ThOrden>
              <ThOrden o={orden} k="desde" title={tr('Primera subida registrada.')}>{tr('Desde')}</ThOrden>
            </tr>
          </thead>
          <tbody>
            {ordenados.map((f) => {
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
