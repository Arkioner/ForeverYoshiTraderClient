import { describe, expect, it } from 'vitest';
import { DIFERENCIA_MIN, perfilPrecio } from '../perfilPrecio';
import type { Perfil } from '../tipos';
import { H, fila } from './fixtures';

/** Un día completo (9 de marzo de 2026 en Madrid, UTC+1): 24 filas horarias. */
function diaCompleto(precio: (hora: number) => number, listadas = (_h: number) => 10) {
  return Array.from({ length: 24 }, (_, hora) => fila({
    t: new Date(Date.UTC(2026, 2, 8, 23) + hora * H).toISOString(), // 00:00 Madrid + hora
    precio_min: precio(hora), listadas: listadas(hora),
  }));
}

describe('perfilPrecio con historial reciente', () => {
  it('sin datos', () => {
    const r = perfilPrecio(undefined, [], 113);
    expect(r.hayDatos).toBe(false);
    expect(r.mejorCompra).toBeNull();
    expect(r.horas).toHaveLength(24);
  });
  it('encuentra la hora más barata y su precio relativo', () => {
    const r = perfilPrecio(undefined, diaCompleto((h) => (h === 4 ? 80 : 100)), 113);
    expect(r.hayDatos).toBe(true);
    expect(r.mejorCompra).toBe(4);
    const media = (23 * 100 + 80) / 24;
    expect(r.relCompra).toBeCloseTo(80 / media);
    expect(r.horas[4].precioAbs).toBe(80);
    expect(r.dias).toBe(1);
    expect(r.plano).toBe(false);
  });
  it('la mejor hora para vender es la de precio relativo más alto (la primera si empatan)', () => {
    const r = perfilPrecio(undefined, diaCompleto((h) => (h === 4 ? 80 : h === 18 ? 130 : 100)), 113);
    expect(r.mejorVenta).toBe(18);
  });
  it('filtra la mejor hora de venta por las ventas por hora', () => {
    const ventasHora = Array.from({ length: 24 }, (_, h) => (h === 15 ? 24 : 0));
    const r = perfilPrecio(undefined, diaCompleto((h) => (h === 18 ? 130 : 100)), 113, ventasHora);
    expect(r.mejorVenta).toBe(15);
  });
  it('precios constantes: plano', () => {
    const r = perfilPrecio(undefined, diaCompleto(() => 100), 113);
    expect(r.plano).toBe(true);
    expect(r.relCompra).toBeCloseTo(1);
    expect(DIFERENCIA_MIN).toBe(0.02);
  });
  it('un día con menos de 12 horas no cuenta', () => {
    expect(perfilPrecio(undefined, diaCompleto(() => 100).slice(0, 11), 113).hayDatos).toBe(false);
  });
  it('ignora otra casa y filas diarias', () => {
    expect(perfilPrecio(undefined, diaCompleto(() => 100), 116).hayDatos).toBe(false);
    expect(perfilPrecio(undefined, diaCompleto(() => 100).map((f) => ({ ...f, horas: 24 })), 113).hayDatos).toBe(false);
  });
  it('las horas sin precio mínimo no cuentan para la media', () => {
    const r = perfilPrecio(undefined, diaCompleto((h) => (h < 12 ? 100 : 0)), 113);
    expect(r.horas[0].precioRel).toBeCloseTo(1);
    expect(r.horas[20].precioRel).toBeNull();
  });
});

describe('perfilPrecio con el perfil acumulado del servidor', () => {
  const perfil = (precio: number[], casa: 113 | 116 = 113): Perfil => ({
    horas: [], dias: [], obs: [],
    precios: [{ casa, n: new Array(24).fill(10), precio, oferta: new Array(24).fill(1000) }],
  });
  it('promedia sumas / n / 1000', () => {
    const p = new Array(24).fill(10000);
    p[3] = 9000;
    const r = perfilPrecio(perfil(p), [], 113);
    expect(r.horas[3].precioRel).toBeCloseTo(0.9);
    expect(r.horas[0].precioRel).toBeCloseTo(1);
    expect(r.horas[0].ofertaRel).toBeCloseTo(0.1);
    expect(r.mejorCompra).toBe(3);
    expect(r.dias).toBe(10);
  });
  it('solo cuenta las sumas de la casa pedida', () => {
    expect(perfilPrecio(perfil(new Array(24).fill(10000), 116), [], 113).hayDatos).toBe(false);
  });
  it('se combina con el historial reciente', () => {
    const p = new Array(24).fill(10000);
    const r = perfilPrecio(perfil(p), diaCompleto(() => 100), 113);
    expect(r.horas[0].n).toBe(11);
  });
});
