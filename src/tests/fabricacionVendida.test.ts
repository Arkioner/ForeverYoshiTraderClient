import { describe, expect, it } from 'vitest';
import type { Datos } from '../datos';
import { fuentesSinCompra, objetosRelacionados, recetasFabricacion } from '../costeSinCompra';
import type { RecetaCoste } from '../gananciaObjeto';
import { operacionesPorObjeto, totalOperaciones, type OperacionesObjeto } from '../misOperaciones';
import { AHORA, H, buzon, porCasa, resumen } from './fixtures';

// Caso real del usuario: Cured Rugged Hide (15407) se fabrica con 1 Rugged Hide (8171) + 1 Refined Deeprock Salt (15409), da 2.
const PELLEJO = { item: 15407, nombre: 'Cured Rugged Hide' };
const SAL = { item: 15409, nombre: 'Refined Deeprock Salt' };
const CUERO = { item: 8171, nombre: 'Rugged Hide' };
const t = (ms = H) => new Date(AHORA - ms).toISOString();

const compraSal = (n: number, dinero: number, h = 10) => buzon({ ...SAL, tipo: 'comprada', n, dinero, t: t(h * H) });
const ventaPellejo = (n: number, dinero: number) => buzon({ ...PELLEJO, tipo: 'vendida', n, dinero, t: t(2 * H) });
const por = (r: OperacionesObjeto[], item: number) => r.find((x) => x.item === item)!;

function calcular(filas: ReturnType<typeof buzon>[], precioCuero: number | null = 30) {
  const datos = { porCasa: porCasa(...(precioCuero === null ? [] : [resumen({ casa: 113, item: CUERO.item, precio_min: precioCuero })])), objetos: new Map(), vendedorItems: new Map(), libro: null } as unknown as Datos;
  const fuente = fuentesSinCompra(filas, datos, AHORA, null);
  const costeSinCompra = (i: number) => { const f = fuente(i); return f && f.costeUnidad !== null && f.origen !== 'desconocido' ? f.costeUnidad : null; };
  return { fuente, ops: operacionesPorObjeto(filas, { ahoraMs: AHORA, costeSinCompra, recetaSinCompra: recetasFabricacion(fuente) }) };
}

describe('fabricado y vendido: el producto', () => {
  it('2 Cured Rugged Hide vendidas sin comprarlas: coste de la receta con la sal a tu precio de compra y el cuero al mercado', () => {
    const { fuente, ops } = calcular([compraSal(5, 225), ventaPellejo(2, 400)]);
    const f = fuente(PELLEJO.item)!;
    expect(f.origen).toBe('fabricado');
    expect(f.cantidadReceta).toBe(2);
    expect(f.materiales).toEqual([
      { id: CUERO.item, n: 1, precio: 30, origen: 'mercado' },
      { id: SAL.item, n: 1, precio: 45, origen: 'compra' },
    ]);
    // (30 + 45) / 2 por unidad
    expect(por(ops, PELLEJO.item)).toMatchObject({ unidadesExceso: 2, unidadesSinCoste: 0, costeVendido: 75, beneficio: 400 - 75 });
  });
  it('si el cuero no tiene precio, el producto queda fuera del beneficio (criterio ya existente)', () => {
    const { ops } = calcular([compraSal(5, 225), ventaPellejo(2, 400)], null);
    expect(por(ops, PELLEJO.item)).toMatchObject({ unidadesSinCoste: 2, beneficio: null });
  });
});

describe('fabricado y vendido: el material comprado', () => {
  it('las unidades gastadas en fabricar no salen como sin vender ni como coste inmovilizado', () => {
    const { ops } = calcular([compraSal(5, 225), ventaPellejo(2, 400)]);
    const sal = por(ops, SAL.item);
    // 2 pellejos = 1 fabricación = 1 sal
    expect(sal).toMatchObject({ sinVenderBrutoUd: 5, usadasFabricarUd: 1, usadasFabricarSinCompraUd: 0, sinVenderUd: 4, costeInmovilizado: 4 * 45, beneficio: null });
    expect(sal.fabricaciones).toEqual([{ producto: PELLEJO.item, nombre: PELLEJO.nombre, fabricadas: 2, usadas: 1, beneficio: 325 }]);
  });
  it('receta con cantidad > 1: 5 vendidas = 2,5 fabricaciones', () => {
    const { ops } = calcular([compraSal(10, 450), ventaPellejo(5, 1000)]);
    expect(por(ops, SAL.item)).toMatchObject({ usadasFabricarUd: 2.5, sinVenderUd: 7.5 });
  });
  it('comprado en menor cantidad que lo consumido: sin vender no baja de 0 y lo demás se anota aparte', () => {
    const { ops } = calcular([compraSal(1, 45), ventaPellejo(6, 1200)]);
    expect(por(ops, SAL.item)).toMatchObject({ sinVenderBrutoUd: 1, usadasFabricarUd: 1, usadasFabricarSinCompraUd: 2, sinVenderUd: 0, costeInmovilizado: 0 });
  });
  it('el material también vendido directamente: sus ventas siguen contando solo en el material', () => {
    const { ops } = calcular([compraSal(10, 450), buzon({ ...SAL, tipo: 'vendida', n: 3, dinero: 300, t: t(3 * H) }), ventaPellejo(4, 800)]);
    const sal = por(ops, SAL.item);
    // bruto 10 - 3 = 7; 4 pellejos = 2 sales
    expect(sal).toMatchObject({ vendidasUd: 3, costeVendido: 135, beneficio: 300 - 135, sinVenderBrutoUd: 7, usadasFabricarUd: 2, sinVenderUd: 5 });
  });
  it('totales sin doble conteo: el coste de la sal gastada solo está en el producto', () => {
    const { ops } = calcular([compraSal(5, 225), ventaPellejo(2, 400)]);
    const tot = totalOperaciones(ops);
    expect(tot.beneficio).toBe(325);            // 400 - 75, sin restar la sal otra vez
    expect(tot.invertido).toBe(75);
    expect(tot.gastado).toBe(225);
    expect(tot.costeInmovilizado).toBe(4 * 45); // no incluye la sal ya consumida
  });
  it('si el producto se compró lo que se vendió, no hay consumo', () => {
    const { ops } = calcular([compraSal(5, 225), buzon({ ...PELLEJO, tipo: 'comprada', n: 2, dinero: 200 }), ventaPellejo(2, 400)]);
    expect(por(ops, SAL.item)).toMatchObject({ usadasFabricarUd: 0, sinVenderUd: 5, fabricaciones: [] });
  });
  it('ventas de cantidad dudosa no generan consumo', () => {
    const antes = new Date(Date.parse('2026-11-30T15:30:00Z') - 86400000).toISOString();
    const filas = [
      compraSal(5, 225),
      buzon({ ...PELLEJO, tipo: 'vendida', n: 1, dinero: 400, t: antes, subido: antes }),
      buzon({ ...CUERO, tipo: 'comprada', n: 1, dinero: 1, t: antes }), // el cuero se mueve en montones
    ];
    const datos = { porCasa: porCasa(), objetos: new Map(), vendedorItems: new Map(), libro: null } as unknown as Datos;
    const fuente = fuentesSinCompra(filas, datos, AHORA, null);
    const ops = operacionesPorObjeto(filas, { ahoraMs: AHORA, apilable: () => true, recetaSinCompra: recetasFabricacion(fuente) });
    expect(por(ops, PELLEJO.item).cantidadDudosa).toBe(true);
    expect(por(ops, SAL.item)).toMatchObject({ usadasFabricarUd: 0, sinVenderUd: 5 });
  });
});

describe('cadenas', () => {
  const rec: Record<number, RecetaCoste> = {
    2: { cantidad: 1, mats: [[1, 2]], transmutacion: false }, // 2 ← 2×1
    3: { cantidad: 1, mats: [[2, 1]], transmutacion: false }, // 3 ← 1×2
  };
  const op = (filas: ReturnType<typeof buzon>[]) => operacionesPorObjeto(filas, { ahoraMs: AHORA, recetaSinCompra: (i) => rec[i] ?? null });
  it('un intermedio fabricado y gastado en otro producto consume a su vez sus materiales (un nivel más)', () => {
    const r = op([
      buzon({ item: 1, nombre: 'Mineral', tipo: 'comprada', n: 20, dinero: 200 }),
      buzon({ item: 3, nombre: 'Final', tipo: 'vendida', n: 4, dinero: 400 }),
    ]);
    expect(por(r, 1)).toMatchObject({ usadasFabricarUd: 8, sinVenderUd: 12 });
  });
  it('un ciclo de recetas no se cuelga y da un número finito', () => {
    const ciclo: Record<number, RecetaCoste> = { 1: { cantidad: 1, mats: [[2, 1]], transmutacion: true }, 2: { cantidad: 1, mats: [[1, 1]], transmutacion: true } };
    const r = operacionesPorObjeto([buzon({ item: 1, nombre: 'A', tipo: 'vendida', n: 3, dinero: 30 }), buzon({ item: 2, nombre: 'B', tipo: 'comprada', n: 50, dinero: 50 })], { ahoraMs: AHORA, recetaSinCompra: (i) => ciclo[i] ?? null });
    expect(Number.isFinite(por(r, 2).sinVenderUd)).toBe(true);
  });
});

describe('objetosRelacionados', () => {
  it('para el producto: él y sus materiales; para el material: él, los productos que lo usan y sus materiales', () => {
    const deProducto = objetosRelacionados(PELLEJO.item);
    expect(deProducto.slice(0, 3)).toEqual([PELLEJO.item, CUERO.item, SAL.item]);
    const deSal = objetosRelacionados(SAL.item);
    expect(deSal).toEqual(expect.arrayContaining([SAL.item, PELLEJO.item, CUERO.item]));
  });
});
