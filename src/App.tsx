import { useCallback, useEffect, useState } from 'react';
import { cargarDatos, type Datos } from './datos';
import { DatosCtx } from './contexto';
import Cabecera from './Cabecera';
import Mercado from './Mercado';
import Oportunidades from './Oportunidades';
import PaginaObjeto from './PaginaObjeto';
import Guia from './Guia';

type Ruta = { pagina: 'mercado' | 'oportunidades' | 'guia' } | { pagina: 'objeto'; id: number };

function leerRuta(): Ruta {
  const h = window.location.hash.replace(/^#\/?/, '');
  const [a, b] = h.split('/');
  if (a === 'oportunidades' || a === 'guia') return { pagina: a };
  if (a === 'objeto' && /^\d+$/.test(b ?? '')) return { pagina: 'objeto', id: Number(b) };
  return { pagina: 'mercado' };
}

export default function App() {
  const [ruta, setRuta] = useState<Ruta>(leerRuta);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ahora, setAhora] = useState(Date.now());

  useEffect(() => {
    const f = () => {
      setRuta(leerRuta());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const recargar = useCallback(() => {
    setCargando(true);
    setError(null);
    cargarDatos()
      .then((d) => {
        setDatos(d);
        setAhora(Date.now());
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setCargando(false));
  }, []);

  useEffect(recargar, [recargar]);

  const ctx = datos ? { datos, ahora } : null;

  return (
    <>
      <Cabecera pagina={ruta.pagina} datos={datos} ahora={ahora} cargando={cargando} onRecargar={recargar} />
      <main>
        {error && (
          <div className="error" role="alert">
            No se pudieron cargar los datos: {error}{' '}
            <button onClick={recargar}>Reintentar</button>
          </div>
        )}
        {!datos && cargando && <div className="cargando">Cargando datos del mercado...</div>}
        {ctx && (
          <DatosCtx.Provider value={ctx}>
            <div hidden={ruta.pagina !== 'mercado'}><Mercado /></div>
            <div hidden={ruta.pagina !== 'oportunidades'}><Oportunidades /></div>
            {ruta.pagina === 'objeto' && <PaginaObjeto id={ruta.id} />}
          </DatosCtx.Provider>
        )}
        {ruta.pagina === 'guia' && <Guia />}
      </main>
    </>
  );
}
