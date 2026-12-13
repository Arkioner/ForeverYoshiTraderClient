import { describe, expect, it } from 'vitest';
import { CORTE_CANTIDAD_VENTA } from '../gananciaObjeto';
import { gananciaVenderAhora, operacionesPorObjeto, totalOperaciones, ultimasOperaciones, type OpcionesOperaciones } from '../misOperaciones';
import { AHORA, DIA, H, buzon } from './fixtures';

const t = (ms = H) => new Date(AHORA - ms).toISOString();
const op = (o: Partial<OpcionesOperaciones> = {}): OpcionesOperaciones => ({ ahoraMs: AHORA, ...o });
const P = { item: 7, nombre: 'Poción' };

describe('operacionesPorObjeto', () => {
  it('compra y venta parcial: beneficio solo sobre lo vendido y resto sin vender', () => {
    const [f] = operacionesPorObjeto([
      buzon({ ...P, tipo: 'comprada', n: 120, dinero: 1200, t: t(5 * H) }),
      buzon({ ...P, tipo: 'vendida', n: 100, dinero: 1700, comision: 100, t: t(2 * H) }),
    ], op());
    expect(f).toMatchObject({ compradasUd: 120, gastado: 1200, precioMedioCompra: 10, vendidasUd: 100, ingresado: 1700, bruto: 1800, comision: 100, costeMedio: 10 });
    expect(f.precioMedioVentaNeto).toBe(17);
    expect(f.precioMedioVentaBruto).toBe(18);
    expect(f).toMatchObject({ costeVendido: 1000, beneficio: 700, unidadesSinCoste: 0, unidadesExceso: 0, sinVenderUd: 20, costeInmovilizado: 200 });
    expect(f.margen).toBeCloseTo(0.7);
  });
  it('costes medios ponderados con varias compras y última compra/venta', () => {
    const [f] = operacionesPorObjeto([
      buzon({ ...P, tipo: 'comprada', n: 10, dinero: 100, t: t(10 * H) }),
      buzon({ ...P, tipo: 'comprada', n: 30, dinero: 600, t: t(4 * H) }),
      buzon({ ...P, tipo: 'vendida', n: 5, dinero: 100, t: t(3 * H) }),
      buzon({ ...P, tipo: 'vendida', n: 5, dinero: 150, t: t(1 * H) }),
    ], op());
    expect(f.costeMedio).toBe(17.5);
    expect(f.ultimaCompra).toEqual({ t: t(4 * H), precioUd: 20 });
    expect(f.ultimaVenta).toEqual({ t: t(1 * H), precioUd: 30 });
    expect(f.ultimaOperacion).toBe(t(1 * H));
  });
  it('venta sin compras: exceso desconocido queda fuera del beneficio', () => {
    const [f] = operacionesPorObjeto([buzon({ ...P, tipo: 'vendida', n: 4, dinero: 400 })], op());
    expect(f).toMatchObject({ costeMedio: null, unidadesExceso: 4, unidadesSinCoste: 4, beneficio: null, margen: null, sinVenderUd: 0 });
  });
  it('venta sin compras con coste de botín o fabricado conocido', () => {
    const [bot] = operacionesPorObjeto([buzon({ ...P, tipo: 'vendida', n: 4, dinero: 400 })], op({ costeSinCompra: () => 0 }));
    expect(bot).toMatchObject({ unidadesSinCoste: 0, costeVendido: 0, beneficio: 400, margen: null });
    const [fab] = operacionesPorObjeto([buzon({ ...P, tipo: 'vendida', n: 4, dinero: 400 })], op({ costeSinCompra: () => 50 }));
    expect(fab).toMatchObject({ costeVendido: 200, beneficio: 200 });
    expect(fab.margen).toBeCloseTo(1);
  });
  it('exceso con coste conocido se suma al de compras; sin él, se excluye proporcionalmente', () => {
    const filas = [
      buzon({ ...P, tipo: 'comprada', n: 5, dinero: 50 }),
      buzon({ ...P, tipo: 'vendida', n: 10, dinero: 500 }),
    ];
    const [con] = operacionesPorObjeto(filas, op({ costeSinCompra: () => 20 }));
    expect(con).toMatchObject({ unidadesConCompra: 5, unidadesExceso: 5, costeVendido: 50 + 100, beneficio: 350 });
    const [sin] = operacionesPorObjeto(filas, op());
    // solo las 5 con compra: ingresado proporcional 250 - coste 50
    expect(sin).toMatchObject({ unidadesSinCoste: 5, costeVendido: 50, beneficio: 200 });
  });
  it('pérdidas: vender por debajo del coste da beneficio y margen negativos', () => {
    const [f] = operacionesPorObjeto([
      buzon({ ...P, tipo: 'comprada', n: 10, dinero: 1000 }),
      buzon({ ...P, tipo: 'vendida', n: 10, dinero: 600 }),
    ], op());
    expect(f.beneficio).toBe(-400);
    expect(f.margen).toBeCloseTo(-0.4);
    expect(f.sinVenderUd).toBe(0);
  });
  it('los depósitos perdidos restan (exactos y estimados)', () => {
    const [f] = operacionesPorObjeto([
      buzon({ ...P, tipo: 'comprada', n: 10, dinero: 1000 }),
      buzon({ ...P, tipo: 'vendida', n: 10, dinero: 1500, deposito: 20 }),
      buzon({ ...P, tipo: 'caducada', n: 1, deposito: 30 }),
      buzon({ ...P, tipo: 'cancelada', n: 5, deposito: null }), // estimado: 2 por unidad × 5
    ], op());
    expect(f.perdidas).toBe(2);
    expect(f.depositosPerdidos).toBe(40);
    expect(f.beneficio).toBe(1500 - 1000 - 40);
  });
  it('solo caducadas: beneficio negativo por los depósitos', () => {
    const [f] = operacionesPorObjeto([buzon({ ...P, tipo: 'caducada', n: 1, deposito: 25 })], op());
    expect(f).toMatchObject({ beneficio: -25, vendidasUd: 0, margen: -1 });
  });
  it('desglose por casa', () => {
    const [f] = operacionesPorObjeto([
      buzon({ ...P, tipo: 'comprada', n: 10, dinero: 100, casa: 113 }),
      buzon({ ...P, tipo: 'comprada', n: 10, dinero: 300, casa: 116 }),
      buzon({ ...P, tipo: 'vendida', n: 4, dinero: 200, casa: 116 }),
      buzon({ ...P, tipo: 'vendida', n: 6, dinero: 600, casa: 113 }),
    ], op());
    expect(f.compradasPorCasa).toEqual({ 113: { unidades: 10, dinero: 100 }, 116: { unidades: 10, dinero: 300 } });
    expect(f.vendidasPorCasa).toEqual({ 113: { unidades: 6, dinero: 600 }, 116: { unidades: 4, dinero: 200 } });
  });
  it('vendedor: compras al vendedor cuentan en el coste y ventas al vendedor en el beneficio, pero aparte en el desglose', () => {
    const [f] = operacionesPorObjeto([
      buzon({ ...P, tipo: 'vendedor_compra', n: 10, dinero: 100 }),
      buzon({ ...P, tipo: 'vendedor_venta', n: 4, dinero: 80 }),
      buzon({ ...P, tipo: 'vendida', n: 2, dinero: 60 }),
    ], op());
    expect(f).toMatchObject({ compradasUd: 0, vendedorCompradasUd: 10, vendedorGastado: 100, vendidasUd: 2, vendedorVendidasUd: 4, vendedorIngresado: 80, costeMedio: 10 });
    expect(f.unidadesVendidas).toBe(6);
    expect(f.beneficio).toBe(140 - 60);
    expect(f.sinVenderUd).toBe(4);
    expect(f.precioMedioCompra).toBeNull();
  });
  it('cantidades no fiables: venta antigua de 1 unidad en un objeto apilable se aparta si hay ventas fiables', () => {
    const antes = new Date(CORTE_CANTIDAD_VENTA - DIA).toISOString();
    const [f] = operacionesPorObjeto([
      buzon({ ...P, tipo: 'comprada', n: 40, dinero: 400, t: antes }),
      buzon({ ...P, tipo: 'vendida', n: 1, dinero: 300, t: antes, subido: antes }), // dudosa
      buzon({ ...P, tipo: 'vendida', n: 10, dinero: 250 }),
    ], op());
    expect(f).toMatchObject({ vendidasUd: 10, ingresado: 250, ventasDudosas: 1, ingresadoDudoso: 300, cantidadDudosa: false, beneficio: 150, sinVenderIncierto: true });
    expect(f.precioMedioVentaNeto).toBe(25);
  });
  it('si solo hay ventas dudosas, se muestran con aviso y no entran en el total', () => {
    const antes = new Date(CORTE_CANTIDAD_VENTA - DIA).toISOString();
    const filas = [
      buzon({ ...P, tipo: 'comprada', n: 40, dinero: 400, t: antes }),
      buzon({ ...P, tipo: 'vendida', n: 1, dinero: 300, t: antes, subido: antes }),
    ];
    const [f] = operacionesPorObjeto(filas, op({ apilable: () => true }));
    expect(f).toMatchObject({ cantidadDudosa: true, vendidasUd: 1, ingresado: 300 });
    expect(totalOperaciones([f])).toMatchObject({ beneficio: 0, invertido: 0, excluidos: 1 });
  });
  it('una venta de 1 unidad de un objeto no apilable no es dudosa', () => {
    const antes = new Date(CORTE_CANTIDAD_VENTA - DIA).toISOString();
    const [f] = operacionesPorObjeto([buzon({ ...P, tipo: 'vendida', n: 1, dinero: 300, t: antes, subido: antes })], op({ apilable: () => false }));
    expect(f).toMatchObject({ cantidadDudosa: false, vendidasUd: 1 });
  });
  it('periodo: lo mostrado se recorta pero el coste y lo sin vender usan todo el historial', () => {
    const [f] = operacionesPorObjeto([
      buzon({ ...P, tipo: 'comprada', n: 10, dinero: 100, t: t(40 * DIA) }),
      buzon({ ...P, tipo: 'vendida', n: 3, dinero: 90, t: t(40 * DIA + H) }),
      buzon({ ...P, tipo: 'vendida', n: 2, dinero: 60, t: t(H) }),
    ], op({ periodo: '7' }));
    expect(f).toMatchObject({ compradasUd: 0, vendidasUd: 2, costeMedio: 10, beneficio: 40, sinVenderUd: 5 });
  });
  it('un objeto sin operaciones en el periodo no sale', () => {
    expect(operacionesPorObjeto([buzon({ ...P, tipo: 'comprada', n: 1, dinero: 10, t: t(40 * DIA) })], op({ periodo: '7' }))).toEqual([]);
  });
  it('filtra por personaje y agrupa por id aunque falte el id en alguna fila', () => {
    const filas = [
      buzon({ ...P, pj: 'A', tipo: 'comprada', n: 10, dinero: 100 }),
      buzon({ item: null, nombre: 'Poción', pj: 'A', tipo: 'vendida', n: 5, dinero: 100 }),
      buzon({ ...P, pj: 'B', tipo: 'vendida', n: 9, dinero: 900 }),
      buzon({ item: null, nombre: 'Sin id', pj: 'A', tipo: 'vendida', n: 1, dinero: 5 }),
    ];
    const a = operacionesPorObjeto(filas, op({ pj: 'A' }));
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ vendidasUd: 5, beneficio: 50 });
    expect(operacionesPorObjeto(filas, op({ pj: null }))[0].vendidasUd).toBe(14);
  });
  it('ignora tipos que no son operaciones', () => {
    expect(operacionesPorObjeto([buzon({ ...P, tipo: 'drop', n: 3 }), buzon({ ...P, tipo: 'reparacion', dinero: 5 })], op())).toEqual([]);
  });
  it('sin vender nunca es negativo', () => {
    const [f] = operacionesPorObjeto([
      buzon({ ...P, tipo: 'comprada', n: 2, dinero: 20 }),
      buzon({ ...P, tipo: 'vendida', n: 5, dinero: 100 }),
    ], op());
    expect(f.sinVenderUd).toBe(0);
    expect(f.costeInmovilizado).toBe(0);
  });
});

describe('totalOperaciones', () => {
  it('suma beneficio e inversión y cuenta los excluidos', () => {
    const a = operacionesPorObjeto([
      buzon({ item: 1, nombre: 'A', tipo: 'comprada', n: 10, dinero: 100 }),
      buzon({ item: 1, nombre: 'A', tipo: 'vendida', n: 10, dinero: 300 }),
      buzon({ item: 2, nombre: 'B', tipo: 'vendida', n: 1, dinero: 50 }),
    ], op());
    const tot = totalOperaciones(a);
    expect(tot).toMatchObject({ beneficio: 200, invertido: 100, gastado: 100, excluidos: 1 });
    expect(tot.margen).toBeCloseTo(2);
  });
});

describe('gananciaVenderAhora y ultimasOperaciones', () => {
  it('descuenta la comisión de la casa', () => {
    expect(gananciaVenderAhora(2000, 0.05, 1000)).toBeCloseTo(900);
    expect(gananciaVenderAhora(2000, 0.15, 1000)).toBeCloseTo(700);
  });
  it('ordena de más reciente a más antigua, corta y descarta otros tipos', () => {
    const r = ultimasOperaciones([
      buzon({ ...P, tipo: 'comprada', t: t(5 * H) }),
      buzon({ ...P, tipo: 'drop', t: t(1 * H) }),
      buzon({ ...P, tipo: 'vendida', t: t(2 * H) }),
      buzon({ ...P, tipo: 'caducada', t: t(9 * H) }),
    ], 2);
    expect(r.map((x) => x.tipo)).toEqual(['vendida', 'comprada']);
  });
});
