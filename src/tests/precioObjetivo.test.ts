import { describe, expect, it } from 'vitest';
import { HORIZONTES, PRUDENCIA, cuantilesVenta, precioObjetivo, type CuantilesVenta } from '../precioObjetivo';
import { AHORA, H, fila } from './fixtures';

const hace = (h: number) => new Date(AHORA - h * H).toISOString();

describe('cuantilesVenta', () => {
  const horarias = (precios: number[]) => precios.map((p, i) => fila({ t: hace(i), vend: 1, oro: p }));
  it('null sin filas o con menos de 6 horas con ventas', () => {
    expect(cuantilesVenta([])).toBeNull();
    expect(cuantilesVenta(horarias([100, 110, 120, 130, 140]))).toBeNull();
  });
  it('cuantiles interpolados del precio medio por hora', () => {
    const r = cuantilesVenta(horarias([100, 110, 120, 130, 140, 150, 160, 170, 180, 190]))!;
    expect(r.nv).toBe(10);
    expect(r.q10).toBe(109); // 100 + 10 * 0,9
    expect(r.q50).toBe(145);
    expect(r.q90).toBe(181);
    expect(r.nt).toBe(48);
  });
  it('m12 es el mayor precio medio de las últimas 12 h', () => {
    const r = cuantilesVenta(horarias([100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 500, 100]))!;
    expect(r.m12).toBe(100); // el 500 está en la hora 12: ya fuera de las últimas 12 h
    const r2 = cuantilesVenta(horarias([100, 100, 100, 100, 100, 100, 300]))!;
    expect(r2.m12).toBe(300);
  });
  it('descarta filas diarias, sin ventas y de más de 48 h', () => {
    const filas = [...horarias([100, 100, 100, 100, 100, 100]), fila({ t: hace(2), horas: 24, vend: 5, oro: 5000 }), fila({ t: hace(3), vend: 0, oro: 0 }), fila({ t: hace(60), vend: 1, oro: 9999 })];
    const r = cuantilesVenta(filas)!;
    expect(r.nv).toBe(6);
    expect(r.q90).toBe(100);
  });
  it('el precio medio por hora es oro / vendidas, redondeado hacia abajo', () => {
    const r = cuantilesVenta(Array.from({ length: 6 }, (_, i) => fila({ t: hace(i), vend: 3, oro: 1000 })))!;
    expect(r.q50).toBe(333);
  });
});

describe('precioObjetivo', () => {
  const niveles = [{ precio: 100, cantidad: 2 }, { precio: 110, cantidad: 3 }, { precio: 150, cantidad: 10 }];
  const base = { niveles, ventasDia: 60, comision: 0.05, deposito: 5 };
  const cv: CuantilesVenta = { q10: 90, q25: 95, q50: 105, q75: 120, q90: 140, nv: 20, m12: 0, nt: 48 };

  it('null sin libro o sin ventas', () => {
    expect(precioObjetivo({ ...base, niveles: [] })).toBeNull();
    expect(precioObjetivo({ ...base, ventasDia: 0 })).toBeNull();
  });
  it('sin historial usa solo el libro: hueco donde las ventas de 2 h absorben lo de delante', () => {
    // absorbe = 60 * 2/24 * 0,7 = 3,5 -> tras 2 y 5 unidades pasa en el nivel de 110: precio 109
    const r = precioObjetivo(base)!;
    expect(r.sinHistorial).toBe(true);
    expect(r.min).toBe(100);
    expect(r.corte1c).toBe(99);
    expect(HORIZONTES.map((h) => r.opciones[h].precio)).toEqual([109, 109, 109]);
    expect(r.opciones.rapido.delante).toBe(2);
    expect(r.opciones.rapido.pHist).toBeNull();
    expect(r.opciones.rapido.extra).toBe(10);
    expect(r.plano).toBe(false);
  });
  it('sin hueco en el libro todos los precios son mínimo - 1 (plano)', () => {
    const r = precioObjetivo({ ...base, ventasDia: 12 })!; // absorbe 0,7: el primer nivel ya lo supera
    expect(HORIZONTES.map((h) => r.opciones[h].precio)).toEqual([99, 99, 99]);
    expect(r.plano).toBe(true);
  });
  it('si el libro se acaba antes marca finLibro y usa el último nivel - 1', () => {
    const r = precioObjetivo({ ...base, niveles: [{ precio: 100, cantidad: 1 }], ventasDia: 240 })!;
    expect(r.opciones.rapido.precio).toBe(99);
    expect(r.opciones.rapido.finLibro).toBe(true);
  });
  it('con historial: rápido y equilibrado en la mediana, paciente en el percentil 75', () => {
    const r = precioObjetivo({ ...base, cv })!;
    expect(r.sinHistorial).toBe(false);
    expect(r.opciones.rapido.precio).toBe(105);
    expect(r.opciones.equilibrado.precio).toBe(105);
    expect(r.opciones.paciente.precio).toBe(120);
    expect(r.opciones.paciente.delante).toBe(5);
    expect(r.opciones.paciente.f).toBeCloseTo((20 / 48) * 0.25);
  });
  it('los precios son crecientes con el horizonte y los precios nunca bajan de mínimo - 1', () => {
    const r = precioObjetivo({ ...base, cv: { ...cv, q50: 50, q75: 60 } })!;
    expect(r.opciones.rapido.precio).toBe(99);
    expect(r.opciones.equilibrado.precio).toBeGreaterThanOrEqual(r.opciones.rapido.precio);
    expect(r.opciones.paciente.precio).toBeGreaterThanOrEqual(r.opciones.equilibrado.precio);
  });
  it('el techo de las últimas 12 h limita el precio', () => {
    const r = precioObjetivo({ ...base, cv: { ...cv, m12: 102 } })!;
    expect(r.opciones.paciente.precio).toBe(102);
  });
  it('probabilidad acotada entre 5 % y 95 % y neto esperado coherente', () => {
    const r = precioObjetivo({ ...base, cv })!;
    for (const h of HORIZONTES) {
      const o = r.opciones[h];
      expect(o.p).toBeGreaterThanOrEqual(0.05);
      expect(o.p).toBeLessThanOrEqual(0.95);
      expect(o.ev).toBeCloseTo(o.p * o.precio * 0.95 + (1 - o.p) * (99 * 0.95 - 5));
    }
  });
  it('más unidades propias bajan la probabilidad según el libro', () => {
    const una = precioObjetivo({ ...base, misUnidades: 1 })!.opciones.rapido.pLibro;
    const diez = precioObjetivo({ ...base, misUnidades: 10 })!.opciones.rapido.pLibro;
    expect(una).toBeCloseTo((60 * PRUDENCIA) / (2 + 1));
    expect(diez).toBeLessThan(una);
  });
  it('el recomendado es el de mayor neto esperado', () => {
    const r = precioObjetivo({ ...base, cv })!;
    const mejor = HORIZONTES.reduce((a, b) => (r.opciones[b].ev > r.opciones[a].ev ? b : a));
    expect(r.recomendado).toBe(mejor);
  });
});
