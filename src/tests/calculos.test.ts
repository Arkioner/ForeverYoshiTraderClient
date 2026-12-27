import { describe, expect, it } from 'vitest';
import {
  alertasQueSaltan, arbitraje, arbitrajesEntreCasas, capacidadCompra, capacidadVentaDia, claseEdad, coincideNombre, comprasAlVendedor,
  correoUnidad, edadMs, estadoDatos, estadoVigilado, fuentesParadas, fiabilidad, filtrarArbitrajes, normalizar, oroComprometido, oroDia,
  ordenEstaActiva, precioMaximoCompra, precioVentaMedio, resumenOrdenes, tasaVenta, ventasAlVendedor, ventasDia, type OrdenMinima,
} from '../calculos';
import type { Vigilado } from '../tipos';
import { AHORA, H, objeto, porCasa, resumen, resumenVendedor } from './fixtures';

describe('ventasDia / precioVentaMedio / tasaVenta', () => {
  it('ventasDia normaliza a 24 h', () => {
    expect(ventasDia(resumen({ vend_tot: 48, horas_tot: 48 }))).toBe(24);
    expect(ventasDia(resumen({ vend_tot: 5, horas_tot: 24 }))).toBe(5);
  });
  it('ventasDia sin horas es 0', () => {
    expect(ventasDia(resumen({ vend_tot: 10, horas_tot: 0 }))).toBe(0);
  });
  it('precioVentaMedio divide oro entre ventas', () => {
    expect(precioVentaMedio(resumen({ vend_tot: 4, oro_tot: 10000 }))).toBe(2500);
  });
  it('precioVentaMedio sin ventas es null', () => {
    expect(precioVentaMedio(resumen())).toBeNull();
  });
  it('tasaVenta = vendidas / (vendidas + caducadas + canceladas)', () => {
    expect(tasaVenta(resumen({ vend_tot: 6, cad_tot: 3, canc_tot: 1 }))).toBeCloseTo(0.6);
  });
  it('tasaVenta sin subastas cerradas es null', () => {
    expect(tasaVenta(resumen())).toBeNull();
  });
});

describe('capacidadVentaDia / capacidadCompra', () => {
  it('es el 25 % de las ventas/día redondeado hacia abajo', () => {
    expect(capacidadVentaDia(resumen({ vend_tot: 40, horas_tot: 24 }))).toBe(10);
    expect(capacidadVentaDia(resumen({ vend_tot: 15, horas_tot: 24 }))).toBe(3);
  });
  it('mínimo 1 si se vende al menos una al día', () => {
    expect(capacidadVentaDia(resumen({ vend_tot: 1, horas_tot: 24 }))).toBe(1);
    expect(capacidadVentaDia(resumen({ vend_tot: 3, horas_tot: 24 }))).toBe(1);
  });
  it('0 si se vende menos de una al día', () => {
    expect(capacidadVentaDia(resumen({ vend_tot: 1, horas_tot: 48 }))).toBe(0);
    expect(capacidadVentaDia(resumen())).toBe(0);
  });
  it('capacidadCompra es la profundidad entera, nunca negativa', () => {
    expect(capacidadCompra(resumen({ profundidad: 7.9 }))).toBe(7);
    expect(capacidadCompra(resumen({ profundidad: -3 }))).toBe(0);
  });
});

describe('oroDia / edadMs / claseEdad', () => {
  it('oroDia descuenta la comisión de la casa', () => {
    // 10 ventas/día a 2000 de media
    expect(oroDia(resumenVendedor({ casa: 113 }))).toBeCloseTo(10 * 2000 * 0.95);
    expect(oroDia(resumenVendedor({ casa: 116 }))).toBeCloseTo(10 * 2000 * 0.85);
  });
  it('oroDia sin ventas es 0', () => {
    expect(oroDia(resumen())).toBe(0);
  });
  it('edadMs es ahora menos la foto', () => {
    expect(edadMs(resumen({ t_foto: new Date(AHORA - 2 * H).toISOString() }), AHORA)).toBe(2 * H);
  });
  it('claseEdad: ok < 90 min, aviso < 3 h, mal después', () => {
    expect(claseEdad(89 * 60000)).toBe('ok');
    expect(claseEdad(90 * 60000)).toBe('aviso');
    expect(claseEdad(3 * H - 1)).toBe('aviso');
    expect(claseEdad(3 * H)).toBe('mal');
  });
});

describe('fiabilidad', () => {
  it('alta con 72 h, 20 subastas vendidas y pocas dudosas', () => {
    expect(fiabilidad(resumen({ horas_tot: 72, of_vend_tot: 20, vend_tot: 50, dud_tot: 10 })).nivel).toBe('alta');
  });
  it('no es alta si las dudosas superan el 20 %', () => {
    // dud / (vend + dud) = 15/(50+15) > 0.2
    expect(fiabilidad(resumen({ horas_tot: 72, of_vend_tot: 20, vend_tot: 50, dud_tot: 15 })).nivel).toBe('media');
  });
  it('media con 12 h y 5 subastas', () => {
    expect(fiabilidad(resumen({ horas_tot: 12, of_vend_tot: 5 })).nivel).toBe('media');
  });
  it('baja con pocos datos', () => {
    expect(fiabilidad(resumen({ horas_tot: 11, of_vend_tot: 100 })).nivel).toBe('baja');
    expect(fiabilidad(resumen({ horas_tot: 200, of_vend_tot: 4 })).nivel).toBe('baja');
  });
  it('el motivo menciona los datos reales (en español)', () => {
    const f = fiabilidad(resumen({ horas_tot: 30, of_vend_tot: 7, vend_tot: 8, dud_tot: 2 }));
    expect(f.motivo).toContain('Fiabilidad media.');
    expect(f.motivo).toContain('Horas de datos: 30');
    expect(f.motivo).toContain('Subastas vendidas: 7');
    expect(f.motivo).toContain('Ventas dudosas: 20 %');
  });
});

describe('correoUnidad', () => {
  it('apilable reparte 30 cobre entre ~20 unidades', () => {
    expect(correoUnidad(true)).toBe(1.5);
  });
  it('no apilable paga 30 cobre por unidad', () => {
    expect(correoUnidad(false)).toBe(30);
  });
});

describe('arbitraje', () => {
  const origen = resumen({ casa: 113, precio_min: 1000, listadas: 5, profundidad: 8 });
  const destino = resumenVendedor({ casa: 116, vend_tot: 100, oro_tot: 300000, horas_tot: 240 }); // 3000 de media, 10/día

  it('calcula neto, margen, unidades y beneficio', () => {
    const a = arbitraje(origen, destino, true)!;
    expect(a.compra).toBe(1000);
    expect(a.venta).toBe(3000);
    expect(a.ventaPorMediana).toBe(false);
    expect(a.correo).toBe(1.5);
    // 3000 * 0.85 - 1000 - 1.5
    expect(a.neto).toBeCloseTo(1548.5);
    expect(a.margen).toBeCloseTo(1.5485);
    // min(profundidad 8, capacidad 2)
    expect(a.unidades).toBe(2);
    expect(a.beneficio).toBeCloseTo(3097);
  });
  it('usa la mediana si el destino no tiene ventas', () => {
    const a = arbitraje(origen, resumen({ casa: 116, mediana: 2000 }), true)!;
    expect(a.venta).toBe(2000);
    expect(a.ventaPorMediana).toBe(true);
    expect(a.unidades).toBe(0);
  });
  it('null con faltas o misma casa', () => {
    expect(arbitraje(undefined, destino, true)).toBeNull();
    expect(arbitraje(origen, undefined, true)).toBeNull();
    expect(arbitraje(origen, resumen({ casa: 113 }), true)).toBeNull();
  });
  it('null sin precio de origen o sin listadas', () => {
    expect(arbitraje(resumen({ casa: 113, precio_min: null }), destino, true)).toBeNull();
    expect(arbitraje(resumen({ casa: 113, precio_min: 0 }), destino, true)).toBeNull();
    expect(arbitraje(resumen({ casa: 113, listadas: 0 }), destino, true)).toBeNull();
  });
  it('null si el destino no tiene ni ventas ni mediana', () => {
    expect(arbitraje(origen, resumen({ casa: 116, mediana: null }), true)).toBeNull();
  });
  it('un objeto no apilable paga más correo y puede dar pérdida', () => {
    const a = arbitraje(resumen({ casa: 113, precio_min: 100 }), resumenVendedor({ casa: 116, oro_tot: 12000 }), false)!;
    // venta 120 * 0.85 = 102 - 100 - 30
    expect(a.neto).toBeCloseTo(-28);
  });
});

describe('arbitrajesEntreCasas / filtrarArbitrajes', () => {
  const h = resumenVendedor({ casa: 113, item: 5, precio_min: 1000, oro_tot: 40000, profundidad: 10 }); // venta 400
  const a = resumenVendedor({ casa: 116, item: 5, precio_min: 500, oro_tot: 400000, profundidad: 10 }); // venta 4000
  it('genera las dos direcciones y descarta las imposibles', () => {
    const todas = arbitrajesEntreCasas(porCasa(h, a), new Map());
    expect(todas.length).toBe(2);
    const buenas = filtrarArbitrajes(todas);
    expect(buenas.length).toBe(1);
    expect(buenas[0].origen.casa).toBe(113);
    expect(buenas[0].destino.casa).toBe(116);
  });
  it('sin una de las casas no hay arbitraje', () => {
    expect(arbitrajesEntreCasas(porCasa(h), new Map())).toEqual([]);
  });
  it('filtrarArbitrajes exige margen mínimo y fiabilidad', () => {
    const todas = arbitrajesEntreCasas(porCasa(h, a), new Map());
    expect(filtrarArbitrajes(todas, 100000)).toEqual([]);
    const pocoFiable = resumenVendedor({ casa: 116, item: 5, precio_min: 500, oro_tot: 400000, horas_tot: 5, of_vend_tot: 0 });
    // el destino 116 no es fiable: con soloFiable no sale, sin él sí
    expect(filtrarArbitrajes(arbitrajesEntreCasas(porCasa(h, pocoFiable), new Map()), 20, 0, true)).toEqual([]);
    expect(filtrarArbitrajes(arbitrajesEntreCasas(porCasa(h, pocoFiable), new Map()), 20, 0, false).length).toBeGreaterThan(0);
  });
  it('ordena por beneficio descendente', () => {
    const h2 = resumenVendedor({ casa: 113, item: 6, precio_min: 100, oro_tot: 100000, profundidad: 10 });
    const a2 = resumenVendedor({ casa: 116, item: 6, precio_min: 500, oro_tot: 400000, profundidad: 10 });
    const r = filtrarArbitrajes(arbitrajesEntreCasas(porCasa(h, a, h2, a2), new Map()), 0, 0, false);
    for (let i = 1; i < r.length; i++) expect(r[i - 1].beneficio).toBeGreaterThanOrEqual(r[i].beneficio);
  });
});

describe('precioMaximoCompra', () => {
  it('elige la casa donde mejor se vende y divide entre 1,1', () => {
    const filas = {
      113: resumenVendedor({ casa: 113, oro_tot: 100000 }), // 1000
      116: resumenVendedor({ casa: 116, oro_tot: 400000 }), // 4000
    };
    const r = precioMaximoCompra(filas, true)!;
    expect(r.casa).toBe(116);
    expect(r.venta).toBe(4000);
    expect(r.precio).toBeCloseTo((4000 * 0.85 - 1.5) / 1.1);
  });
  it('la comisión puede cambiar la mejor casa', () => {
    const filas = {
      113: resumenVendedor({ casa: 113, oro_tot: 200000 }), // 2000 -> 1900
      116: resumenVendedor({ casa: 116, oro_tot: 220000 }), // 2200 -> 1870
    };
    expect(precioMaximoCompra(filas, true)!.casa).toBe(113);
  });
  it('usa la mediana si no hay ventas', () => {
    const r = precioMaximoCompra({ 113: resumen({ casa: 113, mediana: 1000 }) }, false)!;
    expect(r.precio).toBeCloseTo((1000 * 0.95 - 30) / 1.1);
  });
  it('null sin datos', () => {
    expect(precioMaximoCompra({}, true)).toBeNull();
    expect(precioMaximoCompra({ 113: resumen({ casa: 113, mediana: null }) }, true)).toBeNull();
  });
});

describe('normalizar / coincideNombre', () => {
  it('quita tildes y pasa a minúsculas', () => {
    expect(normalizar('Poción de ÁGUILA')).toBe('pocion de aguila');
    expect(normalizar('Ñandú')).toBe('nandu');
  });
  it('coincide por nombre en español o inglés', () => {
    const o = { nombre: 'Poción de maná', nombre_en: 'Mana Potion' };
    expect(coincideNombre(o, 'pocion')).toBe(true);
    expect(coincideNombre(o, 'mana p')).toBe(true);
    expect(coincideNombre(o, 'espada')).toBe(false);
  });
  it('tolera nulos', () => {
    expect(coincideNombre(null, 'x')).toBe(false);
    expect(coincideNombre(undefined, 'x')).toBe(false);
    expect(coincideNombre({ nombre: null }, 'x')).toBe(false);
    expect(coincideNombre({ nombre: null, nombre_en: 'Sword' }, 'sword')).toBe(true);
  });
});

describe('ventasAlVendedor', () => {
  const objetos = new Map([[1, objeto({ id: 1, vendedor: 500 })], [2, objeto({ id: 2, vendedor: 100 })], [3, objeto({ id: 3, vendedor: null })]]);
  it('lista lo que cuesta menos en subasta que lo que paga el vendedor, de más a menos beneficio', () => {
    const r = ventasAlVendedor([
      resumen({ item: 1, precio_min: 400, profundidad: 5 }), // 100 * 5 = 500
      resumen({ item: 2, precio_min: 50, profundidad: 20 }), // 50 * 20 = 1000
      resumen({ item: 3, precio_min: 10 }),
    ], objetos, 0);
    expect(r.map((x) => x.r.item)).toEqual([2, 1]);
    expect(r[0].beneficioUnidad).toBe(50);
    expect(r[0].beneficioTotal).toBe(1000);
  });
  it('respeta el mínimo total y descarta precios >= lo que paga el vendedor', () => {
    expect(ventasAlVendedor([resumen({ item: 1, precio_min: 400, profundidad: 5 })], objetos, 501)).toEqual([]);
    expect(ventasAlVendedor([resumen({ item: 1, precio_min: 500 })], objetos, 0)).toEqual([]);
    expect(ventasAlVendedor([resumen({ item: 1, precio_min: 400, listadas: 0 })], objetos, 0)).toEqual([]);
  });
});

describe('comprasAlVendedor', () => {
  const conf = new Map([[1, { precio: 100, limitado: false }]]);
  it('incluye lo que se vende a ritmo y con margen > 20 %', () => {
    const r = comprasAlVendedor([resumenVendedor({ item: 1, oro_tot: 20000 })], false, conf); // vm 200
    expect(r.length).toBe(1);
    // base = min(vm 200, precio_min 1000) = 200 -> 200 * 0.95 - 100
    expect(r[0].neto).toBeCloseTo(90);
    expect(r[0].unidades).toBe(2);
    expect(r[0].oroDia).toBeCloseTo(180);
  });
  it('descarta sin confirmar, sin margen suficiente o con pocas ventas', () => {
    expect(comprasAlVendedor([resumenVendedor({ item: 2, oro_tot: 20000 })], false, conf)).toEqual([]);
    expect(comprasAlVendedor([resumenVendedor({ item: 1, oro_tot: 11000 })], false, conf)).toEqual([]); // 110*.95 < 120
    expect(comprasAlVendedor([resumenVendedor({ item: 1, oro_tot: 20000, vend_tot: 30 })], false, conf)).toEqual([]); // 3/día
  });
  it('soloFiable descarta datos poco fiables', () => {
    const r = resumenVendedor({ item: 1, oro_tot: 20000, of_vend_tot: 0 });
    expect(comprasAlVendedor([r], true, conf)).toEqual([]);
    expect(comprasAlVendedor([r], false, conf).length).toBe(1);
  });
});

describe('estadoVigilado / alertasQueSaltan', () => {
  const mapa = porCasa(resumen({ casa: 113, item: 9, precio_min: 800 }), resumen({ casa: 116, item: 9, precio_min: 600 }));
  const v = (o: Partial<Vigilado>): Vigilado => ({ item: 9, casa: null, precio: null, sentido: 'baja', nota: null, ...o });
  it('con casa null baja coge el menor y sube el mayor', () => {
    expect(estadoVigilado(v({}), mapa).actual).toBe(600);
    expect(estadoVigilado(v({ sentido: 'sube' }), mapa).actual).toBe(800);
    expect(estadoVigilado(v({}), mapa).casa).toBe(116);
  });
  it('con casa fija solo mira esa casa', () => {
    expect(estadoVigilado(v({ casa: 113 }), mapa).actual).toBe(800);
  });
  it('salta al cruzar el precio (inclusive)', () => {
    expect(estadoVigilado(v({ precio: 600 }), mapa).salta).toBe(true);
    expect(estadoVigilado(v({ precio: 599 }), mapa).salta).toBe(false);
    expect(estadoVigilado(v({ sentido: 'sube', precio: 800 }), mapa).salta).toBe(true);
    expect(estadoVigilado(v({ sentido: 'sube', precio: 801 }), mapa).salta).toBe(false);
  });
  it('sin precio objetivo o sin datos no salta', () => {
    expect(estadoVigilado(v({ precio: null }), mapa).salta).toBe(false);
    const sin = estadoVigilado(v({ item: 99, precio: 1 }), mapa);
    expect(sin.actual).toBeNull();
    expect(sin.salta).toBe(false);
  });
  it('alertasQueSaltan filtra', () => {
    const r = alertasQueSaltan([v({ precio: 700 }), v({ precio: 100 })], mapa);
    expect(r.length).toBe(1);
  });
});

describe('estadoDatos', () => {
  it('sin estado no hay nada', () => {
    expect(estadoDatos([], AHORA)).toEqual({ fotos: [], historicoH: null });
  });
  it('edad de la foto más vieja por casa y horas de histórico', () => {
    const r = estadoDatos([
      { casa: 113, ultima_foto: new Date(AHORA - 30 * 60000).toISOString(), desde: new Date(AHORA - 48 * H).toISOString() },
      { casa: 113, ultima_foto: new Date(AHORA - 60 * 60000).toISOString(), desde: new Date(AHORA - 24 * H).toISOString() },
      { casa: 116, ultima_foto: new Date(AHORA - 10 * 60000).toISOString(), desde: new Date(AHORA - 24 * H).toISOString() },
    ], AHORA);
    expect(r.fotos).toEqual([{ id: 113, ms: 60 * 60000 }, { id: 116, ms: 10 * 60000 }]);
    expect(r.historicoH).toBe(48);
  });
});

describe('órdenes', () => {
  const orden = (o: Partial<OrdenMinima> = {}): OrdenMinima => ({
    casa: 113, item: 1, lado: 'comprar', precio: 100, cantidad: 10, hecha: 0, oro_max: null,
    caduca: new Date(AHORA + 12 * H).toISOString(), estado: 'activa', ...o,
  });
  it('ordenEstaActiva exige estado y no haber caducado', () => {
    expect(ordenEstaActiva(orden(), AHORA)).toBe(true);
    expect(ordenEstaActiva(orden({ estado: 'hecha' }), AHORA)).toBe(false);
    expect(ordenEstaActiva(orden({ caduca: new Date(AHORA - 1).toISOString() }), AHORA)).toBe(false);
    expect(ordenEstaActiva(orden({ caduca: new Date(AHORA).toISOString() }), AHORA)).toBe(true);
  });
  it('oroComprometido suma solo compras, descuenta lo hecho y respeta oro_max', () => {
    expect(oroComprometido([orden({ hecha: 4 })])).toBe(600);
    expect(oroComprometido([orden({ oro_max: 300 })])).toBe(300);
    expect(oroComprometido([orden({ lado: 'vender' })])).toBe(0);
    expect(oroComprometido([orden({ hecha: 20 })])).toBe(0);
  });
  it('resumenOrdenes cuenta activas, imposibles y que caducan pronto', () => {
    const mapa = porCasa(resumen({ casa: 113, item: 1, precio_min: 150 }));
    const r = resumenOrdenes([
      orden(), // compra a 100 con mínimo 150: imposible
      orden({ item: 2 }),
      orden({ lado: 'vender', caduca: new Date(AHORA + 3 * H).toISOString() }),
      orden({ estado: 'cancelada' }),
    ], mapa, AHORA);
    expect(r.activas).toBe(3);
    expect(r.imposibles).toBe(1);
    expect(r.caducanPronto).toBe(1);
    expect(r.comprometido).toBe(2000);
  });
});

describe('fuentesParadas', () => {
  const t = (h: number) => new Date(AHORA - h * 3600000).toISOString();
  it('nada parado si todas las fotos tienen menos de 3 h', () => {
    const r = fuentesParadas([{ casa: 113, tipo: 'c', ultima_foto: t(1) }, { casa: 116, tipo: 'i', ultima_foto: t(2.9) }], AHORA);
    expect(r).toEqual({ paradas: [], todas: false });
  });
  it('una fuente atascada sale aunque las demás estén al día, la más vieja primero', () => {
    const r = fuentesParadas([
      { casa: 113, tipo: 'c', ultima_foto: t(1) }, { casa: 113, tipo: 'i', ultima_foto: t(264) },
      { casa: 116, tipo: 'c', ultima_foto: t(1) }, { casa: 116, tipo: 'i', ultima_foto: t(150) },
    ], AHORA);
    expect(r.todas).toBe(false);
    expect(r.paradas.map((f) => `${f.casa}${f.tipo}`)).toEqual(['113i', '116i']);
    expect(r.paradas[0].ms).toBe(264 * 3600000);
  });
  it('todas paradas', () => {
    const r = fuentesParadas([{ casa: 113, tipo: 'c', ultima_foto: t(5) }, { casa: 116, tipo: 'c', ultima_foto: t(4) }], AHORA);
    expect(r.todas).toBe(true);
    expect(r.paradas).toHaveLength(2);
  });
  it('sin estado o con fechas rotas no avisa', () => {
    expect(fuentesParadas([], AHORA)).toEqual({ paradas: [], todas: false });
    expect(fuentesParadas([{ casa: 113, tipo: 'c', ultima_foto: 'x' }], AHORA)).toEqual({ paradas: [], todas: false });
  });
});
