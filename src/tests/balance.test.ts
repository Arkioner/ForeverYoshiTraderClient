import { describe, expect, it } from 'vitest';
import {
  balancePorDia, calcularBalance, depositoDe, desgloseDia, diasDeSeleccion, filasDelPeriodo, personajes, referenciasDeposito, valorarGratis,
} from '../balance';
import { claveDia, ultimosDias } from '../resultados';
import { AHORA, DIA, H, buzon } from './fixtures';

const hace = (ms: number) => new Date(AHORA - ms).toISOString();

/** Un personaje con de todo: subastas, vendedor, botín, misiones, reparaciones... */
function caja() {
  return [
    buzon({ tipo: 'vendida', nombre: 'Poción', n: 2, dinero: 1900, comision: 100, deposito: 50, t: hace(H) }),
    buzon({ tipo: 'comprada', nombre: 'Poción', n: 5, dinero: 500, t: hace(2 * H) }),
    buzon({ tipo: 'caducada', nombre: 'Poción', n: 1, deposito: 40, t: hace(3 * H) }),
    buzon({ tipo: 'caducada', nombre: 'Poción', n: 1, deposito: null, t: hace(4 * H) }), // estimado: 50 / 2 = 25
    buzon({ tipo: 'cancelada', nombre: 'Otra', n: 1, deposito: null, t: hace(5 * H) }), // sin referencia
    buzon({ tipo: 'botin_oro', nombre: '', dinero: 300, t: hace(H) }),
    buzon({ tipo: 'mision_oro', nombre: '', dinero: 200, t: hace(H) }),
    buzon({ tipo: 'reparacion', nombre: '', dinero: 100, t: hace(H) }),
    buzon({ tipo: 'entrenador', nombre: '', dinero: 50, t: hace(H) }),
    buzon({ tipo: 'vendedor_venta', nombre: 'Poción', n: 3, dinero: 70, t: hace(H) }),
    buzon({ tipo: 'vendedor_compra', nombre: 'Poción', n: 1, dinero: 20, t: hace(H) }),
    buzon({ tipo: 'drop', nombre: 'Lino', n: 4, dinero: 0, item: 50, t: hace(H) }),
  ];
}

describe('claveDia / ultimosDias (hora de Madrid)', () => {
  it('claveDia usa el día de Madrid, no el de UTC', () => {
    expect(claveDia(Date.UTC(2026, 2, 10, 12))).toBe('2026-03-10');
    expect(claveDia(Date.UTC(2026, 2, 10, 23, 30))).toBe('2026-03-11'); // 00:30 en Madrid
    expect(claveDia(Date.UTC(2026, 6, 10, 22, 30))).toBe('2026-07-11'); // verano: UTC+2
    expect(claveDia(Date.UTC(2026, 6, 10, 21, 30))).toBe('2026-07-10');
  });
  it('ultimosDias acaba en hoy', () => {
    expect(ultimosDias(AHORA, 3)).toEqual(['2026-03-08', '2026-03-09', '2026-03-10']);
    expect(ultimosDias(AHORA, 1)).toEqual(['2026-03-10']);
  });
  it('cruza el cambio de hora sin repetir días', () => {
    const d = ultimosDias(Date.UTC(2026, 2, 30, 12), 4); // el domingo 29 de marzo cambia la hora
    expect(d).toEqual(['2026-03-27', '2026-03-28', '2026-03-29', '2026-03-30']);
  });
});

describe('referenciasDeposito / depositoDe', () => {
  const vendidas = [
    buzon({ tipo: 'vendida', nombre: 'Poción', n: 2, deposito: 50, casa: 113 }), // 25/ud
    buzon({ tipo: 'vendida', nombre: 'Poción', n: 1, deposito: 35, casa: 113 }), // 35/ud
    buzon({ tipo: 'vendida', nombre: 'Poción', n: 1, deposito: 100, casa: 116 }), // 100/ud
  ];
  it('usa la mediana por objeto y casa', () => {
    const est = referenciasDeposito(vendidas);
    expect(est(buzon({ tipo: 'caducada', nombre: 'Poción', n: 2, casa: 113 }))).toBe(60); // mediana(25, 35) = 30
    expect(est(buzon({ tipo: 'caducada', nombre: 'Poción', n: 1, casa: 116 }))).toBe(100);
  });
  it('si no hay de esa casa cae a la mediana del objeto', () => {
    const est = referenciasDeposito(vendidas);
    // mediana(25, 35, 100) = 35
    expect(est(buzon({ tipo: 'caducada', nombre: 'poción ', n: 1, casa: null }))).toBe(35);
  });
  it('null si no hay referencia del objeto; ignora filas sin depósito', () => {
    const est = referenciasDeposito([...vendidas, buzon({ tipo: 'vendida', nombre: 'Otra', n: 1, deposito: null })]);
    expect(est(buzon({ tipo: 'caducada', nombre: 'Otra' }))).toBeNull();
  });
  it('depositoDe prefiere el exacto', () => {
    const est = () => 999;
    expect(depositoDe(buzon({ deposito: 12 }), est)).toBe(12);
    expect(depositoDe(buzon({ deposito: 0 }), est)).toBe(0);
    expect(depositoDe(buzon({ deposito: null }), est)).toBe(999);
  });
});

describe('filasDelPeriodo', () => {
  const filas = [buzon({ t: hace(H) }), buzon({ t: hace(30 * H) }), buzon({ t: hace(10 * DIA) }), buzon({ pj: 'Otro-Sv', t: hace(H) })];
  it('24h, 7, 30 y todo', () => {
    expect(filasDelPeriodo(filas, AHORA, '24h', null).filas).toHaveLength(2);
    expect(filasDelPeriodo(filas, AHORA, '7', null).filas).toHaveLength(3);
    expect(filasDelPeriodo(filas, AHORA, '30', null).filas).toHaveLength(4);
    expect(filasDelPeriodo(filas, AHORA, 'todo', null).filas).toHaveLength(4);
  });
  it('filtra por personaje', () => {
    const r = filasDelPeriodo(filas, AHORA, 'todo', 'Otro-Sv');
    expect(r.delPj).toHaveLength(1);
    expect(r.filas).toHaveLength(1);
  });
});

describe('calcularBalance', () => {
  const b = calcularBalance(caja(), AHORA, '7', null);
  it('suma ingresos y gastos por categoría', () => {
    expect(b.ingresado).toBe(1900);
    expect(b.comisiones).toBe(100);
    expect(b.gastado).toBe(500);
    expect(b.vendedorIngresado).toBe(70);
    expect(b.vendedorGastado).toBe(20);
    expect(b.botinOro).toBe(300);
    expect(b.misionOro).toBe(200);
    expect(b.reparaciones).toBe(100);
    expect(b.entrenador).toBe(50);
  });
  it('depósitos perdidos: exactos más estimados; los sin referencia se cuentan aparte', () => {
    expect(b.depositosPerdidos).toBe(40 + 25);
    expect(b.depositoExacto).toBe(1);
    expect(b.sinDeposito).toBe(1);
  });
  it('balance = ingresos - gastos - depósitos', () => {
    expect(b.balance).toBe(1900 + 70 + 300 + 200 - 500 - 20 - 65 - 100 - 50);
  });
  it('tasa de venta sobre subastas cerradas', () => {
    expect(b.vendidas).toBe(1);
    expect(b.caducadas).toBe(2);
    expect(b.canceladas).toBe(1);
    expect(b.tasa).toBe(0.25);
  });
  it('filas por objeto ordenadas por balance; el dinero suelto y los gratis no tienen fila', () => {
    expect(b.filas.map((f) => f.nombre)).toEqual(['Poción', 'Otra']);
    const p = b.filas[0];
    expect(p).toMatchObject({ vendidasUd: 2, ingresado: 1900, compradasUd: 5, gastado: 500, vendedorVendidasUd: 3, vendedorIngresado: 70, vendedorCompradasUd: 1, vendedorGastado: 20, depositoPerdido: 65 });
    expect(p.balance).toBe(1900 + 70 - 500 - 20 - 65);
  });
  it('sin subastas cerradas la tasa es null', () => {
    expect(calcularBalance([], AHORA, '7', null).tasa).toBeNull();
  });
  it('el periodo 24h deja fuera lo antiguo', () => {
    const filas = [buzon({ tipo: 'vendida', dinero: 100, t: hace(H) }), buzon({ tipo: 'vendida', dinero: 900, t: hace(30 * H) })];
    expect(calcularBalance(filas, AHORA, '24h', null).ingresado).toBe(100);
    expect(calcularBalance(filas, AHORA, '7', null).ingresado).toBe(1000);
  });
  it('filtra por personaje y estima depósitos solo con sus filas', () => {
    const filas = [
      buzon({ pj: 'A-Sv', tipo: 'vendida', nombre: 'X', n: 1, dinero: 10, deposito: 500 }),
      buzon({ pj: 'B-Sv', tipo: 'caducada', nombre: 'X', n: 1, deposito: null }),
    ];
    expect(calcularBalance(filas, AHORA, '7', 'B-Sv').sinDeposito).toBe(1);
    expect(calcularBalance(filas, AHORA, '7', null).depositosPerdidos).toBe(500);
  });
  it('reparte el id del objeto a todas las filas del mismo nombre', () => {
    const filas = [buzon({ tipo: 'vendida', nombre: 'Lino', item: 77 }), buzon({ tipo: 'comprada', nombre: 'lino ', item: null })];
    expect(calcularBalance(filas, AHORA, '7', null).filas[0].item).toBe(77);
  });
});

describe('balancePorDia', () => {
  it('24h son dos días: ayer y hoy', () => {
    const r = balancePorDia(caja(), AHORA, '24h', null);
    expect(r.dias).toEqual(['2026-03-09', '2026-03-10']);
  });
  it('la suma de los días coincide con el balance del periodo', () => {
    const filas = [
      ...caja(),
      buzon({ tipo: 'vendida', dinero: 777, t: hace(2 * DIA) }),
      buzon({ tipo: 'comprada', dinero: 111, t: hace(6 * DIA + 23 * H) }), // borde de la ventana: cae antes del primer día
    ];
    for (const p of ['24h', '7', '30', 'todo'] as const) {
      const r = balancePorDia(filas, AHORA, p, null);
      expect(r.valores.reduce((s, v) => s + v, 0)).toBe(calcularBalance(filas, AHORA, p, null).balance);
    }
  });
  it('coloca cada fila en su día de Madrid', () => {
    const filas = [
      buzon({ tipo: 'vendida', dinero: 100, t: '2026-03-10T11:00:00Z' }),
      buzon({ tipo: 'vendida', dinero: 10, t: '2026-03-09T23:30:00Z' }), // 00:30 del 10 en Madrid
      buzon({ tipo: 'vendida', dinero: 1, t: '2026-03-08T12:00:00Z' }),
    ];
    const r = balancePorDia(filas, AHORA, '7', null);
    expect(r.dias).toHaveLength(7);
    expect(r.valores[6]).toBe(110);
    expect(r.valores[4]).toBe(1);
  });
  it('todo: desde el primer día con datos, máximo 60', () => {
    const una = balancePorDia([buzon({ t: hace(2 * DIA) })], AHORA, 'todo', null);
    expect(una.dias).toHaveLength(3);
    const vieja = balancePorDia([buzon({ t: hace(200 * DIA), tipo: 'vendida', dinero: 5 })], AHORA, 'todo', null);
    expect(vieja.dias).toHaveLength(60);
    expect(vieja.valores[0]).toBe(5);
  });
});

describe('desgloseDia', () => {
  it('reparte en categorías un día concreto (hora de Madrid)', () => {
    const d = desgloseDia(caja(), AHORA, '2026-03-10', null);
    expect(d.ingresos).toEqual({ subasta: 1900, vendedor: 70, botin: 300, mision: 200 });
    expect(d.gastos).toEqual({ subasta: 500, vendedor: 20, depositos: 65, reparacion: 100, entrenador: 50 });
    expect(d.ingresado).toBe(2470);
    expect(d.gastado).toBe(735);
    expect(d.neto).toBe(1735);
    expect(d.sinDeposito).toBe(1);
    expect(d.gratisDrop.get(50)).toBe(4);
  });
  it('coincide con calcularBalance cuando todo cae el mismo día', () => {
    expect(desgloseDia(caja(), AHORA, '2026-03-10', null).neto).toBe(calcularBalance(caja(), AHORA, '24h', null).balance);
  });
  it('otro día está vacío', () => {
    const d = desgloseDia(caja(), AHORA, '2026-03-05', null);
    expect(d.neto).toBe(0);
    expect(d.gratisDrop.size).toBe(0);
  });
  it('drops sin id van aparte y recolecta se separa del botín', () => {
    const d = desgloseDia([
      buzon({ tipo: 'drop', n: 2, item: null, dinero: 0 }),
      buzon({ tipo: 'recolecta', n: 3, item: 9, dinero: 0 }),
      buzon({ tipo: 'recolecta', n: 1, item: 9, dinero: 0 }),
    ], AHORA, '2026-03-10', null);
    expect(d.gratisSinId).toBe(2);
    expect(d.gratisRecolecta.get(9)).toBe(4);
    expect(d.gratisDrop.size).toBe(0);
  });
  it('diasDeSeleccion: 7 y 30 son rangos, otro valor es un día', () => {
    expect(diasDeSeleccion(AHORA, '7')).toHaveLength(7);
    expect(diasDeSeleccion(AHORA, '30')).toHaveLength(30);
    expect(diasDeSeleccion(AHORA, '2026-01-01')).toEqual(['2026-01-01']);
  });
  it('filtra por personaje', () => {
    const d = desgloseDia([buzon({ pj: 'A-Sv', tipo: 'vendida', dinero: 5 }), buzon({ pj: 'B-Sv', tipo: 'vendida', dinero: 7 })], AHORA, '2026-03-10', 'B-Sv');
    expect(d.ingresos.subasta).toBe(7);
  });
});

describe('valorarGratis', () => {
  const d = { gratisDrop: new Map([[1, 10], [2, 5]]), gratisRecolecta: new Map([[1, 2], [3, 4]]), gratisSinId: 3 };
  const precios: Record<number, number | null> = { 1: 100, 2: null, 3: 50 };
  const g = valorarGratis(d, (i) => precios[i]);
  it('valora por origen y total', () => {
    expect(g.valorDrop).toBe(1000);
    expect(g.valorRecolecta).toBe(200 + 200);
    expect(g.total).toBe(1400);
  });
  it('cuenta como sin precio las unidades sin precio y sin id', () => {
    expect(g.sinPrecioUd).toBe(3 + 5);
  });
  it('junta drop y recolecta por objeto y ordena por valor, los sin precio al final', () => {
    expect(g.items).toEqual([
      { item: 1, ud: 12, precio: 100, valor: 1200 },
      { item: 3, ud: 4, precio: 50, valor: 200 },
      { item: 2, ud: 5, precio: null, valor: 0 },
    ]);
  });
  it('un precio 0 cuenta como sin precio', () => {
    expect(valorarGratis({ gratisDrop: new Map([[1, 2]]), gratisRecolecta: new Map(), gratisSinId: 0 }, () => 0).sinPrecioUd).toBe(2);
  });
});

describe('personajes', () => {
  it('únicos y ordenados', () => {
    expect(personajes([buzon({ pj: 'Yoshi-Sv' }), buzon({ pj: 'Alata-Sv' }), buzon({ pj: 'Yoshi-Sv' })])).toEqual(['Alata-Sv', 'Yoshi-Sv']);
    expect(personajes([])).toEqual([]);
  });
});
