# Programa del PC (versión 0.7.0)

Lo que corre en tu PC junto al addon, cada 5 minutos, sin ventanas (tarea programada de Windows `ForeverYoshiTrader datos`):

- Baja `113.lua` y `116.lua` (precios para el addon) del Storage público de tu base local. Solo si cambiaron (ETag).
- Sube lo que captura el addon (SavedVariables `ForeverYoshiTrader_Subida.lua`) a la Edge Function `subir`, y guarda una copia gzip en `ARCHIVO_CARPETA\escaneos\`.
- Baja tus órdenes (`rest/v1/rpc/ordenes_addon`) a `Ordenes.lua` si hay `ORDENES_CLAVE`.
- Baja el archivo crudo de Blizzard de la caché de la nube (`CACHE_URL`) a `ARCHIVO_CARPETA\crudo\`. Sin `CACHE_URL` se salta.
- Si el Docker no responde (PC recién encendido) anota una línea en `descargar.log` y sale; la tarea vuelve a probar a los 5 minutos.

## Archivos

| archivo | para qué |
|---|---|
| `descargar.ps1` | el programa (Windows PowerShell 5.1) |
| `oculto.vbs` | lo lanza sin ventana; es lo que ejecuta la tarea |
| `programar_tarea.bat` | crea la tarea programada (cada 5 min) y la lanza una vez |
| `ForeverYoshiTrader_API.toc`, `Ordenes.lua` | el addon de datos (`Ordenes.lua` vacío válido) |
| `config.ejemplo.txt` | plantilla de `config.txt` (sin valores reales) |

## Instalar

Desde la raíz del repositorio, `instalar_programa_pc.bat` copia todo esto (menos `config.txt`) a
`X:\World of Warcraft\_forever_\Interface\AddOns\ForeverYoshiTrader_API\`, guarda el `descargar.ps1` anterior como
`descargar.ps1.v067bak` (solo la primera vez), añade `FYT_ENV=` a `config.txt` si falta y reprograma la tarea.

## Configuración

Ni URLs ni claves están escritas en el script. Se leen de:

- **`local\.env` del Docker** (ruta en `FYT_ENV` de `config.txt`; por defecto `C:\Users\IONER\Desktop\hermes\pi\ForeverYoshiTrader\local\.env`):
  `SUPABASE_PUBLIC_URL` (por defecto `http://localhost:8000`), `ANON_KEY`, `CLAVE_SUBIDA` (manda sobre la de `config.txt`), `CACHE_URL`, `CACHE_CLAVE`.
- **`config.txt`** (junto al script, no se sube a Git): `FYT_ENV`, `USUARIO`, `ORDENES_CLAVE`, `ARCHIVO`, `ARCHIVO_CARPETA`. Ver `config.ejemplo.txt`.

El log (`descargar.log`) nunca lleva claves.

## Cambios respecto a 0.6.7

Apunta al Docker local en vez de a la nube (precios, `subir`, `ordenes_addon` con `apikey` y `Authorization: Bearer ANON_KEY`); el archivo crudo
viene de la caché de la nube con `CACHE_CLAVE`; sale con una línea clara si la base local no responde.
