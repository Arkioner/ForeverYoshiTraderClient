import { useEffect, useRef, useState } from 'react';
import type { Datos } from './datos';
import { useSesion } from './contexto';
import { CASAS } from './tipos';
import { Precio, duracion, fechaLarga, nombreObjeto, num } from './formato';
import SelectorIdioma from './SelectorIdioma';
import { alertasQueSaltan, claseEdad, estadoDatos, fuentesParadas } from './calculos';
import { T, tr, trx } from './i18n';
import { ThOrden, useOrden } from './movil';

const PESTANAS = [
  ['inicio', T('Inicio')],
  ['mercado', T('Mercado')],
  ['fabricar', T('Fabricar')],
  ['oportunidades', T('Oportunidades')],
  ['ordenes', T('Órdenes')],
  ['resultados', T('Resultados')],
  ['vigilados', T('Vigilados')],
  ['guia', T('Guía')],
] as const;

interface Props {
  admin: boolean;
  pagina: string;
  datos: Datos | null;
  ahora: number;
  cargando: boolean;
  onRecargar: () => void;
}

function Campana({ datos, ahora }: { datos: Datos; ahora: number }) {
  const { vigilados } = useSesion();
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const clic = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierto(false);
    };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('mousedown', clic);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('mousedown', clic);
      document.removeEventListener('keydown', tecla);
    };
  }, [abierto]);
  const saltan = alertasQueSaltan(vigilados, datos.porCasa);
  return (
    <span className="campana-raiz" ref={raiz}>
      <button type="button" className="estado-boton" aria-expanded={abierto} aria-haspopup="true" onClick={() => setAbierto((a) => !a)}
        title={tr('Alertas de precio de tus objetos vigilados que saltan ahora.')}>
        <span aria-hidden="true">🔔</span>
        {saltan.length > 0 && <span className="insignia">{saltan.length}</span>}
      </button>
      {abierto && (
        <div className="campana-pop" role="region" aria-label={tr('Alertas que saltan')}>
          {saltan.length === 0 ? <p className="muted" style={{ margin: 0 }}>{tr('Ninguna alerta salta ahora.')} <a href="#vigilados" onClick={() => setAbierto(false)}>{tr('Ver vigilados')}</a></p> : (
            <ul>
              {saltan.map((e) => (
                <li key={e.v.item}>
                  <a href={`#objeto/${e.v.item}`} onClick={() => setAbierto(false)}>{nombreObjeto(e.v.item, datos.objetos.get(e.v.item))}</a>{' '}
                  <span className="muted">({tr('{casa}, dato de hace {t}', { casa: e.casa ? CASAS[e.casa].nombre : '-', t: e.t ? duracion(ahora - new Date(e.t).getTime()) : '?' })})</span>
                  <div>
                    {trx(e.v.sentido === 'baja' ? 'Ahora {actual} · objetivo bajar de {precio}' : 'Ahora {actual} · objetivo subir de {precio}', { actual: <Precio v={e.actual} />, precio: <Precio v={e.v.precio} /> })}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </span>
  );
}

type FilaFuente = NonNullable<Datos['fuentes']>[number];

function TablaFuentes({ filas, ahora }: { filas: FilaFuente[]; ahora: number }) {
  const { ordenados: ordenadas, orden } = useOrden(filas, [
    { k: 'fuente', titulo: T('Fuente'), valor: (f: FilaFuente) => `${f.origen} ${f.quien} ${f.detalle ?? ''}`.toLowerCase(), desc: false },
    { k: 'ultima', titulo: T('Última actualización'), valor: (f: FilaFuente) => new Date(f.ultima).getTime() },
    { k: 'objetos', titulo: T('Objetos'), valor: (f: FilaFuente) => f.objetos },
    { k: 'subastas', titulo: T('Subastas'), valor: (f: FilaFuente) => f.subastas },
  ], '');
  return (
    <table>
      <thead>
        <tr>
        <ThOrden o={orden} k="fuente">{tr('Fuente')}</ThOrden>
        <ThOrden o={orden} k="ultima">{tr('Última actualización')}</ThOrden>
        <ThOrden o={orden} k="objetos" className="num">{tr('Objetos')}</ThOrden>
        <ThOrden o={orden} k="subastas" className="num">{tr('Subastas')}</ThOrden>
      </tr>
      </thead>
      <tbody>
        {ordenadas.map((f, i) => {
          const t = new Date(f.ultima).getTime();
          return (
            <tr key={i}>
              <td>
                <span className={`etiqueta-origen ${f.origen}`}>{f.origen === 'api' ? 'API' : tr('Juego')}</span>{' '}
                {f.quien} <span className="muted">{f.detalle}</span>
              </td>
              <td title={fechaLarga(t)}>
                <span className={`punto ${claseEdad(ahora - t)}`} /> {tr('hace {t}', { t: duracion(ahora - t) })}
              </td>
              <td className="num">{num(f.objetos, 0)}</td>
              <td className="num">{f.subastas === null ? '—' : num(f.subastas, 0)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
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
        title={tr('Cuándo se tomó la última foto de la casa. Si es vieja, los precios pueden haber cambiado. Pulsa para ver las fuentes de datos.')}
      >
        <span className={`punto ${claseEdad(ms)}`} />
        {CASAS[id as 113 | 116].nombre}: <span className="solo-ancho">{tr('última foto hace {t}', { t: duracion(ms) })}</span><span className="solo-estrecho">{duracion(ms)}</span> <span className="solo-ancho" aria-hidden="true">▾</span>
      </button>
      {abierto && (
        <div className="fuentes-pop" role="region" aria-label={tr('Fuentes de datos de {casa}', { casa: CASAS[id as 113 | 116].nombre })}>
          {!filas ? (
            <p className="muted">{tr('No se pudieron cargar las fuentes')}</p>
          ) : filas.length === 0 ? (
            <p className="muted">{tr('Sin fuentes registradas.')}</p>
          ) : (
            <TablaFuentes filas={filas} ahora={ahora} />
          )}
          <p className="muted fuentes-pie">{tr('La API de Blizzard publica una foto cada hora. Los escaneos del juego los sube el programa del PC de cada jugador.')}</p>
        </div>
      )}
    </span>
  );
}

/** Aviso rojo bajo la cabecera cuando alguna fuente de la API lleva más de 3 h sin entrar. */
function AvisoFuentes({ datos, ahora }: { datos: Datos; ahora: number }) {
  const { paradas, todas } = fuentesParadas(datos.estado, ahora);
  if (!paradas.length) return null;
  return (
    <div className="aviso-fuentes" role="alert">
      <b>{todas ? tr('No están entrando datos de la API de Blizzard.') : tr('Hay datos de la API de Blizzard que no están entrando.')}</b>
      <ul>
        {paradas.map((f) => (
          <li key={`${f.casa}${f.tipo}`}>
            {tr('{casa}, {tipo}: última foto hace {t}', {
              casa: CASAS[f.casa].nombre,
              tipo: f.tipo === 'c' ? tr('apilables (materiales, consumibles)') : tr('objetos sueltos (equipo, recetas)'),
              t: duracion(f.ms),
            })}
          </li>
        ))}
      </ul>
      <span>
        {todas
          ? tr('Si el PC o Docker han estado apagados, se pone al día solo en unos minutos. Si sigue así, hay que revisarlo.')
          : tr('Los precios y ventas de esos objetos son viejos aunque el resto esté al día. Esa fuente está atascada y hay que revisarla.')}
      </span>
    </div>
  );
}

export default function Cabecera({ admin, pagina, datos, ahora, cargando, onRecargar }: Props) {
  const { sesion, salir } = useSesion();
  const { fotos, historicoH } = estadoDatos(datos?.estado ?? [], ahora);
  const nav = useRef<HTMLElement>(null);
  // La pestaña activa siempre visible dentro de la fila con scroll propio (móvil).
  useEffect(() => {
    const a = nav.current?.querySelector<HTMLElement>('a.activa');
    if (!a || !nav.current) return;
    a.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [pagina, admin]);
  return (
    <header className="cabecera">
      <div className="cabecera-fila">
        <h1 className="titulo">{tr('Forever Yoshi Trader')}</h1>
        <nav className="pestanas" ref={nav}>
          {(admin ? [...PESTANAS, ['actividad', T('Actividad')] as const, ['cuentas', T('Cuentas')] as const] : PESTANAS).map(([k, t]) => (
            <a key={k} href={`#${k}`} className={pagina === k || (k === 'mercado' && pagina === 'objeto') ? 'activa' : ''}>
              {tr(t)}
            </a>
          ))}
        </nav>
        <span className="usuario">
          {sesion && (
            <>
              <SelectorIdioma />
              <span className="muted" title={tr('Sesión iniciada')}>{sesion.user.email}</span>
              <button onClick={salir}>{tr('Salir')}</button>
            </>
          )}
        </span>
      </div>
      <div className="banda">
        {datos && fotos.map((f) => <CasaFuentes key={f.id} id={f.id} ms={f.ms} datos={datos} ahora={ahora} />)}
        {datos && <Campana datos={datos} ahora={ahora} />}
        {historicoH !== null && (
          <span title={tr('Cuánto tiempo llevamos guardando datos.')}><span className="solo-ancho">{tr('Histórico')}</span><span className="solo-estrecho">{tr('Hist.')}</span><span className="solo-ancho">:</span> {tr('{n} h', { n: Math.round(historicoH) })}</span>
        )}
        {historicoH !== null && historicoH < 72 && (
          <span className="aviso" title={tr('Hay pocos datos todavía: las cifras por día pueden variar mucho')}><span className="solo-ancho">{tr('Hay pocos datos todavía: las cifras por día pueden variar mucho')}</span><span className="solo-estrecho">{tr('⚠ pocos datos')}</span></span>
        )}
        <button onClick={onRecargar} disabled={cargando} aria-label={tr('Recargar datos')} title={tr('Recargar datos')}>
          <span className="solo-ancho">{cargando ? tr('Cargando...') : tr('Recargar')}</span><span className="solo-estrecho" aria-hidden="true">{cargando ? '…' : '↻'}</span>
        </button>
      </div>
      {datos && <AvisoFuentes datos={datos} ahora={ahora} />}
    </header>
  );
}
