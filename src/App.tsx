import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { alCambiarOcupada, cargarDatos, supabase, ErrorPermisos, HASH_INICIAL, type Datos } from './datos';
import { DatosCtx, SesionCtx } from './contexto';
import type { Orden, ParamsOrden, Vigilado } from './tipos';
import Ordenes from './Ordenes';
import FormOrden from './FormOrden';
import Cabecera from './Cabecera';
import { AperturaCtx } from './movil';
import Mercado from './Mercado';
import Inicio from './Inicio';
import Oportunidades from './Oportunidades';
import Fabricar from './PantallaFabricar';
import PaginaObjeto from './PaginaObjeto';
import Guia from './Guia';
import Resultados from './Resultados';
import Vigilados from './Vigilados';
import Actividad from './Actividad';
import Cuentas from './Cuentas';
import Entrar from './Entrar';
import SelectorIdioma from './SelectorIdioma';
import { tr, useIdioma } from './i18n';

type Ruta = { pagina: 'inicio' | 'mercado' | 'fabricar' | 'oportunidades' | 'ordenes' | 'resultados' | 'vigilados' | 'guia' | 'actividad' | 'cuentas' } | { pagina: 'objeto'; id: number };

function leerRuta(): Ruta {
  const h = window.location.hash.replace(/^#\/?/, '');
  const [a, b] = h.split('/');
  if (a === 'fabricar' || a === 'oportunidades' || a === 'ordenes' || a === 'resultados' || a === 'vigilados' || a === 'guia' || a === 'actividad' || a === 'cuentas') return { pagina: a };
  if (a === 'objeto' && /^\d+$/.test(b ?? '')) return { pagina: 'objeto', id: Number(b) };
  if (a === 'mercado') return { pagina: 'mercado' };
  return { pagina: 'inicio' };
}

export default function App() {
  // Al cambiar el idioma, App se vuelve a pintar y con ella todo el árbol; los datos cargados (estado de App) no se tocan.
  useIdioma();
  const [ruta, setRuta] = useState<Ruta>(leerRuta);
  // Cada vez que se entra en una pantalla que sigue montada oculta, sube su contador: sus tablas vuelven al orden por defecto.
  const aperturasRef = useRef<{ pagina: string; n: Record<string, number> }>({ pagina: ruta.pagina, n: {} });
  if (aperturasRef.current.pagina !== ruta.pagina) {
    const n = aperturasRef.current.n;
    aperturasRef.current = { pagina: ruta.pagina, n: { ...n, [ruta.pagina]: (n[ruta.pagina] ?? 0) + 1 } };
  }
  const aperturas = aperturasRef.current.n;
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [ocupada, setOcupada] = useState(false);
  const cargandoRef = useRef(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ahora, setAhora] = useState(Date.now());
  const [sesion, setSesion] = useState<Session | null>(null);
  const [listo, setListo] = useState(false);
  const [errorEnlace, setErrorEnlace] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [admin, setAdmin] = useState(false);
  const [vigilados, setVigilados] = useState<Vigilado[]>([]);
  const [form, setForm] = useState<{ params?: ParamsOrden; editar?: Orden } | null>(null);

  useEffect(() => {
    const f = () => {
      setRuta(leerRuta());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);

  // Sesión: supabase-js procesa primero el hash del enlace mágico; después lo limpiamos y vamos a #mercado.
  useEffect(() => {
    const parametros = new URLSearchParams(HASH_INICIAL.replace(/^#/, ''));
    const trajoSesion = parametros.has('access_token');
    const trajoError = parametros.has('error') || parametros.has('error_description');
    const irAInicio = (hash: string) => {
      window.history.replaceState(null, '', window.location.pathname + window.location.search + hash);
      setRuta(leerRuta());
    };
    if (trajoError) {
      setErrorEnlace(parametros.get('error_description')?.replace(/\+/g, ' ') ?? tr('El enlace no es válido.'));
      irAInicio('');
    }
    let limpiado = false;
    const { data } = supabase.auth.onAuthStateChange((evento, s) => {
      setSesion(s);
      if (trajoSesion && !limpiado && s && (evento === 'SIGNED_IN' || evento === 'INITIAL_SESSION')) {
        limpiado = true;
        irAInicio('#inicio');
      }
    });
    supabase.auth.getSession().then(({ data: d }) => {
      setSesion(d.session);
      setListo(true);
    }).catch(() => setListo(true));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    alCambiarOcupada(setOcupada);
    return () => alCambiarOcupada(null);
  }, []);

  const recargar = useCallback(() => {
    if (cargandoRef.current) return;
    cargandoRef.current = true;
    setCargando(true);
    setError(null);
    cargarDatos()
      .then((d) => {
        setDatos(d);
        setAhora(Date.now());
      })
      .catch((e: unknown) => {
        if (e instanceof ErrorPermisos) {
          setAviso(tr('Tu sesión ha caducado, vuelve a entrar.'));
          void supabase.auth.signOut({ scope: 'local' });
        } else setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        cargandoRef.current = false;
        setCargando(false);
        setOcupada(false);
      });
  }, []);

  const uid = sesion?.user.id;
  useEffect(() => {
    if (uid) {
      setAviso(null);
      recargar();
    } else {
      setDatos(null);
      setError(null);
      setCargando(false);
      setForm(null);
    }
  }, [uid, recargar]);

  const recargarVigilados = useCallback(() => {
    void supabase.from('vigilado').select('*').then((r) => { if (!r.error) setVigilados((r.data ?? []) as Vigilado[]); });
  }, []);
  useEffect(() => {
    if (uid) recargarVigilados(); else setVigilados([]);
  }, [uid, recargarVigilados]);

  useEffect(() => {
    setAdmin(false);
    if (!uid) return;
    let vivo = true;
    void supabase.rpc('web_soy_admin').then((r) => { if (vivo && !r.error && r.data === true) setAdmin(true); });
    return () => { vivo = false; };
  }, [uid]);

  const ctx = datos ? { datos, ahora } : null;
  const ctxSesion = {
    sesion,
    listo,
    errorEnlace,
    version,
    abrirOrden: (p: ParamsOrden) => setForm({ params: p }),
    editarOrden: (o: Orden) => setForm({ editar: o }),
    vigilados,
    recargarVigilados,
    setVigilados,
    salir: () => { void supabase.auth.signOut(); },
  };

  if (!listo) return <div className="cargando">{tr('Comprobando sesión...')}</div>;
  if (!sesion) {
    return (
      <main className="entrada">
        {ruta.pagina === 'guia' ? (
          <>
            <p><SelectorIdioma /><a href="#inicio">{tr('Volver a la entrada')}</a></p>
            <Guia />
          </>
        ) : (
          <Entrar errorEnlace={errorEnlace} aviso={aviso} />
        )}
      </main>
    );
  }

  return (
    <SesionCtx.Provider value={ctxSesion}>
      <Cabecera admin={admin} pagina={ruta.pagina} datos={datos} ahora={ahora} cargando={cargando} onRecargar={recargar} />
      <main>
        {error && (
          <div className="error" role="alert">
            {tr('No se pudieron cargar los datos: {error}', { error })}{' '}
            <button onClick={recargar}>{tr('Reintentar')}</button>
          </div>
        )}
        {!datos && cargando && <div className="cargando">{ocupada ? tr('La base de datos está ocupada, reintentando…') : tr('Cargando datos del mercado...')}</div>}
        {datos && cargando && ocupada && <div className="nota">{tr('La base de datos está ocupada, reintentando…')}</div>}
        {ctx && (
          <DatosCtx.Provider value={ctx}>
            {ruta.pagina === 'inicio' && <Inicio />}
            <div hidden={ruta.pagina !== 'mercado'}><AperturaCtx.Provider value={aperturas.mercado ?? 0}><Mercado activo={ruta.pagina === 'mercado'} /></AperturaCtx.Provider></div>
            <div hidden={ruta.pagina !== 'fabricar'}><AperturaCtx.Provider value={aperturas.fabricar ?? 0}><Fabricar activo={ruta.pagina === 'fabricar'} /></AperturaCtx.Provider></div>
            <div hidden={ruta.pagina !== 'oportunidades'}><AperturaCtx.Provider value={aperturas.oportunidades ?? 0}><Oportunidades /></AperturaCtx.Provider></div>
            {ruta.pagina === 'vigilados' && <Vigilados />}
            {ruta.pagina === 'objeto' && <PaginaObjeto id={ruta.id} />}
          </DatosCtx.Provider>
        )}
        {ruta.pagina === 'ordenes' && <Ordenes datos={datos} ahora={ahora} />}
        {ruta.pagina === 'resultados' && <Resultados datos={datos} ahora={ahora} />}
        {ruta.pagina === 'guia' && <Guia />}
        {ruta.pagina === 'actividad' && admin && <Actividad ahora={ahora} />}
        {ruta.pagina === 'cuentas' && admin && <Cuentas ahora={ahora} />}
      </main>
      {form && datos && (
        <FormOrden
          datos={datos}
          ahora={ahora}
          params={form.params}
          editar={form.editar}
          onCerrar={() => setForm(null)}
          onGuardada={() => {
            const eraNueva = !!form.params;
            setForm(null);
            setVersion((v) => v + 1);
            if (eraNueva) window.location.hash = '#ordenes';
          }}
        />
      )}
    </SesionCtx.Provider>
  );
}
