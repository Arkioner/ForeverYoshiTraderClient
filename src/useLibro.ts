import { useCallback, useEffect, useRef, useState } from 'react';
import { cargarLibro } from './datos';
import type { Libro } from './libro';
import { unirLibros } from './libro';
import type { EstadoCarga } from './PantallaFabricar';

/**
 * Libro de ofertas reales de los objetos dados (por tandas de 200). Al cambiar la lista solo pide los que faltan
 * (con una pequeña espera, para no pedir mientras se escribe en un filtro); `actualizar` vuelve a pedirlos todos.
 */
export function useLibro(ids: number[]) {
  const [libro, setLibro] = useState<Libro | null>(null);
  const [estado, setEstado] = useState<EstadoCarga>(ids.length ? 'cargando' : 'ok');
  const [error, setError] = useState<string | null>(null);
  const actual = useRef<Libro | null>(null);
  const peticion = useRef(0);
  const clave = ids.join(',');
  const idsRef = useRef(ids);
  idsRef.current = ids;

  const cargar = useCallback(async (todos: boolean) => {
    const lista = idsRef.current;
    const faltan = todos ? lista : lista.filter((id) => !actual.current?.items.has(id));
    if (faltan.length === 0) return;
    const n = ++peticion.current;
    setEstado('cargando');
    setError(null);
    try {
      const nuevo = await cargarLibro(faltan);
      if (n !== peticion.current) return;
      const l = todos || !actual.current ? nuevo : unirLibros([actual.current, nuevo]);
      actual.current = l;
      setLibro(l);
      setEstado('ok');
    } catch (e) {
      if (n !== peticion.current) return;
      setError(e instanceof Error ? e.message : String(e));
      setEstado('error');
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void cargar(false), actual.current ? 400 : 0);
    return () => window.clearTimeout(t);
  }, [clave, cargar]);

  const actualizar = useCallback(() => cargar(true), [cargar]);
  return { libro, estado, error, actualizar };
}
