import { useEffect, useMemo, useState } from 'react';
import { useDatosCtx } from './contexto';
import { calcularDemanda, primerUso, unasTexto, ventasDiaTotal, type Demanda } from './demanda';
import { nombreObjeto } from './formato';
import { cargarRecetas, recetasQueUsan } from './recetasTodas';
import { tr, trx } from './i18n';

/** true cuando el JSON de recetas de todas las profesiones ya está cargado (lo pide al montarse). */
function useRecetasListas(): boolean {
  const [listo, setListo] = useState(false);
  useEffect(() => {
    let vivo = true;
    cargarRecetas().then(() => vivo && setListo(true)).catch(() => { /* sin recetas: no se muestra nada */ });
    return () => { vivo = false; };
  }, []);
  return listo;
}

function useDemanda(id: number, listo: boolean): Demanda | null {
  const { datos } = useDatosCtx();
  return useMemo(() => (listo ? calcularDemanda(id, recetasQueUsan(id), (p) => ventasDiaTotal(p, datos.porCasa)) : null), [id, listo, datos]);
}

/** Columna "Para qué" del mercado: el primer producto para el que se compra. */
export function ParaQueCelda({ id }: { id: number }) {
  const { datos } = useDatosCtx();
  const d = useDemanda(id, useRecetasListas());
  if (!d) return <span className="muted">...</span>;
  const t = primerUso(d, (p) => nombreObjeto(p, datos.objetos.get(p)) ?? `#${p}`);
  return t ? <>{t}</> : <span className="muted">-</span>;
}

/** En la página de un objeto: para qué se compra (automático). */
export default function ParaQue({ id }: { id: number }) {
  const { datos } = useDatosCtx();
  const d = useDemanda(id, useRecetasListas());

  const enlace = (p: number) => <a key={p} href={`#objeto/${p}`} className="enlace-objeto">{nombreObjeto(p, datos.objetos.get(p)) ?? `#${p}`}</a>;
  let frase: React.ReactNode = null;
  if (d && d.recetas > 0) {
    if (d.usos.length === 0) {
      frase = d.recetas === 1 ? tr('Se usa en 1 receta, pero no se vende apenas.') : tr('Se usa en {n} recetas, pero ninguna se vende apenas.', { n: d.recetas });
    } else {
      const top = d.usos.slice(0, 3);
      const primero = trx('{nombre} ({prof}; se venden unas {n} al día)', { nombre: enlace(top[0].producto), prof: tr(top[0].profesion), n: unasTexto(top[0].ventasDia) });
      const resto = top.slice(1).map((u) => enlace(u.producto));
      const lista = resto.length === 0 ? primero : resto.length === 1 ? trx('{a} y {b}', { a: primero, b: resto[0] }) : trx('{a}, {b} y {c}', { a: primero, b: resto[0], c: resto[1] });
      frase = trx('Se compra sobre todo para fabricar {lista}.', { lista });
    }
  }

  return frase ? <p>{frase}</p> : null;
}
