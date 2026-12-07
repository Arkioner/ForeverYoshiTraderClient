import { describe, expect, it } from 'vitest';
import {
  costeComprar, costesPorBloque, minimoLibro, ofertasMaterial, parsearLibro, precioMaximoRentable, precioVentaPrudente, unidadesHasta,
  unirLibros, type Libro, type Oferta,
} from '../libro';

const of = (origen: Oferta['origen'], precio: number, cantidad: number, coste = precio): Oferta => ({ origen, precio, coste, cantidad });

describe('parsearLibro', () => {
  it('lee fotos y ofertas', () => {
    const l = parsearLibro({ fotos: { '113': '2026-03-10T10:00:00Z', '116': '2026-03-10T11:00:00Z' }, libro: [[113, 7, 500, 3], [116, 7, 600, 2], [113, 8, 10, 1]] }, [7, 8, 9]);
    expect(l.fotos).toEqual({ 113: '2026-03-10T10:00:00Z', 116: '2026-03-10T11:00:00Z' });
    expect(l.items.get(7)).toEqual([{ casa: 113, precio: 500, cantidad: 3 }, { casa: 116, precio: 600, cantidad: 2 }]);
    expect(l.items.get(8)).toEqual([{ casa: 113, precio: 10, cantidad: 1 }]);
  });
  it('los objetos pedidos sin ofertas quedan con lista vacía', () => {
    expect(parsearLibro({ libro: [] }, [9]).items.get(9)).toEqual([]);
  });
  it('un objeto no pedido que aparece en el libro se añade igualmente', () => {
    expect(parsearLibro({ libro: [[113, 77, 5, 1]] }, []).items.get(77)).toHaveLength(1);
  });
  it('convierte textos numéricos', () => {
    expect(parsearLibro({ libro: [['113', '7', '500', '3']] }, []).items.get(7)).toEqual([{ casa: 113, precio: 500, cantidad: 3 }]);
  });
  it('descarta filas raras: casa desconocida, precio o cantidad no positivos, filas cortas', () => {
    const l = parsearLibro({ libro: [[999, 7, 5, 1], [113, 7, 0, 1], [113, 7, 5, 0], [113, 7, -1, 1], [113, 7], 'x', null, [113, 7, 'a', 1]] }, [7]);
    expect(l.items.get(7)).toEqual([]);
  });
  it('tolera null, undefined y basura', () => {
    expect(parsearLibro(null, [1]).items.get(1)).toEqual([]);
    expect(parsearLibro(undefined, []).fotos).toEqual({});
    expect(parsearLibro({ libro: 'no' }, []).items.size).toBe(0);
  });
  it('ignora fotos que no son texto', () => {
    expect(parsearLibro({ fotos: { '113': 5 as unknown as string } }, []).fotos).toEqual({});
  });
});

describe('unirLibros', () => {
  const a: Libro = { fotos: { 113: '2026-03-10T10:00:00Z' }, items: new Map([[1, [{ casa: 113, precio: 5, cantidad: 1 }]]]) };
  const b: Libro = { fotos: { 113: '2026-03-10T12:00:00Z', 116: '2026-03-10T09:00:00Z' }, items: new Map([[2, []]]) };
  it('junta los objetos y se queda con la foto más reciente de cada casa', () => {
    const u = unirLibros([a, b]);
    expect(u.fotos).toEqual({ 113: '2026-03-10T12:00:00Z', 116: '2026-03-10T09:00:00Z' });
    expect([...u.items.keys()].sort()).toEqual([1, 2]);
  });
  it('el orden no cambia la foto más reciente', () => {
    expect(unirLibros([b, a]).fotos[113]).toBe('2026-03-10T12:00:00Z');
  });
  it('lista vacía da un libro vacío', () => {
    expect(unirLibros([])).toEqual({ fotos: {}, items: new Map() });
  });
});

describe('ofertasMaterial', () => {
  const libro: Libro = {
    fotos: {},
    items: new Map([[1, [{ casa: 113, precio: 100, cantidad: 5 }, { casa: 116, precio: 90, cantidad: 3 }]]]),
  };
  it('suma el correo a las ofertas de la otra casa y ordena por coste', () => {
    const r = ofertasMaterial(libro, 1, 113, false)!; // correo 30
    expect(r.map((o) => [o.origen, o.coste])).toEqual([[113, 100], [116, 120]]);
  });
  it('el correo apilable es 1,5 por unidad', () => {
    const r = ofertasMaterial(libro, 1, 113, true)!;
    expect(r[0]).toMatchObject({ origen: 116, precio: 90, coste: 91.5 }); // 91,5 < 100
    expect(r[1]).toMatchObject({ origen: 113, coste: 100 });
  });
  it('sin casa de venta no cuenta correo', () => {
    expect(ofertasMaterial(libro, 1, null, false)!.map((o) => o.coste)).toEqual([90, 100]);
  });
  it('añade el vendedor con unidades ilimitadas', () => {
    const r = ofertasMaterial(libro, 1, null, true, 95)!;
    expect(r.map((o) => o.origen)).toEqual([116, 'vendedor', 113]);
    expect(r[1].cantidad).toBe(Infinity);
  });
  it('ignora un precio de vendedor 0', () => {
    expect(ofertasMaterial(libro, 1, null, true, 0)).toHaveLength(2);
  });
  it('null si el objeto no se pidió', () => {
    expect(ofertasMaterial(libro, 99, 113, true)).toBeNull();
  });
  it('desempata por precio sin correo', () => {
    const l: Libro = { fotos: {}, items: new Map([[1, [{ casa: 116, precio: 100, cantidad: 1 }, { casa: 113, precio: 130, cantidad: 1 }]]]) };
    // venta 113, correo no apilable 30: 116 -> 130, 113 -> 130; desempata el menor precio
    expect(ofertasMaterial(l, 1, 113, false)!.map((o) => o.origen)).toEqual([116, 113]);
  });
});

describe('minimoLibro', () => {
  const libro: Libro = { fotos: {}, items: new Map([[1, [{ casa: 113, precio: 100, cantidad: 5 }, { casa: 113, precio: 80, cantidad: 1 }, { casa: 116, precio: 50, cantidad: 3 }]], [2, []]]) };
  it('mínimo por casa', () => {
    expect(minimoLibro(libro, 1, 113)).toBe(80);
    expect(minimoLibro(libro, 1, 116)).toBe(50);
  });
  it('null sin ofertas, sin objeto o sin libro', () => {
    expect(minimoLibro(libro, 2, 113)).toBeNull();
    expect(minimoLibro(libro, 3, 113)).toBeNull();
    expect(minimoLibro(null, 1, 113)).toBeNull();
    expect(minimoLibro(undefined, 1, 113)).toBeNull();
  });
});

describe('costeComprar', () => {
  const ofertas = [of(113, 100, 3), of(113, 120, 5), of(116, 110, 2, 140)];
  it('recorre de la más barata a la más cara (por coste con correo)', () => {
    const r = costeComprar(ofertas, 4);
    expect(r.n).toBe(4);
    expect(r.total).toBe(3 * 100 + 1 * 120);
    expect(r.medio).toBe(105);
    expect(r.hastaPrecio).toBe(120);
    expect(r.falta).toBe(0);
    expect(r.disponibles).toBe(10);
    expect(r.usadas).toEqual([{ origen: 113, precio: 100, q: 3 }, { origen: 113, precio: 120, q: 1 }]);
  });
  it('agrupa en tramos por origen', () => {
    const r = costeComprar(ofertas, 9);
    expect(r.tramos).toHaveLength(2);
    const t113 = r.tramos.find((t) => t.origen === 113)!;
    expect(t113).toMatchObject({ n: 8, desde: 100, hasta: 120, sinCorreo: 3 * 100 + 5 * 120, total: 3 * 100 + 5 * 120 });
    const t116 = r.tramos.find((t) => t.origen === 116)!;
    expect(t116).toMatchObject({ n: 1, desde: 110, hasta: 110, sinCorreo: 110, total: 140 });
    expect(r.total).toBe(3 * 100 + 5 * 120 + 140);
  });
  it('si no hay suficientes compra las que hay y avisa de la falta', () => {
    const r = costeComprar(ofertas, 15);
    expect(r.n).toBe(10);
    expect(r.falta).toBe(5);
  });
  it('no depende del orden de entrada', () => {
    expect(costeComprar([...ofertas].reverse(), 4)).toEqual(costeComprar(ofertas, 4));
  });
  it('pedir 0 o negativo no compra nada', () => {
    for (const n of [0, -5]) {
      const r = costeComprar(ofertas, n);
      expect(r).toMatchObject({ n: 0, total: 0, medio: 0, falta: 0, hastaPrecio: 0 });
    }
  });
  it('sin ofertas toda la cantidad falta', () => {
    expect(costeComprar([], 3)).toMatchObject({ n: 0, falta: 3, disponibles: 0 });
  });
  it('el vendedor (infinito) completa lo que falte', () => {
    const r = costeComprar([of(113, 100, 2), of('vendedor', 150, Infinity)], 10);
    expect(r.n).toBe(10);
    expect(r.total).toBe(200 + 8 * 150);
    expect(r.falta).toBe(0);
  });
  it('no modifica el array de entrada', () => {
    const copia = [...ofertas];
    costeComprar(ofertas, 3);
    expect(ofertas).toEqual(copia);
  });
});

describe('costesPorBloque', () => {
  it('reparte las unidades en bloques consecutivos, de baratos a caros', () => {
    // 3 a 10, 3 a 20: bloques de 2 -> [20, 10+20=30, 40]
    expect(costesPorBloque([of(113, 10, 3), of(113, 20, 3)], 2, 10)).toEqual([20, 30, 40]);
  });
  it('respeta el máximo de bloques', () => {
    expect(costesPorBloque([of(113, 10, 100)], 1, 3)).toEqual([10, 10, 10]);
  });
  it('un bloque incompleto no se cuenta', () => {
    expect(costesPorBloque([of(113, 10, 5)], 2, 10)).toEqual([20, 20]);
  });
  it('sin ofertas o max 0 da lista vacía', () => {
    expect(costesPorBloque([], 2, 5)).toEqual([]);
    expect(costesPorBloque([of(113, 10, 5)], 2, 0)).toEqual([]);
  });
  it('con unidades infinitas del vendedor produce hasta max', () => {
    expect(costesPorBloque([of('vendedor', 7, Infinity)], 3, 4)).toEqual([21, 21, 21, 21]);
  });
  it('usa el coste efectivo (con correo) para ordenar y sumar', () => {
    expect(costesPorBloque([of(113, 100, 1, 100), of(116, 90, 1, 120)], 2, 5)).toEqual([220]);
  });
});

describe('unidadesHasta', () => {
  const ofs = [of(113, 10, 3), of(113, 20, 5), of('vendedor', 50, Infinity)];
  it('suma las unidades con coste <= precio (inclusive)', () => {
    expect(unidadesHasta(ofs, 9)).toBe(0);
    expect(unidadesHasta(ofs, 10)).toBe(3);
    expect(unidadesHasta(ofs, 25)).toBe(8);
    expect(unidadesHasta(ofs, 50)).toBe(Infinity);
  });
});

describe('precioMaximoRentable', () => {
  it('(venta neta - otros materiales) / unidades', () => {
    expect(precioMaximoRentable(1000, 400, 3)).toBe(200);
  });
  it('puede ser negativo si ya no sale a cuenta', () => {
    expect(precioMaximoRentable(100, 400, 2)).toBe(-150);
  });
  it('0 si el material no entra en la receta', () => {
    expect(precioMaximoRentable(1000, 0, 0)).toBe(0);
  });
});

describe('precioVentaPrudente', () => {
  it('menor entre medio y mínimo', () => {
    expect(precioVentaPrudente(500, 400)).toBe(400);
    expect(precioVentaPrudente(300, 400)).toBe(300);
  });
  it('el que haya si falta uno', () => {
    expect(precioVentaPrudente(null, 400)).toBe(400);
    expect(precioVentaPrudente(300, null)).toBe(300);
    expect(precioVentaPrudente(null, null)).toBeNull();
  });
});
