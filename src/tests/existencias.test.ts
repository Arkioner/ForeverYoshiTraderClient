import { describe, expect, it } from 'vitest';
import type { Mercado } from '../fabricar';
import { agruparExistencias, antiguedadExistencias, precioRealista, salidas, textoDetalle, type FilaInventario } from '../existencias';
import type { Libro } from '../libro';
import { AHORA, H, objeto, porCasa, resumen, resumenVendedor } from './fixtures';

const inv = (o: Partial<FilaInventario> = {}): FilaInventario => ({ pj: 'Alata-Sv', sitio: 'bolsas', item: 1, n: 5, t: new Date(AHORA).toISOString(), ...o });

describe('agruparExistencias', () => {
  it('suma por objeto y guarda el detalle; ignora cantidades 0', () => {
    const e = agruparExistencias([inv(), inv({ sitio: 'banco', n: 10 }), inv({ item: 2, n: 0 }), inv({ item: 3, n: 1, pj: 'Otro-Sv' })]);
    expect(e.total.get(1)).toBe(15);
    expect(e.total.has(2)).toBe(false);
    expect(e.detalle.get(1)).toHaveLength(2);
    expect(e.filas).toBe(4);
  });
});

describe('antiguedadExistencias', () => {
  it('null sin filas', () => {
    expect(antiguedadExistencias([], AHORA)).toBeNull();
  });
  it('edad de la lectura más vieja y la más nueva', () => {
    const r = antiguedadExistencias([inv({ t: new Date(AHORA - 5 * H).toISOString() }), inv({ t: new Date(AHORA - H).toISOString() })], AHORA);
    expect(r).toEqual({ masVieja: 5 * H, masNueva: H });
  });
});

describe('textoDetalle', () => {
  it('agrupa por personaje y quita el reino', () => {
    const det = agruparExistencias([inv({ n: 30 }), inv({ sitio: 'banco', n: 10 }), inv({ pj: 'Otro-Sv', sitio: 'banco', n: 5 })]).detalle.get(1)!;
    expect(textoDetalle(det)).toBe('Alata: bolsas 30, banco 10 · Otro: banco 5');
  });
  it('si dos personajes se llaman igual en distintos reinos enseña el nombre completo', () => {
    const det = agruparExistencias([inv({ pj: 'Alata-Sv' }), inv({ pj: 'Alata-Mg', sitio: 'correo', n: 2 })]).detalle.get(1)!;
    expect(textoDetalle(det)).toBe('Alata-Sv: bolsas 5 · Alata-Mg: correo 2');
  });
});

describe('precioRealista / salidas', () => {
  const mercado = (rs: ReturnType<typeof resumen>[], objetos: [number, ReturnType<typeof objeto>][] = [], libro?: Libro): Mercado => ({ porCasa: porCasa(...rs), objetos: new Map(objetos), libro });

  it('el menor entre el mínimo y el precio medio de venta', () => {
    const r = resumenVendedor({ precio_min: 3000, oro_tot: 200000 }); // medio 2000
    expect(precioRealista(r, mercado([r]), false)).toBe(2000);
    const barata = resumenVendedor({ precio_min: 1500, oro_tot: 200000 });
    expect(precioRealista(barata, mercado([barata]), false)).toBe(1500);
  });
  it('exigirVentas sin ventas da null; sin ello usa el mínimo', () => {
    const r = resumen({ precio_min: 700 });
    expect(precioRealista(r, mercado([r]), true)).toBeNull();
    expect(precioRealista(r, mercado([r]), false)).toBe(700);
  });
  it('con libro cargado manda el mínimo del libro', () => {
    const r = resumenVendedor({ precio_min: 3000, oro_tot: 200000 });
    const libro: Libro = { fotos: {}, items: new Map([[1, [{ casa: 113, precio: 1200, cantidad: 3 }]]]) };
    expect(precioRealista(r, mercado([r], [], libro), false)).toBe(1200);
    const vacio: Libro = { fotos: {}, items: new Map([[1, []]]) };
    expect(precioRealista(r, mercado([r], [], vacio), false)).toBe(2000); // libro sin ofertas: queda el medio
  });
  it('sin ofertas en venta ni ventas no hay precio', () => {
    const r = resumen({ listadas: 0, precio_min: null });
    expect(precioRealista(r, mercado([r]), false)).toBeNull();
  });
  it('salidas ordena por neto tras comisión e incluye al vendedor', () => {
    const h = resumenVendedor({ casa: 113, precio_min: 2000, oro_tot: 200000 }); // 2000 * 0.95 = 1900
    const a = resumenVendedor({ casa: 116, precio_min: 2400, oro_tot: 240000 }); // 2400 * 0.85 = 2040
    const s = salidas(1, mercado([h, a], [[1, objeto({ id: 1, vendedor: 1950 })]]), true);
    expect(s.map((x) => x.casa)).toEqual([116, 0, 113]);
    expect(s[0].neto).toBeCloseTo(2040);
    expect(s[1]).toEqual({ casa: 0, neto: 1950, capacidad: null });
    expect(s[2].capacidad).toBe(2); // 25 % de 10/día
  });
  it('sin datos no hay salidas', () => {
    expect(salidas(1, mercado([]), false)).toEqual([]);
  });
});
