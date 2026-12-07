-- Generado con herramientas/generar_seccion.py a partir de los datos de ForeverRecipes.
local _, ns = ...
-- [hechizo] = { skill, producto, cantidad, { mat, n, ... }, amarillo, gris, objetoReceta, costeInstructor, costeVendedor, seLigaAlRecoger }
local recetas = {
[1229705]={20,279962,1,{2447,1,765,1},20,20,false,100,false,false}, -- Incense Candle
[1262980]={140,279964,1,{4470,2,8836,1,8831,1},140,140,273106,false,false,false}, -- Greenhouse
[1263070]={300,279947,1,{13465,4,8925,1,14047,2},300,300,273120,false,false,false}, -- Seed Hybridizer
}
-- Precio de compra a vendedor (cobre), solo vendedores Horda/neutrales
local vendedor = {
[4470]=38, -- Simple Wood
[8925]=2500, -- Crystal Vial
}
-- Nombres en inglés de respaldo (el juego usa el nombre localizado si lo tiene en caché)
local nombres = {
[765]="Silverleaf",
[2447]="Peacebloom",
[4470]="Simple Wood",
[8831]="Purple Lotus",
[8836]="Arthas' Tears",
[8925]="Crystal Vial",
[13465]="Mountain Silversage",
[14047]="Runecloth",
[273106]="Blueprint: Greenhouse",
[273120]="Blueprint: Seed Hybridizer",
[279947]="Seed Hybridizer",
[279962]="Incense Candle",
[279964]="Greenhouse",
}

ns.RegistrarSeccion("herboristeria", {
  nombre = "Herboristería",
  icono = "Interface\\Icons\\Trade_Herbalism",
  linea = 182,
  tipo = "equipo",
  recetas = recetas, vendedor = vendedor, nombres = nombres,
})
