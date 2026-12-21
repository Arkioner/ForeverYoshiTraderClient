import { T, tr } from './i18n';

export type CasaId = 113 | 116;

export interface Casa {
  id: CasaId;
  nombre: string;
  comision: number;
}

/** `nombre` se traduce al leerlo (getter), así que sirve tal cual en cualquier pantalla. */
export const CASAS: Record<CasaId, Casa> = {
  113: { id: 113, get nombre() { return tr(T('Horda')); }, comision: 0.05 },
  116: { id: 116, get nombre() { return tr(T('Aguasnegras')); }, comision: 0.15 },
};
export const CASA_IDS: CasaId[] = [113, 116];

export interface Resumen {
  casa: CasaId;
  item: number;
  tipo: 'c' | 'i';
  t_foto: string;
  precio_min: number | null;
  p25: number | null;
  mediana: number | null;
  listadas: number;
  ofertas: number;
  profundidad: number;
  pub_24h: number;
  vend_24h: number;
  cad_24h: number;
  canc_24h: number;
  dud_24h: number;
  oro_24h: number;
  venta_min_24h: number | null;
  venta_max_24h: number | null;
  pub_tot: number;
  vend_tot: number;
  cad_tot: number;
  canc_tot: number;
  dud_tot: number;
  oro_tot: number;
  of_vend_tot: number;
  dias_con_venta: number;
  precio_min_bajo: number | null;
  precio_min_alto: number | null;
  horas_tot: number;
  /** 'juego' si el precio mínimo viene de un escaneo del juego más reciente que la foto de la API */
  fuentePrecio?: 'juego';
  quienPrecio?: string;
  /** precio mínimo que decía la API antes de sustituirlo */
  precioApi?: number | null;
}

export interface PrecioJuego {
  casa: CasaId;
  item: number;
  precio_min: number;
  cantidad: number;
  ofertas: number;
  t: string;
  usuario: string | null;
}

export type Calidad = 'POOR' | 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';

export interface Objeto {
  id: number;
  nombre: string | null;
  /** nombre en inglés (puede ser null) */
  nombre_en?: string | null;
  calidad: Calidad | null;
  clase: string | null;
  subclase: string | null;
  nivel: number | null;
  nivel_req: number | null;
  vendedor: number | null;
  /** precio al que un vendedor VENDE el objeto (cobre); null o 0 = desconocido */
  compra: number | null;
  apilable: boolean | null;
  icono: string | null;
  estado: number | null;
}

export interface EstadoFila {
  casa: CasaId;
  tipo: 'c' | 'i';
  ultima_foto: string;
  resumen: string;
  desde: string;
}

export interface FuenteFila {
  casa: CasaId;
  origen: 'api' | 'juego';
  detalle: string;
  quien: string;
  ultima: string;
  objetos: number;
  subastas: number | null;
}

/** Perfil acumulado de ventas de un objeto (horas ya compactadas): por hora del día, por día de la semana ISO (1 lunes ... 7 domingo) y horas vigiladas. */
export interface Perfil {
  horas: { casa: CasaId; hora: number; vend: number; oro: number }[];
  dias: { casa: CasaId; dow: number; vend: number }[];
  obs: { casa: CasaId; hora: number; dow: number; n: number }[];
  /** Sumas acumuladas por hora (0-23, Madrid): n observaciones, Σ precio relativo × 1000, Σ oferta relativa × 1000. */
  precios: { casa: CasaId; n: number[]; precio: number[]; oferta: number[] }[];
}

export interface HistorialFila {
  casa: CasaId;
  t: string;
  horas: number | null;
  pub: number;
  vend: number;
  cad: number;
  canc: number;
  dud: number;
  oro: number;
  venta_min: number | null;
  venta_max: number | null;
  listadas: number;
  ofertas: number;
  precio_min: number | null;
  p25: number | null;
  mediana: number | null;
  profundidad: number;
}

/** Fila de `web_rebotes`: objeto cuyo precio baja y vuelve a subir en una casa (precios en cobre). */
export interface ReboteFila {
  casa: CasaId;
  item: number;
  dias: number;
  ciclos: number;
  bajo: number;
  alto: number;
  venta_media: number;
  vend_dia: number;
  /** precio medio real de lo vendido en los días en que el precio estaba arriba */
  venta_alta: number;
  /** unidades vendidas por día en esos días */
  vend_alta: number;
  ultimo_pmin: number;
  ultimo_dia: string;
  serie: number[];
}

export type Lado = 'comprar' | 'vender';
export type EstadoOrden = 'activa' | 'hecha' | 'cancelada';

export interface Orden {
  id: number;
  creada: string;
  item: number;
  casa: CasaId;
  lado: Lado;
  precio: number;
  cantidad: number;
  oro_max: number | null;
  caduca: string;
  estado: EstadoOrden;
  hecha: number;
  nota: string | null;
  precio_ref: number | null;
  t_ref: string | null;
}

export interface ParamsOrden {
  item: number;
  casa: CasaId;
  lado: Lado;
  /** precio límite inicial (cobre); si falta, se calcula */
  precio?: number;
  /** cantidad inicial */
  cantidad?: number;
}

export interface VendedorItem {
  item: number;
  precio: number;
  limitado: boolean;
  nota: string | null;
}

export type Sentido = 'baja' | 'sube';

export interface Vigilado {
  usuario?: string;
  item: number;
  /** null = cualquiera de las dos casas */
  casa: CasaId | null;
  /** null = solo favorito */
  precio: number | null;
  sentido: Sentido;
  nota: string | null;
  creado?: string;
}

/** `vendedor_venta` / `vendedor_compra`: operaciones con un vendedor (NPC), sin casa, precio, comisión ni depósito. */
/**
 * Tipos de caja (addon 0.10.15): `botin_oro`, `mision_oro` (ingresos), `reparacion`, `entrenador` (gastos) y los objetos
 * gratis `drop` y `recolecta` (dinero = 0, `item` = id, `n` = unidades; no entran en el balance de caja).
 */
export type TipoBuzon = 'vendida' | 'comprada' | 'caducada' | 'cancelada' | 'vendedor_venta' | 'vendedor_compra'
  | 'botin_oro' | 'mision_oro' | 'reparacion' | 'entrenador' | 'drop' | 'recolecta';

/** Movimiento de subasta leído del buzón del juego (tabla `buzon`, lo sube el addon). Dinero en cobre. */
export interface Buzon {
  /** cuándo llegó a la nube */
  subido?: string;
  /** identificador de la fila (para asignarla a una tanda) */
  id: number;
  usuario?: string;
  pj: string;
  t: string;
  tipo: TipoBuzon;
  nombre: string;
  n: number;
  /** cobre que llegó en el correo (venta) o que se pagó (compra) */
  dinero: number;
  item: number | null;
  casa: CasaId | null;
  precio: number | null;
  /** solo en vendidas: depósito devuelto */
  deposito: number | null;
  /** solo en vendidas: comisión de la casa */
  comision: number | null;
}
