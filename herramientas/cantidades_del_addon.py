# Genera el SQL que pone en public.buzon la cantidad real de cada venta, tomada del historial del addon
# (WTF\Account\<CUENTA>\SavedVariables\ForeverYoshiTrader_Historial.lua, lista `movimientos`).
# Sirve para deshacer las cantidades que el trigger buzon_normalizar dedujo mal del depósito (ver
# supabase/reparar_cantidad_inferida.sql). Solo ventas posteriores al 2026-11-30 15:30 UTC (addon >= 0.10.22).
# Uso: python3 -I cantidades_del_addon.py ForeverYoshiTrader_Historial.lua > reparar.sql
#      docker exec -i fyt-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < reparar.sql
import re, sys
CORTE = 1796052600  # 2026-11-30 15:30:00 UTC
txt = open(sys.argv[1], encoding='utf-8', errors='replace').read()
filas = []
for m in re.finditer(r'\{\n((?:\["[a-z_]+"\] = (?:"(?:[^"\\]|\\.)*"|-?[\d.]+|true|false),\n)+)\}', txt):
    d = {}
    for k, v in re.findall(r'\["([a-z_]+)"\] = ("(?:[^"\\]|\\.)*"|-?[\d.]+|true|false),', m[1]):
        d[k] = v[1:-1].replace('\\"', '"') if v.startswith('"') else v
    if d.get('tipo') == 'vendida' and 'item' in d and 't' in d and 'dinero' in d and 'pj' in d and int(float(d['t'])) >= CORTE:
        filas.append((d['pj'], int(float(d['t'])), d['item'], int(float(d['dinero'])), int(float(d.get('n', 1)))))
filas = sorted(set(filas))
q = lambda s: "'" + s.replace("'", "''") + "'"
print('-- %d ventas del addon desde el corte' % len(filas))
print('begin;')
print('with v(pj, t, nombre, dinero, n) as (values')
print(',\n'.join('(%s,%d,%s,%d,%d)' % (q(p), t, q(i), din, n) for p, t, i, din, n in filas))
print(')')
print("update public.buzon b set n = v.n from v where b.tipo = 'vendida' and b.pj = v.pj and b.t = to_timestamp(v.t)")
print("  and b.nombre = v.nombre and b.dinero = v.dinero and b.n <> v.n")
print("  and not exists (select 1 from v w where w.pj = v.pj and w.t = v.t and w.nombre = v.nombre and w.dinero = v.dinero and w.n <> v.n)")
print('returning b.id, b.pj, b.t, b.nombre, b.dinero, b.n as n_nuevo;')
print('commit;')
