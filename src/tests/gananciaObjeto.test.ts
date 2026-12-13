import { describe, expect, it } from 'vitest';
import { CORTE_CANTIDAD_VENTA, gananciaPorObjeto, grupoGanancia, type EntradaGanancia } from '../gananciaObjeto';
import { AHORA, H, buzon } from './fixtures';

const t = (ms = H) => new Date(AHORA - ms).toISOString();
function entrada(buz: EntradaGanancia['buzon'], o: Partial<EntradaGanancia> = {}): EntradaGanancia {
  return { buzon: buz, ahoraMs: AHORA, periodo: '7', pj: null, recetas: () => [], precioActual: () => null, ...o };
}

describe('gananciaPorObjeto', () => {
  it('coste de compra propia: media ponderada de todo el historial', () => {
    const { filas, total } = gananciaPorObjeto(entrada([
      buzon({ tipo: 'comprada', nombre: 'Poción', n: 10, dinero: 1000, t: t(40 * 24 * H) }), // fuera del periodo, pero cuenta para el coste
      buzon({ tipo: 'vendida', nombre: 'Poción', n: 5, dinero: 900 }),
    ]));
    expect(filas).toHaveLength(1);
    const f = filas[0];
    expect(f).toMatchObject({ origen: 'comprado', costeUnidad: 100, unidades: 5, ingresado: 900, invertido: 500, ganancia: 400 });
    expect(f.rendimiento).toBeCloseTo(0.8);
    expect(f.gananciaUnidad).toBe(80);
    expect(total).toMatchObject({ invertido: 500, ganancia: 400, excluidas: 0 });
    expect(total.rendimiento).toBeCloseTo(0.8);
  });
  it('los depósitos perdidos suman a la inversión', () => {
    const { filas } = gananciaPorObjeto(entrada([
      buzon({ tipo: 'comprada', nombre: 'Poción', n: 10, dinero: 1000 }),
      buzon({ tipo: 'vendida', nombre: 'Poción', n: 5, dinero: 900 }),
      buzon({ tipo: 'caducada', nombre: 'Poción', n: 1, deposito: 30 }),
    ]));
    expect(filas[0].depositos).toBe(30);
    expect(filas[0].invertido).toBe(530);
    expect(filas[0].ganancia).toBe(370);
  });
  it('sin compra ni receta es botín: coste 0 y sin rendimiento', () => {
    const { filas, total } = gananciaPorObjeto(entrada([buzon({ tipo: 'vendida', nombre: 'Lino', n: 4, dinero: 200 })]));
    expect(filas[0]).toMatchObject({ origen: 'botin', costeUnidad: 0, invertido: 0, ganancia: 200, rendimiento: null });
    expect(grupoGanancia(filas[0])).toBe(1);
    expect(total.ganancia).toBe(200);
    expect(total.rendimiento).toBeNull();
  });
  it('fabricado: coste de los materiales a precio actual dividido por la cantidad de la receta', () => {
    const { filas } = gananciaPorObjeto(entrada(
      [buzon({ tipo: 'vendida', nombre: 'Elixir', item: 5, n: 2, dinero: 1000 })],
      {
        recetas: (id) => (id === 5 ? [{ cantidad: 2, mats: [[10, 4]], transmutacion: false }] : []),
        precioActual: (id) => (id === 10 ? { precio: 50, origen: 'mercado' } : null),
      },
    ));
    expect(filas[0].origen).toBe('fabricado');
    expect(filas[0].costeUnidad).toBe(100); // 4 * 50 / 2
    expect(filas[0].materiales).toEqual([{ id: 10, n: 4, precio: 50, origen: 'mercado' }]);
    expect(filas[0].ganancia).toBe(1000 - 200);
    expect(grupoGanancia(filas[0])).toBe(0);
  });
  it('prefiere tu precio de compra del material al del mercado', () => {
    const { filas } = gananciaPorObjeto(entrada(
      [
        buzon({ tipo: 'comprada', nombre: 'Hierba', item: 10, n: 4, dinero: 40 }),
        buzon({ tipo: 'vendida', nombre: 'Elixir', item: 5, n: 1, dinero: 100 }),
      ],
      { recetas: (id) => (id === 5 ? [{ cantidad: 1, mats: [[10, 1]], transmutacion: false }] : []), precioActual: () => ({ precio: 999, origen: 'mercado' }) },
    ));
    const e = filas.find((f) => f.item === 5)!;
    expect(e.costeUnidad).toBe(10);
    expect(e.materiales![0].origen).toBe('compra');
  });
  it('entre recetas elige la más barata y descarta transmutaciones si hay otra', () => {
    const { filas } = gananciaPorObjeto(entrada(
      [buzon({ tipo: 'vendida', nombre: 'Elixir', item: 5, n: 1, dinero: 100 })],
      {
        recetas: () => [
          { cantidad: 1, mats: [[10, 1]], transmutacion: true },
          { cantidad: 1, mats: [[10, 5]], transmutacion: false },
          { cantidad: 1, mats: [[10, 3]], transmutacion: false },
        ],
        precioActual: () => ({ precio: 10, origen: 'vendedor' }),
      },
    ));
    expect(filas[0].costeUnidad).toBe(30);
  });
  it('si a la receta le falta algún precio, el coste es desconocido y no entra en el total', () => {
    const { filas, total } = gananciaPorObjeto(entrada(
      [buzon({ tipo: 'vendida', nombre: 'Elixir', item: 5, n: 1, dinero: 100 })],
      { recetas: () => [{ cantidad: 1, mats: [[10, 1]], transmutacion: false }] },
    ));
    expect(filas[0]).toMatchObject({ origen: 'desconocido', costeUnidad: null, invertido: null, ganancia: null });
    expect(grupoGanancia(filas[0])).toBe(2);
    expect(total).toMatchObject({ invertido: 0, ganancia: 0, excluidas: 1 });
  });
  it('lo vendido al vendedor no cuenta como venta', () => {
    expect(gananciaPorObjeto(entrada([buzon({ tipo: 'vendedor_venta', nombre: 'Lino', n: 4, dinero: 20 })])).filas).toEqual([]);
  });
  it('venta antigua de un apilable con 1 unidad se aparta como dudosa', () => {
    const vieja = buzon({ tipo: 'vendida', nombre: 'Lino', item: 7, n: 1, dinero: 50, subido: new Date(CORTE_CANTIDAD_VENTA - H).toISOString() });
    const { filas, total } = gananciaPorObjeto(entrada([vieja], { apilable: () => true }));
    expect(filas[0].cantidadDudosa).toBe(true);
    expect(filas[0].ventasDudosas).toBe(1);
    expect(total.excluidas).toBe(1);
  });
  it('la misma venta tras el corte es fiable', () => {
    const nueva = buzon({ tipo: 'vendida', nombre: 'Lino', item: 7, n: 1, dinero: 50, subido: new Date(CORTE_CANTIDAD_VENTA + H).toISOString() });
    expect(gananciaPorObjeto(entrada([nueva], { apilable: () => true })).filas[0].cantidadDudosa).toBe(false);
  });
  it('si hay ventas fiables, las dudosas no suman', () => {
    const { filas } = gananciaPorObjeto(entrada([
      buzon({ tipo: 'vendida', nombre: 'Lino', item: 7, n: 1, dinero: 50, subido: new Date(CORTE_CANTIDAD_VENTA - H).toISOString() }),
      buzon({ tipo: 'vendida', nombre: 'Lino', n: 20, dinero: 1000, subido: new Date(CORTE_CANTIDAD_VENTA + H).toISOString() }),
    ]));
    expect(filas[0]).toMatchObject({ unidades: 20, ingresado: 1000, ventasDudosas: 1, cantidadDudosa: false });
  });
  it('respeta el periodo y el personaje', () => {
    const buz = [
      buzon({ tipo: 'vendida', nombre: 'A', dinero: 10, n: 1 }),
      buzon({ tipo: 'vendida', nombre: 'B', dinero: 10, n: 1, t: t(30 * 24 * H) }),
      buzon({ tipo: 'vendida', nombre: 'C', dinero: 10, n: 1, pj: 'Otro-Sv' }),
    ];
    expect(gananciaPorObjeto(entrada(buz)).filas.map((f) => f.nombre).sort()).toEqual(['A', 'C']);
    expect(gananciaPorObjeto(entrada(buz, { periodo: 'todo' })).filas).toHaveLength(3);
    expect(gananciaPorObjeto(entrada(buz, { pj: 'Otro-Sv', periodo: 'todo' })).filas.map((f) => f.nombre)).toEqual(['C']);
  });
  it('sinCompraPropia ignora las compras del objeto y usa receta o botín', () => {
    const buz = [
      buzon({ tipo: 'comprada', nombre: 'Elixir', item: 5, n: 1, dinero: 9999 }),
      buzon({ tipo: 'vendida', nombre: 'Elixir', item: 5, n: 2, dinero: 1000 }),
    ];
    const rec = { recetas: (id: number) => (id === 5 ? [{ cantidad: 1, mats: [[10, 2] as [number, number]], transmutacion: false }] : []), precioActual: () => ({ precio: 30, origen: 'mercado' as const }) };
    expect(gananciaPorObjeto(entrada(buz, rec)).filas[0]).toMatchObject({ origen: 'comprado', costeUnidad: 9999 });
    expect(gananciaPorObjeto(entrada(buz, { ...rec, sinCompraPropia: true })).filas[0]).toMatchObject({ origen: 'fabricado', costeUnidad: 60 });
    expect(gananciaPorObjeto(entrada(buz, { sinCompraPropia: true })).filas[0]).toMatchObject({ origen: 'botin', costeUnidad: 0 });
  });
});
