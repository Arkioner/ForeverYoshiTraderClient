-- Generado con herramientas/generar_seccion.py a partir de los datos de ForeverRecipes.
local _, ns = ...
-- [hechizo] = { skill, producto, cantidad, { mat, n, ... }, amarillo, gris, objetoReceta, costeInstructor, costeVendedor, seLigaAlRecoger }
local recetas = {
[2657]={1,2840,1,{2770,1},25,70,false,0,false,false}, -- Smelt Copper
[1230161]={20,279960,1,{2835,1,2840,1},20,20,false,100,false,false}, -- Lodestone
[2659]={65,2841,2,{2840,1,3576,1},65,115,false,200,false,false}, -- Smelt Bronze
[3304]={65,3576,1,{2771,1},50,75,false,50,false,false}, -- Smelt Tin
[2658]={75,2842,1,{2775,1},100,125,false,200,false,false}, -- Smelt Silver
[3307]={125,3575,1,{2772,1},130,140,false,500,false,false}, -- Smelt Iron
[1262975]={140,279948,1,{2838,2,2772,1,2842,1},140,140,273097,false,false,false}, -- Rock Garden
[3308]={155,3577,1,{2776,1},170,185,false,2500,false,false}, -- Smelt Gold
[3569]={165,3859,1,{3575,1,3857,1},165,165,false,2500,false,false}, -- Smelt Steel
[10097]={175,3860,1,{3858,1},175,175,false,5000,false,false}, -- Smelt Mithril
[10098]={230,6037,1,{7911,1},230,230,false,10000,false,false}, -- Smelt Truesilver
[14891]={230,11371,1,{11370,8},230,230,false,false,false,false}, -- Smelt Dark Iron
[16153]={250,12359,1,{10620,1},250,250,false,20000,false,false}, -- Smelt Thorium
[1249637]={275,249726,1,{249426,2,3857,1},275,275,false,50000,false,false}, -- Smelt Azerothium
[1263071]={300,279952,1,{12359,5,12365,2,6037,1},300,300,273122,false,false,false}, -- Molten Foundry
[1306126]={300,251291,1,{248815,1},300,315,false,false,false,false}, -- Smelt Heavy Thorium
[22967]={310,17771,1,{18562,1,12360,10,17010,1,18567,3},310,320,false,false,false,false}, -- Smelt Elementium
}
-- Precio de compra a vendedor (cobre), solo vendedores Horda/neutrales
local vendedor = {
[3857]=500, -- Coal
[18567]=150000, -- Elemental Flux
}
-- Nombres en inglés de respaldo (el juego usa el nombre localizado si lo tiene en caché)
local nombres = {
[2770]="Copper Ore",
[2771]="Tin Ore",
[2772]="Iron Ore",
[2775]="Silver Ore",
[2776]="Gold Ore",
[2835]="Rough Stone",
[2838]="Heavy Stone",
[2840]="Copper Bar",
[2841]="Bronze Bar",
[2842]="Silver Bar",
[3575]="Iron Bar",
[3576]="Tin Bar",
[3577]="Gold Bar",
[3857]="Coal",
[3858]="Mithril Ore",
[3859]="Steel Bar",
[3860]="Mithril Bar",
[6037]="Truesilver Bar",
[7911]="Truesilver Ore",
[10620]="Thorium Ore",
[11370]="Dark Iron Ore",
[11371]="Dark Iron Bar",
[12359]="Thorium Bar",
[12360]="Arcanite Bar",
[12365]="Dense Stone",
[17010]="Fiery Core",
[17771]="Elementium Bar",
[18562]="Elementium Ore",
[18567]="Elemental Flux",
[248815]="Heavy Thorium Ore",
[249426]="Pitchblende",
[249726]="Azerothium Bar",
[251291]="Heavy Thorium Bar",
[273097]="Blueprint: Rock Garden",
[273122]="Blueprint: Molten Foundry",
[279948]="Rock Garden",
[279952]="Molten Foundry",
[279960]="Lodestone",
}

ns.RegistrarSeccion("mineria", {
  nombre = "Minería",
  icono = "Interface\\Icons\\Trade_Mining",
  linea = 186,
  tipo = "consumible",
  recetas = recetas, vendedor = vendedor, nombres = nombres,
})
