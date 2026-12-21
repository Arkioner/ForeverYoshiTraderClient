import { describe, expect, it } from 'vitest';
import type { ReboteFila } from '../tipos';
import { calcularVaiven, momentoDe } from '../vaiven';

const fila = (o: Partial<ReboteFila> = {}): ReboteFila => ({
  casa: 113, item: 1, dias: 21, ciclos: 3, bajo: 1000, alto: 2000, venta_media: 1500, vend_dia: 10, venta_alta: 1800, vend_alta: 8,
  ultimo_pmin: 1500, ultimo_dia: '2026-12-20', serie: [1000, 2000, 1000, 2000], ...o,
});
const sin = () => undefined;

describe('posición y momento', () => {
  it('comprar abajo, esperar en medio, vender arriba', () => {
    const [a] = calcularVaiven([fila()], () => 1100);
    expect(a.posicion).toBeCloseTo(0.1);
    expect(a.momento).toBe('comprar');
    expect(calcularVaiven([fila()], () => 1500)[0].momento).toBe('esperar');
    expect(calcularVaiven([fila()], () => 1900)[0].momento).toBe('vender');
  });
  it('por debajo del bajo es negativa; límites 0,25 y 0,75', () => {
    expect(calcularVaiven([fila()], () => 800)[0].posicion).toBeCloseTo(-0.2);
    expect(momentoDe(0.25)).toBe('comprar');
    expect(momentoDe(0.75)).toBe('vender');
  });
});

describe('neto y comisión', () => {
  it('Horda 5 % y Aguasnegras 15 %', () => {
    const h = calcularVaiven([fila({ casa: 113 })], sin)[0];
    const a = calcularVaiven([fila({ casa: 116 })], sin)[0];
    expect(h.neto).toBeCloseTo(1800 * 0.95 - 1000);
    expect(a.neto).toBeCloseTo(1800 * 0.85 - 1000);
    expect(h.margen).toBeCloseTo(0.71);
    expect(h.netoAhora).toBeCloseTo(1800 * 0.95 - 1500);
  });
  it('descarta neto <= 0', () => {
    expect(calcularVaiven([fila({ casa: 116, bajo: 1700, alto: 2000, venta_alta: 2000 })], sin)).toHaveLength(0);
  });
});

describe('precioAhora y unidades', () => {
  it('usa el resumen si es > 0; si no, ultimo_pmin', () => {
    expect(calcularVaiven([fila()], () => 1234)[0].precioAhora).toBe(1234);
    expect(calcularVaiven([fila()], sin)[0].precioAhora).toBe(1500);
    expect(calcularVaiven([fila()], () => 0)[0].precioAhora).toBe(1500);
  });
  it('unidades: 25 % de lo vendido en un día alto, mínimo 1', () => {
    expect(calcularVaiven([fila({ vend_alta: 20 })], sin)[0].unidades).toBe(5);
    const v = calcularVaiven([fila({ vend_alta: 0.3 })], sin)[0];
    expect(v.unidades).toBe(1);
    expect(v.beneficio).toBeCloseTo(v.neto);
  });
});
