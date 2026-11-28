import { createContext, useContext } from 'react';
import type { Datos } from './datos';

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
