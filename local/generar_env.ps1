<#
.SYNOPSIS
  Crea local\.env a partir de .env.ejemplo con contraseñas y claves aleatorias.

.DESCRIPTION
  - Genera POSTGRES_PASSWORD, JWT_SECRET, DASHBOARD_PASSWORD, claves de Storage/Studio y las claves de las
    Edge Functions (CLAVE_SUBIDA, CLAVE_CRON). Todo con el generador criptográfico de .NET.
  - Firma ANON_KEY y SERVICE_ROLE_KEY (JWT HS256) con ese JWT_SECRET. No necesita ninguna herramienta externa.
  - No pisa un .env que ya exista (perderías las claves de la base de datos ya creada) salvo que uses -Forzar.
  - No muestra ningún secreto por pantalla (solo la ANON_KEY, que es pública por diseño).

  Compatible con Windows PowerShell 5.1.
#>
param(
  [switch]$Forzar
)
$ErrorActionPreference = 'Stop'

$carpeta  = $PSScriptRoot
$ejemplo  = Join-Path $carpeta '.env.ejemplo'
$destino  = Join-Path $carpeta '.env'

if (-not (Test-Path $ejemplo)) { throw "No encuentro $ejemplo" }
if ((Test-Path $destino) -and (-not $Forzar)) {
  Write-Host "Ya existe $destino. No lo toco." -ForegroundColor Yellow
  Write-Host "Si lo borras o usas -Forzar se generan claves nuevas: solo tiene sentido antes de crear la base de datos," -ForegroundColor Yellow
  Write-Host "porque la contraseña de Postgres y el JWT_SECRET se fijan la primera vez que arranca." -ForegroundColor Yellow
  return
}

# ---------------------------------------------------------------- utilidades
$rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider

function New-Aleatorio([int]$largo) {
  # Solo letras y números sin ambigüedades (sin 0/O, 1/l/I): cabe en URLs de conexión sin escapar.
  $alfabeto = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  $res = New-Object System.Text.StringBuilder
  $b = New-Object byte[] 1
  $tope = 256 - (256 % $alfabeto.Length)   # descarta valores que sesgarían el reparto
  while ($res.Length -lt $largo) {
    $rng.GetBytes($b)
    if ($b[0] -lt $tope) { [void]$res.Append($alfabeto[$b[0] % $alfabeto.Length]) }
  }
  return $res.ToString()
}

function New-Hex([int]$bytes) {
  $b = New-Object byte[] $bytes
  $rng.GetBytes($b)
  return ([BitConverter]::ToString($b)).Replace('-', '').ToLower()
}

function ConvertTo-Base64Url([byte[]]$datos) {
  return [Convert]::ToBase64String($datos).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function New-Jwt([string]$rol, [string]$secreto) {
  $ahora = [long][math]::Floor((New-TimeSpan -Start ([datetime]'1970-01-01') -End (Get-Date).ToUniversalTime()).TotalSeconds)
  $caduca = $ahora + (10 * 365 * 24 * 3600)   # 10 años: son claves de servicio, no de sesión
  $cabecera = '{"alg":"HS256","typ":"JWT"}'
  $carga = '{"role":"' + $rol + '","iss":"supabase","iat":' + $ahora + ',"exp":' + $caduca + '}'
  $utf8 = [System.Text.Encoding]::UTF8
  $firmando = (ConvertTo-Base64Url ($utf8.GetBytes($cabecera))) + '.' + (ConvertTo-Base64Url ($utf8.GetBytes($carga)))
  $hmac = New-Object System.Security.Cryptography.HMACSHA256
  $hmac.Key = $utf8.GetBytes($secreto)
  $firma = ConvertTo-Base64Url ($hmac.ComputeHash($utf8.GetBytes($firmando)))
  $hmac.Dispose()
  return $firmando + '.' + $firma
}

# ---------------------------------------------------------------- valores
$jwtSecret = New-Aleatorio 48
$valores = @{
  'POSTGRES_PASSWORD'             = New-Aleatorio 32
  'JWT_SECRET'                    = $jwtSecret
  'ANON_KEY'                      = New-Jwt 'anon' $jwtSecret
  'SERVICE_ROLE_KEY'              = New-Jwt 'service_role' $jwtSecret
  'DASHBOARD_PASSWORD'            = New-Aleatorio 20
  'PG_META_CRYPTO_KEY'            = New-Aleatorio 40
  'S3_PROTOCOL_ACCESS_KEY_ID'     = New-Hex 16
  'S3_PROTOCOL_ACCESS_KEY_SECRET' = New-Hex 32
  'CLAVE_SUBIDA'                  = New-Aleatorio 32
  'CLAVE_CRON'                    = New-Aleatorio 32
}
$rng.Dispose()

# ---------------------------------------------------------------- escribir .env
$salida = New-Object System.Collections.Generic.List[string]
foreach ($linea in (Get-Content -Path $ejemplo -Encoding UTF8)) {
  if ($linea -match '^([A-Z0-9_]+)=GENERADO\s*$') {
    $clave = $Matches[1]
    if (-not $valores.ContainsKey($clave)) { throw "$clave está marcado GENERADO pero el script no sabe generarlo." }
    $salida.Add($clave + '=' + $valores[$clave])
  } else {
    $salida.Add($linea)
  }
}
# UTF-8 sin BOM y fin de línea LF: docker compose lo lee mejor así
$texto = ($salida -join "`n") + "`n"
[System.IO.File]::WriteAllText($destino, $texto, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "Creado $destino" -ForegroundColor Green
Write-Host ""
Write-Host "  - Las contraseñas y claves están dentro de .env (no las muestro aquí). Guarda una copia en un sitio seguro:"
Write-Host "    sin ese archivo no podrás abrir la base de datos ya creada."
Write-Host "  - Studio (http://localhost:8000): usuario y contraseña = DASHBOARD_USERNAME / DASHBOARD_PASSWORD de .env"
Write-Host "  - Para la web (src/config.ts) usa como SUPABASE_KEY esta ANON_KEY (es pública por diseño):"
Write-Host ""
Write-Host ("    " + $valores['ANON_KEY'])
Write-Host ""
Write-Host "  - Para el programa del PC (config.txt): CLAVE_SUBIDA=<el valor de CLAVE_SUBIDA de .env>"
