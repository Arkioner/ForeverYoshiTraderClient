-- Generado con herramientas/generar_seccion.py a partir de los datos de ForeverRecipes.
local _, ns = ...
-- [hechizo] = { skill, producto, cantidad, { mat, n, ... }, amarillo, gris, objetoReceta, costeInstructor, costeVendedor, seLigaAlRecoger }
local recetas = {
[1229517]={20,279979,1,{2318,3,4470,2},20,20,false,100,false,false}, -- Camp Chair
[1262985]={140,279969,1,{2319,3,5784,2,2321,1},140,140,273098,false,false,false}, -- Field Guide
[1262982]={300,279938,1,{4470,2,4234,4,3575,1},300,300,273109,false,false,false}, -- Trapper's Workbench
}
-- Precio de compra a vendedor (cobre), solo vendedores Horda/neutrales
local vendedor = {
[2321]=100, -- Fine Thread
[4470]=38, -- Simple Wood
}
-- Nombres en inglés de respaldo (el juego usa el nombre localizado si lo tiene en caché)
local nombres = {
[2318]="Light Leather",
[2319]="Medium Leather",
[2321]="Fine Thread",
[3575]="Iron Bar",
[4234]="Heavy Leather",
[4470]="Simple Wood",
[5784]="Slimy Murloc Scale",
[273098]="Blueprint: Field Guide",
[273109]="Blueprint: Trapper's Workbench",
[279938]="Trapper's Workbench",
[279969]="Field Guide",
[279979]="Camp Chair",
}

ns.RegistrarSeccion("desuello", {
  nombre = "Desuello",
  icono = "Interface\\Icons\\INV_Misc_Pelt_Wolf_01",
  linea = 393,
  tipo = "equipo",
  recetas = recetas, vendedor = vendedor, nombres = nombres,
})
