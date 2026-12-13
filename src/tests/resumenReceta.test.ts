import { afterEach, describe, expect, it } from 'vitest';
import type { CosteMat, OpcionVenta, Receta } from '../fabricar';
import { setIdioma } from '../i18n';
import { textoResumenReceta } from '../resumenReceta';

const NOMBRES: Record<number, string> = { 1: 'Peacebloom', 2: 'Empty Vial', 3: 'Silverleaf', 100: 'Minor Healing Potion' };
const nombre = (id: number) => NOMBRES[id] ?? `#${id}`;

const receta = (o: Partial<Receta> = {}): Receta => ({
  hechizo: 1, skill: 1, producto: 100, cantidad: 1, mats: [], amarillo: 1, gris: 1, objetoReceta: false, costeInstructor: false,
  costeVendedor: false, seLiga: false, nombreEn: '', transmutacion: false, ...o,
});
const mat = (id: number, n: number, origen: CosteMat['origen'], precio: number): CosteMat => ({ id, n, origen, precio, coste: precio, profundidad: 10, resumen: null });
const opcion = (o: Partial<OpcionVenta> = {}): OpcionVenta => ({
  casa: 113, mats: [mat(1, 2, 113, 1230), mat(2, 1, 'vendedor', 4), mat(3, 1, 116, 1000)], costeUnidad: 3504, precioVenta: 12000, ventaNeta: 11400,
  beneficioUnidad: 7896, margen: 2.25, ventasDia: 10, maxDia: 2, topeMat: 5, unidades: 2, oroDia: 0, inversion: 0,
  producto: {} as OpcionVenta['producto'], fiab: 'alta' as OpcionVenta['fiab'], viejo: false, orientativo: false, ...o,
});

afterEach(() => setIdioma('es'));

describe('textoResumenReceta', () => {
  it('compra con vendedor, subasta y correo, vende y da el beneficio', () => {
    expect(textoResumenReceta(receta(), opcion(), nombre)).toBe(
      'Compra 2 × Peacebloom a 12p 30c en Horda, 1 × Empty Vial a 4c en el vendedor y 1 × Silverleaf a 10p en Aguasnegras (por correo). ' +
      'Fabrica 1 × Minor Healing Potion (coste 35p 4c) y véndela en Horda a 1o 20p: cobras 1o 14p tras la comisión del 5 %. ' +
      'Beneficio neto: 78p 96c por unidad (+225 %).',
    );
  });
  it('con una sola compra no lleva conectores', () => {
    const t = textoResumenReceta(receta(), opcion({ mats: [mat(2, 3, 'vendedor', 4)] }), nombre);
    expect(t.startsWith('Compra 3 × Empty Vial a 4c en el vendedor. Fabrica')).toBe(true);
  });
  it('pérdida: dice pérdida neta con el valor absoluto y margen negativo', () => {
    const t = textoResumenReceta(receta(), opcion({ beneficioUnidad: -500, margen: -0.1 }), nombre);
    expect(t).toContain('Pérdida neta: 5p por unidad (-10 %).');
    expect(t).not.toContain('Beneficio neto');
  });
  it('cantidad > 1: habla por unidad', () => {
    const t = textoResumenReceta(receta({ cantidad: 3 }), opcion({ casa: 116, ventaNeta: 10200 }), nombre);
    expect(t).toContain('Por cada fabricación, compra');
    expect(t).toContain('Fabrica 3 × Minor Healing Potion (coste 35p 4c por unidad) y véndelas en Aguasnegras a 1o 20p: cobras 1o 2p por unidad tras la comisión del 15 %.');
  });
  it('orientativo añade el aviso; viejo no añade nada', () => {
    expect(textoResumenReceta(receta(), opcion({ orientativo: true }), nombre)).toMatch(/\(precios orientativos: precio mínimo, sin recorrer las ofertas\)$/);
    expect(textoResumenReceta(receta(), opcion({ viejo: true }), nombre)).toBe(textoResumenReceta(receta(), opcion(), nombre));
  });
  it('en inglés', () => {
    setIdioma('en');
    expect(textoResumenReceta(receta(), opcion(), nombre)).toBe(
      'Buy 2 × Peacebloom at 12s 30c in Horde, 1 × Empty Vial at 4c at the vendor and 1 × Silverleaf at 10s in Blackwater (by mail). ' +
      'Craft 1 × Minor Healing Potion (cost 35s 4c) and sell it in Horde at 1g 20s: you receive 1g 14s after the 5% fee. ' +
      'Net profit: 78s 96c per unit (+225%).',
    );
  });
});
