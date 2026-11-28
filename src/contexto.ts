import { createContext, useContext, type Dispatch, type SetStateAction } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { Datos } from './datos';
import type { Orden, ParamsOrden, Vigilado } from './tipos';

export interface Ctx {
  datos: Datos;
  ahora: number;
}
export const DatosCtx = createContext<Ctx | null>(null);
export function useDatosCtx(): Ctx {
  const c = useContext(DatosCtx);
  if (!c) throw new Error('Sin datos');
  return c;
}

export interface SesionCtxTipo {
  sesion: Session | null;
  /** false mientras supabase-js procesa la sesión guardada o la del enlace */
  listo: boolean;
  /** mensaje si el enlace mágico venía con error (caducado, ya usado...) */
  errorEnlace: string | null;
  /** sube cada vez que se guarda una orden, para que la lista se recargue */
  version: number;
  abrirOrden: (p: ParamsOrden) => void;
  editarOrden: (o: Orden) => void;
  /** objetos vigilados del usuario (favoritos y alertas) */
  vigilados: Vigilado[];
  recargarVigilados: () => void;
  /** para cambios optimistas de la lista (estrella de favoritos) */
  setVigilados: Dispatch<SetStateAction<Vigilado[]>>;
  salir: () => void;
}
export const SesionCtx = createContext<SesionCtxTipo | null>(null);
export function useSesion(): SesionCtxTipo {
  const c = useContext(SesionCtx);
  if (!c) throw new Error('Sin sesión');
  return c;
}
