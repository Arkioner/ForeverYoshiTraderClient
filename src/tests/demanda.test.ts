import { describe, expect, it } from 'vitest';
import { calcularDemanda, fraseDemanda, primerUso, unasTexto, ventasDiaTotal } from '../demanda';
import { porCasa, resumenVendedor } from './fixtures';

const receta = (producto: number, cantidad: number, mats: [number, number][], profesion = 'Alquimia') => ({ producto, profesion, cantidad, mats });
const ventas = (id: number) => (id === 100 ? 10 : id === 200 ? 5 : 0);
const nombre = (id: number) => `P${id}`;

describe('ventasDiaTotal', () => {
  it('suma las ventas/día de las dos casas', () => {
    const m = porCasa(resumenVendedor({ casa: 113, item: 1 }), resumenVendedor({ casa: 116, item: 1, vend_tot: 48 }));
    expect(ventasDiaTotal(1, m)).toBeCloseTo(10 + 4.8);
    expect(ventasDiaTotal(2, m)).toBe(0);
  });
});

describe('calcularDemanda', () => {
  it('consumo diario = ventas del producto × material por unidad producida', () => {
    const d = calcularDemanda(10, [receta(100, 2, [[10, 4]]), receta(200, 1, [[10, 1], [10, 1]])], ventas);
    expect(d.recetas).toBe(2);
    expect(d.usos.map((u) => [u.producto, u.consumoDia])).toEqual([[100, 20], [200, 10]]);
  });
  it('si un producto tiene varias recetas cuenta la que más consume', () => {
    const d = calcularDemanda(10, [receta(100, 2, [[10, 4]]), receta(100, 1, [[10, 4]])], ventas);
    expect(d.usos).toHaveLength(1);
    expect(d.usos[0].consumoDia).toBe(40);
  });
  it('ignora productos sin ventas y recetas que no usan el material', () => {
    const d = calcularDemanda(10, [receta(300, 1, [[10, 1]]), receta(100, 1, [[11, 1]])], ventas);
    expect(d).toEqual({ recetas: 2, usos: [] });
  });
});

describe('textos de demanda', () => {
  const d = calcularDemanda(10, [receta(100, 2, [[10, 4]]), receta(200, 1, [[10, 1]]), receta(100, 1, [[10, 1]], 'Cocina')], ventas);
  it('fraseDemanda lista hasta max productos', () => {
    expect(fraseDemanda(d, nombre)).toBe('Se compra sobre todo para fabricar P100 (Alquimia; se venden unas 10 al día) y P200.');
  });
  it('con tres productos usa "a, b y c"', () => {
    const tres = calcularDemanda(10, [receta(100, 1, [[10, 1]]), receta(200, 1, [[10, 1]]), receta(300, 1, [[10, 1]])], (id) => id / 100);
    expect(fraseDemanda(tres, nombre)).toMatch(/^Se compra sobre todo para fabricar P300 \(Alquimia; se venden unas 3 al día\), P200 y P100\.$/);
  });
  it('null si no se usa; frases propias si no se vende', () => {
    expect(fraseDemanda({ recetas: 0, usos: [] }, nombre)).toBeNull();
    expect(fraseDemanda({ recetas: 1, usos: [] }, nombre)).toBe('Se usa en 1 receta, pero no se vende apenas.');
    expect(fraseDemanda({ recetas: 3, usos: [] }, nombre)).toBe('Se usa en 3 recetas, pero ninguna se vende apenas.');
  });
  it('primerUso', () => {
    expect(primerUso(d, nombre)).toBe('P100 (Alquimia)');
    expect(primerUso({ recetas: 0, usos: [] }, nombre)).toBeNull();
    expect(primerUso({ recetas: 2, usos: [] }, nombre)).toBe('Casi nada');
  });
  it('unasTexto: coma decimal por debajo de 10', () => {
    expect(unasTexto(2.5)).toBe('2,5');
    expect(unasTexto(3)).toBe('3');
    expect(unasTexto(12.4)).toBe('12');
  });
});
