-- Generado con herramientas/generar_seccion.py a partir de los datos de ForeverRecipes.
local _, ns = ...
-- [hechizo] = { skill, producto, cantidad, { mat, n, ... }, amarillo, gris, objetoReceta, costeInstructor, costeVendedor, seLigaAlRecoger }
local recetas = {
[1229745]={20,279967,1,{6291,1,3371,1},20,20,false,100,false,false}, -- Fish Bowl
[1262990]={140,279965,1,{4470,2,8925,1,8365,2},140,140,273141,false,false,false}, -- Fishing Rack
[1262998]={300,279966,1,{4470,5,14048,2,273295,1},300,300,273119,false,false,false}, -- Fishing Hut
}
-- Precio de compra a vendedor (cobre), solo vendedores Horda/neutrales
local vendedor = {
[3371]=20, -- Empty Vial
[4470]=38, -- Simple Wood
[8925]=2500, -- Crystal Vial
}
-- Nombres en inglés de respaldo (el juego usa el nombre localizado si lo tiene en caché)
local nombres = {
[3371]="Empty Vial",
[4470]="Simple Wood",
[6291]="Raw Brilliant Smallfish",
[8365]="Raw Mithril Head Trout",
[8925]="Crystal Vial",
[14048]="Bolt of Runecloth",
[273119]="Blueprint: Fishing Hut",
[273141]="Blueprint: Fishing Rack",
[273295]="Seasonal Fish Steaks",
[279965]="Fishing Rack",
[279966]="Fishing Hut",
[279967]="Fish Bowl",
}

ns.RegistrarSeccion("pesca", {
  nombre = "Pesca",
  icono = "Interface\\Icons\\Trade_Fishing",
  linea = 356,
  tipo = "equipo",
  recetas = recetas, vendedor = vendedor, nombres = nombres,
})
