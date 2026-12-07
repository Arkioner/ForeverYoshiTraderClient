import { describe, expect, it } from 'vitest';
import { arbitraje, ventasAlVendedor, type Arbitraje } from '../calculos';
import type { Libro } from '../libro';
import { arbitrajeConLibro, arbitrajesConLibro, ofertasDeCasa, ventaConLibro, ventasConLibro } from '../oportunidadesLibro';
import { objeto, resumen, resumenVendedor } from './fixtures';

const libroDe = (items: [number, { casa: 113 | 116; precio: number; cantidad: number }[]][]): Libro => ({ fotos: {}, items: new Map(items) });

describe('ofertasDeCasa', () => {
  const libro = libroDe([[1, [{ casa: 113, precio: 10, cantidad: 2 }, { casa: 116, precio: 5, cantidad: 1 }]]]);
  it('filtra por casa y no suma correo', () => {
    expect(ofertasDeCasa(libro, 1, 113)).toEqual([{ origen: 113, precio: 10, coste: 10, cantidad: 2 }]);
  });
  it('null si no hay libro o no se pidió el objeto', () => {
    expect(ofertasDeCasa(null, 1, 113)).toBeNull();
    expect(ofertasDeCasa(libro, 2, 113)).toBeNull();
  });
});

describe('ventaConLibro / ventasConLibro', () => {
  const objetos = new Map([[1, objeto({ id: 1, vendedor: 100 })]]);
  const cand = ventasAlVendedor([resumen({ item: 1, precio_min: 50, profundidad: 4 })], objetos, 0)[0];
  it('sin libro es orientativo y conserva las cifras', () => {
    const v = ventaConLibro(cand, null)!;
    expect(v.orientativo).toBe(true);
    expect(v.precioMax).toBe(99);
    expect(v.costeTotal).toBeNull();
    expect(v.beneficioTotal).toBe(cand.beneficioTotal);
  });
  it('con libro recorre las ofertas reales hasta paga - 1', () => {
    const libro = libroDe([[1, [{ casa: 113, precio: 50, cantidad: 2 }, { casa: 113, precio: 90, cantidad: 3 }, { casa: 113, precio: 100, cantidad: 9 }]]]);
    const v = ventaConLibro(cand, libro)!;
    expect(v.orientativo).toBe(false);
    expect(v.unidades).toBe(5); // el de 100 no entra: paga - 1 = 99
    expect(v.costeTotal).toBe(2 * 50 + 3 * 90);
    expect(v.beneficioTotal).toBe(5 * 100 - 370);
    expect(v.beneficioUnidad).toBe(26);
    expect(v.precioSubasta).toBe(50);
  });
  it('desaparece si no queda nada por debajo de lo que paga el vendedor', () => {
    const libro = libroDe([[1, [{ casa: 113, precio: 100, cantidad: 5 }]]]);
    expect(ventaConLibro(cand, libro)).toBeNull();
  });
  it('ventasConLibro filtra por mínimo y ordena', () => {
    const libro = libroDe([[1, [{ casa: 113, precio: 50, cantidad: 2 }]]]);
    expect(ventasConLibro([cand], libro, 100)).toHaveLength(1); // beneficio 100
    expect(ventasConLibro([cand], libro, 101)).toHaveLength(0);
  });
});

describe('arbitrajeConLibro / arbitrajesConLibro', () => {
  // origen 113 compra a 1000; destino 116 vende a 3000 de media, 10 ventas/día -> capacidad 2
  const origen = resumen({ casa: 113, item: 1, precio_min: 1000, listadas: 5, profundidad: 8 });
  const destino = resumenVendedor({ casa: 116, item: 1, oro_tot: 300000 });
  const x = arbitraje(origen, destino, true) as Arbitraje; // neto 1548.5 -> ingreso por unidad 2550 - 1,5 = 2548.5
  const ingreso = x.neto + x.compra;

  it('sin libro es orientativo', () => {
    const r = arbitrajeConLibro(x, null, 20)!;
    expect(r.orientativo).toBe(true);
    expect(r.precioMax).toBe(1000);
    expect(r.costeTotal).toBeNull();
  });
  it('con libro limita por demanda y por las ofertas reales', () => {
    const libro = libroDe([[1, [{ casa: 113, precio: 1000, cantidad: 1 }, { casa: 113, precio: 1200, cantidad: 5 }]]]);
    const r = arbitrajeConLibro(x, libro, 20)!;
    expect(r.orientativo).toBe(false);
    expect(r.unidades).toBe(2); // demanda 2, hay 6
    expect(r.costeTotal).toBe(2200);
    expect(r.precioMax).toBe(1200);
    expect(r.beneficio).toBeCloseTo(2 * ingreso - 2200);
    expect(r.neto).toBeCloseTo(r.beneficio / 2);
    expect(r.margen).toBeCloseTo(r.beneficio / 2200);
    expect(r.compra).toBe(1000);
  });
  it('no cuenta ofertas por encima del tope de margen mínimo', () => {
    // tope = floor(2548.5 / 2) = 1274 con margen 100 %
    const libro = libroDe([[1, [{ casa: 113, precio: 1000, cantidad: 1 }, { casa: 113, precio: 1300, cantidad: 5 }]]]);
    expect(arbitrajeConLibro(x, libro, 100)!.unidades).toBe(1);
  });
  it('null si ya no sale a cuenta', () => {
    const libro = libroDe([[1, [{ casa: 113, precio: 5000, cantidad: 5 }]]]);
    expect(arbitrajeConLibro(x, libro, 20)).toBeNull();
    expect(arbitrajeConLibro(x, libroDe([[1, []]]), 20)).toBeNull();
  });
  it('arbitrajesConLibro ordena por beneficio y quita los nulos', () => {
    const libro = libroDe([[1, [{ casa: 113, precio: 1000, cantidad: 3 }]]]);
    const r = arbitrajesConLibro([x, { ...x, item: 2 }], libro, 20);
    // el item 2 no se pidió al libro: sale orientativo, con el beneficio de la foto (2 unidades), y el real (3 uds a 1000) va antes o después según cifras
    expect(r).toHaveLength(2);
    expect(r[0].beneficio).toBeGreaterThanOrEqual(r[1].beneficio);
    expect(r.find((y) => y.item === 2)!.orientativo).toBe(true);
    const sinOfertas = libroDe([[1, [{ casa: 113, precio: 5000, cantidad: 5 }]], [2, []]]);
    expect(arbitrajesConLibro([x, { ...x, item: 2 }], sinOfertas, 20)).toEqual([]);
  });
});
