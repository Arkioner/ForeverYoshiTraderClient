# Pone al día materiales y niveles de las recetas con un Recipes.lua nuevo del addon ForeverRecipes.
# Uso: python3 -I herramientas/actualizar_recetas.py <ForeverRecipes/Data> [herramientas/datos]
# - datos/Recipes.lua pasa a ser el nuevo, más las recetas que el nuevo ya no trae (se conservan).
# - datos/<Profesión>.lua: cambia skill, amarillo, gris y materiales; los costes de instructor y vendedor se conservan.
#   Añade las recetas nuevas, y los nombres y precios de vendedor de los materiales que falten.
# - datos/Sources.lua se conserva: el de ForeverRecipes 2.15 trae los instructores en otro formato, sin coste en muchos.
# Después: node herramientas/recetas_profesion.mjs && node herramientas/recetas_todas.mjs, y copiar datos/<Profesión>.lua al addon.
import re,sys,os
nuevo=sys.argv[1]; datos=sys.argv[2] if len(sys.argv)>2 else 'herramientas/datos'
lee=lambda p:open(p,encoding='utf-8',newline='').read().replace('\r\n','\n')
N=lee(nuevo+'/Recipes.lua'); SN=lee(nuevo+'/Sources.lua'); V=lee(datos+'/Recipes.lua'); S=lee(datos+'/Sources.lua')
def lim(t,b): i=t.index('ns.%s = {\n'%b); return i,t.index('\n}',i)
def tabla(t,b):
    i,j=lim(t,b); return {int(m[1]):m[0] for m in re.finditer(r'^\[(\d+)\]=.*$',t[i:j],re.M)}
def recetas(t):
    d={}
    for s,l in tabla(t,'Recipes').items():
        m=re.match(r'\[\d+\]=\{(\d+),\{([\d,]*)\},\{([\d.,]*)\},(?:\{([\d.]+),([\d.]+)\}|false),(\d+|false)',l)
        if not m: sys.exit('no entiendo: '+l)
        sk=m[2].split(','); mt=','.join('%g'%float(x) for x in m[3].split(',')) if m[3] else ''
        d[s]=dict(linea=m[1],skill=sk[0],ama=sk[1],gris=sk[3],mats=mt,prod=m[4],cant='%g'%float(m[5] or 1),obj=m[6])
    return d
rn=recetas(N); rv=recetas(V)
nombre=lambda b,i:(lambda l:re.search(r'="((?:[^"\\]|\\.)*)"',l)[1] if l else None)(tabla_n[b].get(i))
tabla_n={b:tabla(N,b) for b in ('ItemNames','RecipeNames')}
liga=tabla(SN,'RecipeItemBinding')
vend={}
for i,l in tabla(S,'VendorSellers').items():
    ps=[int(p[1]) for e in re.findall(r'\{([^{}]*)\}',l) if '"faction"]="A"' not in e for p in [re.search(r'\["price"\]=(\d+)',e)] if p]
    if ps: vend[i]=min(ps)
camb=nuevas=0
for f in sorted(os.listdir(datos)):
    if f in('Recipes.lua','Sources.lua') or not f.endswith('.lua'): continue
    t=lee(datos+'/'+f); linea=re.search(r'linea = (\d+)',t)[1]; vistos=set(); mats=set()
    def cambia(m):
        global camb
        s=int(m[1]); vistos.add(s); r=rn.get(s)
        if not r: return m[0]
        c=m[7].split(',')  # amarillo, gris, objetoReceta, instructor, vendedor, liga
        c[0],c[1]=r['ama'],r['gris']
        l='[%d]={%s,%s,%s,{%s},%s}, --%s'%(s,r['skill'],m[3],m[4],r['mats'],','.join(c),m[8])
        if l!=m[0]: camb+=1; mats.update(int(x) for x in r['mats'].split(',')[::2] if x)
        return l
    t=re.sub(r'^\[(\d+)\]=\{(\d+),(-?\d+),([\d.]+),\{([^}]*)()\},(.*?)\}, --(.*)$',cambia,t,flags=re.M)
    for s,r in rn.items():
        if r['linea']!=linea or s in vistos or s in rv: continue
        if not r['prod']: print('sin producto, no añadida:',s); continue
        nuevas+=1; obj=r['obj']; ob=obj!='false' and liga.get(int(obj)); b='true' if ob and '"none"' not in ob else 'false'
        l='[%d]={%s,%s,%s,{%s},%s,%s,%s,false,false,%s}, -- %s\n'%(s,r['skill'],r['prod'],r['cant'],r['mats'],r['ama'],r['gris'],obj,b,nombre('RecipeNames',s))
        i=t.index('\n}\n',t.index('local recetas = {'))+1; t=t[:i]+l+t[i:]
        mats.update(int(x) for x in r['mats'].split(',')[::2]); mats.add(int(r['prod']))
        if obj!='false': mats.add(int(obj))
        print('nueva:',f,l.strip())
    for bl,val in (('vendedor',lambda i:'%d, -- %s'%(vend[i],nombre('ItemNames',i)) if i in vend else None),('nombres',lambda i:'"%s",'%nombre('ItemNames',i) if nombre('ItemNames',i) else None)):
        i=t.index('local %s = {\n'%bl); j=t.index('\n}\n',i)+1
        add=''.join('[%d]=%s\n'%(x,val(x)) for x in sorted(mats) if val(x) and not re.search(r'^\[%d\]='%x,t[i:j],re.M))
        if add: print(f,bl,'+',add.replace('\n',' '))
        t=t[:j]+add+t[j:]
    open(datos+'/'+f,'w',encoding='utf-8',newline='\n').write(t)
# Recipes.lua nuevo + lo que solo estaba en el anterior
for b in ('Recipes','RecipeMeta','RecipeItems','RecipeNames','ItemNames'):
    n=tabla(N,b); add=[l for i,l in tabla(V,b).items() if i not in n]
    if add:
        j=lim(N,b)[1]; N=N[:j]+'\n'+'\n'.join(add)+N[j:]
open(datos+'/Recipes.lua','w',encoding='utf-8',newline='\n').write(N)
print(camb,'recetas cambiadas,',nuevas,'nuevas,',len(set(rv)-set(rn)),'conservadas que el nuevo no trae')
