import { useEffect, useRef, useState } from 'react';
import type { Datos } from './datos';
import { useSesion } from './contexto';
import { CASAS, CASA_IDS } from './tipos';
import { duracion, num } from './formato';

const PESTANAS = [
  ['mercado', 'Mercado'],
  ['fabricar', 'Fabricar'],
  ['oportunidades', 'Oportunidades'],
  ['ordenes', 'Órdenes'],
  ['guia', 'Guía'],
] as const;

interface Props {
  admin: boolean;
  pagina: string;
  datos: Datos | null;
  ahora: number;
  cargando: boolean;
  onRecargar: () => void;
}

function claseEdad(ms: number) {
  return ms < 90 * 60000 ? 'ok' : ms < 3 * 3600000 ? 'aviso' : 'mal';
}

function CasaFuentes({ id, ms, datos, ahora }: { id: number; ms: number; datos: Datos; ahora: number }) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLSpanElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const clic = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierto(false);
        boton.current?.focus();
      }
    };
    document.addEventListener('mousedown', clic);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('mousedown', clic);
      document.removeEventListener('keydown', tecla);
    };
  }, [abierto]);
  const filas = datos.fuentes?.filter((f) => f.casa === id);
  return (
    <span className="fuentes-raiz" ref={raiz}>
      <button
        ref={boton}
        type="button"
        className="estado estado-boton"
        aria-expanded={abierto}
        aria-haspopup="true"
        onClick={() => setAbierto((a) => !a)}
        title="Cuándo se tomó la última foto de la casa. Si es vieja, los precios pueden haber cambiado. Pulsa para ver las fuentes de datos."
      >
        <span className={`punto ${claseEdad(ms)}`} />
        {CASAS[id as 113 | 116].nombre}: última foto hace {duracion(ms)} <span aria-hidden="true">▾</span>
      </button>
      {abierto && (
        <div className="fuentes-pop" role="region" aria-label={`Fuentes de datos de ${CASAS[id as 113 | 116].nombre}`}>
          {!filas ? (
            <p className="muted">No se pudieron cargar las fuentes</p>
          ) : filas.length === 0 ? (
            <p className="muted">Sin fuentes registradas.</p>
          ) : (
            <table>
              <thead>
                <tr><th>Fuente</th><th>Última actualización</th><th className="num">Objetos</th><th className="num">Subastas</th></tr>
              </thead>
              <tbody>
                {filas.map((f, i) => {
                  const t = new Date(f.ultima).getTime();
                  return (
                    <tr key={i}>
                      <td>
                        <span className={`etiqueta-origen ${f.origen}`}>{f.origen === 'api' ? 'API' : 'Juego'}</span>{' '}
                        {f.quien} <span className="muted">{f.detalle}</span>
                      </td>
                      <td title={new Date(t).toLocaleString('es-ES')}>
                        <span className={`punto ${claseEdad(ahora - t)}`} /> hace {duracion(ahora - t)}
                      </td>
                      <td className="num">{num(f.objetos, 0)}</td>
                      <td className="num">{f.subastas === null ? '—' : num(f.subastas, 0)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="muted fuentes-pie">La API de Blizzard publica una foto cada hora. Los escaneos del juego los sube el programa del PC de cada jugador.</p>
        </div>
      )}
    </span>
  );
}

export default function Cabecera({ admin, pagina, datos, ahora, cargando, onRecargar }: Props) {
  const { sesion, salir } = useSesion();
  let historicoH: number | null = null;
  const fotos: { id: number; ms: number }[] = [];
  if (datos && datos.estado.length) {
    const desde = Math.min(...datos.estado.map((e) => new Date(e.desde).getTime()));
    historicoH = (ahora - desde) / 3600000;
    for (const id of CASA_IDS) {
      const filas = datos.estado.filter((e) => e.casa === id);
      if (filas.length) fotos.push({ id, ms: ahora - Math.min(...filas.map((e) => new Date(e.ultima_foto).getTime())) });
    }
  }
  return (
    <header className="cabecera">
      <div className="cabecera-fila">
        <h1 className="titulo">Forever Yoshi Trader</h1>
        <nav className="pestanas">
          {(admin ? [...PESTANAS, ['actividad', 'Actividad'] as const] : PESTANAS).map(([k, t]) => (
            <a key={k} href={`#${k}`} className={pagina === k || (k === 'mercado' && pagina === 'objeto') ? 'activa' : ''}>
              {t}
            </a>
          ))}
        </nav>
        <span className="usuario">
          {sesion && (
            <>
              <span className="muted" title="Sesión iniciada">{sesion.user.email}</span>
              <button onClick={salir}>Salir</button>
            </>
          )}
        </span>
      </div>
      <div className="banda">
        {datos && fotos.map((f) => <CasaFuentes key={f.id} id={f.id} ms={f.ms} datos={datos} ahora={ahora} />)}
        {historicoH !== null && (
          <span title="Cuánto tiempo llevamos guardando datos.">Histórico: {Math.round(historicoH)} h</span>
        )}
        {historicoH !== null && historicoH < 72 && (
          <span className="aviso">Hay pocos datos todavía: las cifras por día pueden variar mucho</span>
        )}
        <button onClick={onRecargar} disabled={cargando}>{cargando ? 'Cargando...' : 'Recargar'}</button>
      </div>
    </header>
  );
}
