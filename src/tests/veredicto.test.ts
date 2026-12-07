import { describe, expect, it } from 'vitest';
import { compararPrecio, precioHabitual, textoComparacion, veredicto, type Habitual } from '../veredicto';
import { AHORA, H, fila, resumen, resumenVendedor } from './fixtures';

const habitual = (precio: number): Habitual => ({ precio, puntos: 24, dias: 7 });
/** `n` filas horarias consecutivas hasta AHORA con ese precio. */
const horas = (n: number, precio: number, o = {}) => Array.from({ length: n }, (_, i) => fila({ t: new Date(AHORA - i * H).toISOString(), precio_min: precio, listadas: 5, ...o }));

describe('precioHabitual', () => {
  it('mediana del precio mínimo hora a hora de los últimos 7 días', () => {
    const h = precioHabitual([...horas(12, 1000), ...horas(12, 3000).map((f, i) => ({ ...f, t: new Date(AHORA - (12 + i) * H).toISOString() }))], 113, AHORA)!;
    expect(h.dias).toBe(7);
    expect(h.puntos).toBe(24);
    expect(h.precio).toBe(2000); // mediana de 12 × 1000 y 12 × 3000
  });
  it('con menos de 12 horas, amplía a 30 días (y a partir de 6 sirve)', () => {
    const h = precioHabitual(horas(8, 1000), 113, AHORA)!;
    expect(h).toMatchObject({ dias: 30, puntos: 8, precio: 1000 });
  });
  it('con menos de 6 horas no hay precio habitual', () => {
    expect(precioHabitual(horas(5, 1000), 113, AHORA)).toBeNull();
    expect(precioHabitual([], 113, AHORA)).toBeNull();
  });
  it('una fila sin nada en venta corta la serie y no cuenta', () => {
    const filas = [...horas(24, 1000)];
    filas[0] = { ...filas[0], listadas: 0, precio_min: null };
    expect(precioHabitual(filas, 113, AHORA)!.puntos).toBe(23);
  });
  it('solo mira la casa pedida', () => {
    expect(precioHabitual(horas(24, 1000), 116, AHORA)).toBeNull();
  });
});

describe('compararPrecio / textoComparacion', () => {
  it('barato, normal y caro con umbral del 15 %', () => {
    expect(compararPrecio(840, habitual(1000))!.situacion).toBe('barato');
    expect(compararPrecio(900, habitual(1000))!.situacion).toBe('normal');
    expect(compararPrecio(1100, habitual(1000))!.situacion).toBe('normal');
    expect(compararPrecio(1160, habitual(1000))!.situacion).toBe('caro');
  });
  it('null sin habitual o sin precio actual', () => {
    expect(compararPrecio(100, null)).toBeNull();
    expect(compararPrecio(null, habitual(1000))).toBeNull();
    expect(compararPrecio(0, habitual(1000))).toBeNull();
    expect(compararPrecio(100, habitual(0))).toBeNull();
  });
  it('texto con el porcentaje y su signo', () => {
    expect(textoComparacion(compararPrecio(840, habitual(1000))!)).toBe('Más barato de lo normal (−16 %): buen momento para comprar');
    expect(textoComparacion(compararPrecio(1200, habitual(1000))!)).toContain('(+20 %)');
    expect(textoComparacion(compararPrecio(1000, habitual(1000))!)).toBe('En su precio habitual');
  });
});

describe('veredicto', () => {
  it('sin resumen en ninguna casa: gris', () => {
    const v = veredicto({}, {}, AHORA);
    expect(v.color).toBe('gris');
    expect(v.titulo).toBe('Sin datos de este objeto');
  });
  it('sin nada a la venta ni ventas: gris', () => {
    expect(veredicto({ 113: resumen({ listadas: 0 }) }, {}, AHORA).titulo).toBe('Casi no hay mercado de este objeto');
  });
  it('se vende rápido, con datos fiables y frescos: verde', () => {
    const v = veredicto({ 113: resumenVendedor({ vend_tot: 240, oro_tot: 480000 }) }, {}, AHORA); // 24/día; tasa 240/260
    expect(v.color).toBe('verde');
    expect(v.titulo).toBe('Se vende rápido');
    expect(v.frases[0]).toContain('24 unidades al día');
    expect(v.frases[0]).toContain('6 al día es una cantidad prudente');
  });
  it('ritmo normal: verde', () => {
    const v = veredicto({ 113: resumenVendedor({ vend_tot: 120, cad_tot: 100 }) }, {}, AHORA); // 12/día, tasa 55 %: ni rápido ni poco
    expect(v.titulo).toBe('Se vende a ritmo normal');
    expect(v.color).toBe('verde');
  });
  it('dato viejo o poco fiable: nunca verde', () => {
    const viejo = resumenVendedor({ vend_tot: 240, t_foto: new Date(AHORA - 4 * H).toISOString() });
    const v = veredicto({ 113: viejo }, {}, AHORA);
    expect(v.color).toBe('ambar');
    expect(v.motivos.join(' ')).toContain('nunca sale en verde');
    const pocos = veredicto({ 113: resumenVendedor({ vend_tot: 240, of_vend_tot: 0 }) }, {}, AHORA);
    expect(pocos.color).toBe('ambar');
    expect(pocos.frases).toContain('Hay pocos datos, tómalo con cuidado.');
  });
  it('se vende poco: ámbar', () => {
    const v = veredicto({ 113: resumenVendedor({ vend_tot: 24, cad_tot: 0 }) }, {}, AHORA); // 2,4/día
    expect(v.color).toBe('ambar');
    expect(v.titulo).toBe('Se vende poco: no metas mucho');
  });
  it('rojo con menos de una venta al día', () => {
    const v = veredicto({ 113: resumenVendedor({ vend_tot: 5, oro_tot: 10000 }) }, {}, AHORA); // 0,5/día
    expect(v.color).toBe('rojo');
    expect(v.titulo).toBe('Se vende poco: no metas mucho');
    expect(v.frases[0]).toContain('menos de una al día');
  });
  it('elige la casa que deja más limpio por unidad', () => {
    const v = veredicto({
      113: resumenVendedor({ casa: 113, oro_tot: 200000 }), // 2000 * 0,95 = 1900
      116: resumenVendedor({ casa: 116, oro_tot: 300000 }), // 3000 * 0,85 = 2550
    }, {}, AHORA);
    expect(v.frases[1]).toContain('Donde más deja es Aguasnegras');
  });
  it('añade la comparación con el precio habitual', () => {
    const r = resumenVendedor({ vend_tot: 240 });
    const v = veredicto({ 113: r }, { 113: compararPrecio(1200, habitual(1000)) }, AHORA);
    expect(v.frases.join(' ')).toContain('más caro de lo normal');
    expect(v.motivos.join(' ')).toContain('habitual');
  });
});
