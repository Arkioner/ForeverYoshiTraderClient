-- Solo hace falta al REPETIR crear_de_cero.sh sobre una base ya creada. En base vacía no hace nada.
-- web_actividad.sql crea public.web_actividad() con una forma de salida y web_subidas_cuenta.sql (después) la cambia con
-- "drop function" previo; al repetir, web_actividad.sql chocaría con la versión nueva ("cannot change return type").
-- Se borra aquí para que se pueda recrear en el mismo orden. web_subidas_cuenta.sql le vuelve a dar sus permisos.
drop function if exists public.web_actividad();
