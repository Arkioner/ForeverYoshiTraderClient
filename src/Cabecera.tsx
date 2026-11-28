import type { Datos } from './datos';
import { useSesion } from './contexto';
import { CASAS, CASA_IDS } from './tipos';
import { duracion } from './formato';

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
        {fotos.map((f) => {
          const cls = f.ms < 90 * 60000 ? 'ok' : f.ms < 3 * 3600000 ? 'aviso' : 'mal';
          return (
            <span key={f.id} className="estado" title="Cuándo se tomó la última foto de la casa. Si es vieja, los precios pueden haber cambiado.">
              <span className={`punto ${cls}`} />
              {CASAS[f.id as 113 | 116].nombre}: última foto hace {duracion(f.ms)}
            </span>
          );
        })}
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
