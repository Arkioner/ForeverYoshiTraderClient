import { describe, expect, it } from 'vitest';
import {
  EDAD_AVISO_MS, MARGEN_PRECIO_COMPRA, calcularReceta, costeMaterial, mejorOpcion, precioMaxCompra, profesionDe, vendedorConfirmado,
  type Mercado, type OpcionVenta, type Receta,
} from '../fabricar';
import type { Libro } from '../libro';
import { AHORA, H, objeto, porCasa, resumen, resumenVendedor } from './fixtures';

const receta = (o: Partial<Receta> = {}): Receta => ({
  hechizo: 1, skill: 1, producto: 100, cantidad: 1, mats: [[10, 2]], amarillo: 1, gris: 1, objetoReceta: false, costeInstructor: false,
  costeVendedor: false, seLiga: false, nombreEn: '', transmutacion: false, ...o,
});
const mercado = (rs: ReturnType<typeof resumen>[], libro?: Libro | null): Mercado => ({ porCasa: porCasa(...rs), objetos: new Map([[10, objeto({ id: 10 })], [100, objeto({ id: 100 })]]), libro });

describe('precioMaxCompra', () => {
  it('añade un 5 % y redondea hacia arriba', () => {
    expect(MARGEN_PRECIO_COMPRA).toBe(1.05);
    expect(precioMaxCompra(100)).toBe(105);
    expect(precioMaxCompra(101)).toBe(107); // 106,05
  });
  it('no sube por errores de coma flotante', () => {
    expect(precioMaxCompra(20)).toBe(21); // 21,000000000000004 en coma flotante
  });
});

describe('costeMaterial', () => {
  it('compra en la casa más barata, sumando el correo si hay que traerla', () => {
    const m = mercado([resumen({ casa: 113, item: 10, precio_min: 100 }), resumen({ casa: 116, item: 10, precio_min: 90 })]);
    const c = costeMaterial(10, 2, 113, m, {})!;
    expect(c.origen).toBe(116);
    expect(c.coste).toBe(91.5); // 90 + correo apilable
    expect(costeMaterial(10, 2, 116, m, {})!.origen).toBe(116);
    expect(costeMaterial(10, 2, null, m, {})!.coste).toBe(90);
  });
  it('el vendedor gana si es más barato y tiene profundidad infinita', () => {
    const m = mercado([resumen({ casa: 113, item: 10, precio_min: 100 })]);
    const c = costeMaterial(10, 2, 113, m, { '10': 50 })!;
    expect(c).toMatchObject({ origen: 'vendedor', precio: 50, profundidad: Infinity, resumen: null });
  });
  it('null sin ningún precio; ignora ofertas sin listadas', () => {
    expect(costeMaterial(10, 1, 113, mercado([]), {})).toBeNull();
    expect(costeMaterial(10, 1, 113, mercado([resumen({ item: 10, listadas: 0 })]), {})).toBeNull();
  });
});

describe('calcularReceta', () => {
  // producto: 10 ventas/día a 1000 de media; material a 100 (2 por fabricación)
  const m = mercado([
    resumenVendedor({ casa: 113, item: 100, precio_min: 1000, oro_tot: 100000 }),
    resumen({ casa: 113, item: 10, precio_min: 100, profundidad: 100 }),
  ]);
  it('beneficio por unidad = venta neta - coste de los materiales', () => {
    const r = calcularReceta(receta(), m, AHORA, {});
    expect(r.motivo).toBeNull();
    const o = r.opciones[0];
    expect(o.casa).toBe(113);
    expect(o.ventaNeta).toBeCloseTo(950);
    expect(o.costeUnidad).toBe(200);
    expect(o.beneficioUnidad).toBeCloseTo(750);
    expect(o.margen).toBeCloseTo(3.75);
    expect(o.orientativo).toBe(true);
  });
  it('unidades = 25 % de las ventas diarias, limitado por la profundidad de los materiales', () => {
    expect(calcularReceta(receta(), m, AHORA, {}).opciones[0]).toMatchObject({ maxDia: 2, unidades: 2, topeMat: 50 });
    const poca = mercado([resumenVendedor({ casa: 113, item: 100, oro_tot: 100000 }), resumen({ casa: 113, item: 10, precio_min: 100, profundidad: 2 })]);
    expect(calcularReceta(receta(), poca, AHORA, {}).opciones[0].unidades).toBe(1);
  });
  it('"no pagues más de" deja el beneficio en cero', () => {
    const o = calcularReceta(receta(), m, AHORA, {}).opciones[0];
    expect(o.mats[0].noPagues).toBeCloseTo((950 - 0) / 2);
  });
  it('transmutación: como mucho una fabricación al día', () => {
    const o = calcularReceta(receta({ transmutacion: true, cantidad: 1 }), m, AHORA, {}).opciones[0];
    expect(o.unidades).toBe(1);
  });
  it('con libro de ofertas el coste es real y la opción deja de ser orientativa', () => {
    const libro: Libro = { fotos: {}, items: new Map([[10, [{ casa: 113, precio: 100, cantidad: 2 }, { casa: 113, precio: 300, cantidad: 10 }]], [100, []]]) };
    const o = calcularReceta(receta(), mercado([...m.porCasa.get(113)!.values()], libro), AHORA, {}).opciones[0];
    expect(o.orientativo).toBe(false);
    expect(o.unidades).toBe(2);
    expect(o.mats[0].real!.total).toBe(2 * 100 + 2 * 300); // 2 fabricaciones = 4 unidades: 2 a 100 y 2 a 300
    expect(o.mats[0].coste).toBe(200);
    expect(o.costeUnidad).toBe(400);
  });
  it('sin precio de un material: sin-datos', () => {
    const r = calcularReceta(receta(), mercado([resumenVendedor({ casa: 113, item: 100 })]), AHORA, {});
    expect(r).toMatchObject({ motivo: 'sin-datos', faltan: [10], opciones: [] });
  });
  it('sin ventas del producto: sin-ventas', () => {
    const r = calcularReceta(receta(), mercado([resumen({ casa: 113, item: 100 }), resumen({ casa: 113, item: 10 })]), AHORA, {});
    expect(r.motivo).toBe('sin-ventas');
  });
  it('avisa de datos viejos', () => {
    const viejo = mercado([resumenVendedor({ casa: 113, item: 100, oro_tot: 100000 }), resumen({ casa: 113, item: 10, t_foto: new Date(AHORA - EDAD_AVISO_MS - H).toISOString() })]);
    expect(calcularReceta(receta(), viejo, AHORA, {}).opciones[0].viejo).toBe(true);
    expect(calcularReceta(receta(), m, AHORA, {}).opciones[0].viejo).toBe(false);
  });
  it('capMin1 permite al menos una unidad al día con pocas ventas', () => {
    const pocas = mercado([resumenVendedor({ casa: 113, item: 100, vend_tot: 48, oro_tot: 48000 }), resumen({ casa: 113, item: 10, profundidad: 100 })]); // 4,8/día
    expect(calcularReceta(receta(), pocas, AHORA, {}, false).opciones[0].maxDia).toBe(1);
    const sueltas = mercado([resumenVendedor({ casa: 113, item: 100, vend_tot: 30, oro_tot: 30000 }), resumen({ casa: 113, item: 10, profundidad: 100 })]); // 3/día
    expect(calcularReceta(receta(), sueltas, AHORA, {}, false).opciones[0].maxDia).toBe(0);
    expect(calcularReceta(receta(), sueltas, AHORA, {}, true).opciones[0].maxDia).toBe(1);
  });
});

describe('mejorOpcion', () => {
  const op = (o: Partial<OpcionVenta>) => ({ oroDia: 0, beneficioUnidad: 0, fiab: 'alta', ...o }) as OpcionVenta;
  it('mayor oro/día; a igualdad, mayor beneficio por unidad', () => {
    expect(mejorOpcion([op({ oroDia: 10 }), op({ oroDia: 20 })], false)!.oroDia).toBe(20);
    expect(mejorOpcion([op({ oroDia: 10, beneficioUnidad: 1 }), op({ oroDia: 10, beneficioUnidad: 5 })], false)!.beneficioUnidad).toBe(5);
  });
  it('soloFiable descarta las de fiabilidad baja', () => {
    expect(mejorOpcion([op({ oroDia: 99, fiab: 'baja' }), op({ oroDia: 1 })], true)!.oroDia).toBe(1);
    expect(mejorOpcion([op({ oroDia: 99, fiab: 'baja' })], true)).toBeNull();
    expect(mejorOpcion([], false)).toBeNull();
  });
});

describe('profesionDe / vendedorConfirmado', () => {
  it('un hechizo desconocido es alquimia', () => {
    expect(profesionDe({ hechizo: -1 })).toBe('alquimia');
  });
  it('lo visto por el addon pisa el precio de las recetas', () => {
    const v = vendedorConfirmado([{ item: 424242, precio: 77 }]);
    expect(v['424242']).toBe(77);
    const clave = Object.keys(v).find((k) => k !== '424242')!;
    expect(vendedorConfirmado([{ item: Number(clave), precio: 1 }])[clave]).toBe(1);
  });
});
