# Baja los datos de subastas de tu base local (Supabase en Docker) al addon ForeverYoshiTrader_API,
# sube tus escaneos del juego (ForeverYoshiTrader_Subida.lua de SavedVariables) a la base local y,
# si config.txt tiene ORDENES_CLAVE, baja tus ordenes (Ordenes.lua). Esa misma clave
# identifica tus subidas (x-clave-addon). Las claves nunca se escriben en el log.
# Solo descarga lo que ha cambiado (ETag) y solo sube si el fichero ha cambiado.
# 0.7.0: sin URLs ni claves escritas a mano. Las lee del local\.env del Docker (config.txt: FYT_ENV=ruta\al\.env;
#   por defecto C:\Users\IONER\Desktop\hermes\pi\ForeverYoshiTrader\local\.env):
#   SUPABASE_PUBLIC_URL (por defecto http://localhost:8000), ANON_KEY (apikey y Authorization de REST y Storage),
#   CLAVE_SUBIDA (x-clave de subir; manda sobre la de config.txt, que era la de la nube vieja),
#   CACHE_URL y CACHE_CLAVE (cache de fotos crudas en la nube; si CACHE_URL esta vacia, no se baja el archivo).
#   Si el Docker no responde (PC recien encendido) anota una linea en el log y sale; la tarea reintenta a los 5 min.
# 0.6.7: archivo local (se desactiva con ARCHIVO=no en config.txt; carpeta con ARCHIVO_CARPETA,
# por defecto <_forever_>\ForeverYoshiTrader_Archivo):
#   - baja las fotos en bruto de subastas (funcion "archivo" de la cache) a <destino>\crudo\<fuente>\<dia>\
#     (como mucho una comprobacion cada 30 min, hasta 60 ficheros por pasada);
#   - guarda una copia gzip de cada escaneo subido en <destino>\escaneos\<cuenta>\.
param(
  [string]$AddOns = "X:\World of Warcraft\_forever_\Interface\AddOns"
)
$ErrorActionPreference = "Stop"
$log = Join-Path $PSScriptRoot "descargar.log"
function Escribir-Log([string]$m) {
  try { Add-Content $log "$(Get-Date -Format s) $m" } catch { }
}
# misma linea que la anterior del log (sin la hora): no se repite cada 5 min mientras el Docker esta parado
function Escribir-LogUnico([string]$m) {
  try {
    if (Test-Path $log) {
      $ult = Get-Content $log -Tail 1
      if ($ult -and ($ult.Length -gt 20) -and ($ult.Substring(20) -eq $m)) { return }
    }
  } catch { }
  Escribir-Log $m
}
function Leer-Pares([string]$ruta) {
  $r = @{}
  Get-Content $ruta | ForEach-Object {
    $l = "$_".Trim()
    if ($l -and (-not $l.StartsWith("#"))) {
      $k, $v = $l -split "=", 2
      if ($k) {
        $v = "$v".Trim()
        if ($v.Length -ge 2 -and (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'")))) { $v = $v.Substring(1, $v.Length - 2) }
        $r[$k.Trim()] = $v
      }
    }
  }
  return $r
}

$dir = Join-Path $AddOns "ForeverYoshiTrader_API"
$plantilla = Join-Path $PSScriptRoot "ForeverYoshiTrader_API"
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
if ((Test-Path $plantilla) -and ((Resolve-Path $plantilla).Path -ne (Resolve-Path $dir).Path)) {
  foreach ($f in @("ForeverYoshiTrader_API.toc", "Fusion.lua")) {
    Copy-Item (Join-Path $plantilla $f) (Join-Path $dir $f) -Force
  }
}
# Ordenes.lua siempre existe (vacio valido) para que el .toc no apunte a un archivo que falta
$ordenes = Join-Path $dir "Ordenes.lua"
if (-not (Test-Path $ordenes)) { [System.IO.File]::WriteAllText($ordenes, "ForeverYoshiTraderOrdenes = nil`n", (New-Object System.Text.UTF8Encoding($false))) }

# ---------------------------------------------------------------- config.txt y local\.env
$cfg = Join-Path $dir "config.txt"
$conf = @{}
if (Test-Path $cfg) { $conf = Leer-Pares $cfg }
$rutaEnv = "C:\Users\IONER\Desktop\hermes\pi\ForeverYoshiTrader\local\.env"
if ($conf["FYT_ENV"]) { $rutaEnv = $conf["FYT_ENV"] }
if (-not (Test-Path $rutaEnv)) {
  Escribir-LogUnico "no encuentro el .env del Docker ($rutaEnv); pon FYT_ENV=ruta en config.txt"
  exit 0
}
$denv = Leer-Pares $rutaEnv
$urlBase = "http://localhost:8000"
if ($denv["SUPABASE_PUBLIC_URL"]) { $urlBase = $denv["SUPABASE_PUBLIC_URL"] }
$urlBase = $urlBase.TrimEnd("/")
$anon = $denv["ANON_KEY"]
if (-not $anon) {
  Escribir-LogUnico "falta ANON_KEY en $rutaEnv"
  exit 0
}
# la clave de subida del Docker manda sobre la de config.txt (que era la de la nube vieja)
if ($denv["CLAVE_SUBIDA"]) { $conf["CLAVE_SUBIDA"] = $denv["CLAVE_SUBIDA"] }
$cacheUrl = "$($denv['CACHE_URL'])".Trim()
$cacheClave = "$($denv['CACHE_CLAVE'])".Trim()

Add-Type -AssemblyName System.Net.Http
$cli = New-Object System.Net.Http.HttpClient
$cli.Timeout = [TimeSpan]::FromSeconds(60)

# ---------------------------------------------------------------- Docker vivo? (cualquier respuesta HTTP vale)
try {
  $sonda = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Get, ($urlBase + "/rest/v1/"))
  $sonda.Headers.TryAddWithoutValidation("apikey", $anon) | Out-Null
  $cli.SendAsync($sonda).Result | Out-Null
} catch {
  Escribir-LogUnico "la base local no responde en $urlBase (Docker parado o arrancando); se reintenta en 5 min"
  exit 0
}

# ---------------------------------------------------------------- precios (113.lua y 116.lua)
$base = "$urlBase/storage/v1/object/public/datos/"
$etags = Join-Path $dir "etags.txt"
$mapa = @{}
if (Test-Path $etags) { Get-Content $etags | ForEach-Object { $k, $v = $_ -split "=", 2; if ($k) { $mapa[$k] = $v } } }
foreach ($f in @("113.lua", "116.lua")) {
  try {
    $req = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Get, ($base + $f))
    $destino = Join-Path $dir $f
    if ($mapa[$f] -and (Test-Path $destino)) { $req.Headers.TryAddWithoutValidation("If-None-Match", $mapa[$f]) | Out-Null }
    $res = $cli.SendAsync($req).Result
    if ([int]$res.StatusCode -eq 304) { continue }
    if (-not $res.IsSuccessStatusCode) { throw "HTTP $([int]$res.StatusCode)" }
    $bytes = $res.Content.ReadAsByteArrayAsync().Result
    $tmp = "$destino.tmp"
    [System.IO.File]::WriteAllBytes($tmp, $bytes)
    Move-Item $tmp $destino -Force
    if ($res.Headers.ETag) { $mapa[$f] = $res.Headers.ETag.ToString() }
    Escribir-Log "$f $([math]::Round($bytes.Length/1KB)) KB"
  } catch {
    Escribir-Log "$f error: $_"
  }
}
$mapa.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" } | Set-Content $etags

# ---------------------------------------------------------------- subida de escaneos
if (Test-Path $cfg) {
  # carpeta del archivo local (fotos en bruto y copias de escaneos)
  $archivoOn = [bool](($conf["CLAVE_SUBIDA"] -or $conf["ORDENES_CLAVE"]) -and ($conf["ARCHIVO"] -ne "no"))
  $carpetaArchivo = $null
  if ($archivoOn) {
    try {
      if ($conf["ARCHIVO_CARPETA"]) { $carpetaArchivo = $conf["ARCHIVO_CARPETA"] }
      else { $carpetaArchivo = Join-Path (Split-Path (Split-Path $AddOns -Parent) -Parent) "ForeverYoshiTrader_Archivo" }
      [System.IO.Directory]::CreateDirectory($carpetaArchivo) | Out-Null
    } catch {
      $archivoOn = $false
      Escribir-Log "archivo error: $_"
    }
  }
  if (($conf["CLAVE_SUBIDA"] -and $conf["USUARIO"]) -or $conf["ORDENES_CLAVE"]) {
    $wtf = Join-Path (Split-Path (Split-Path $AddOns -Parent) -Parent) "WTF\Account"
    $marcas = Join-Path $dir "subidas.txt"
    $hechas = @{}
    if (Test-Path $marcas) { Get-Content $marcas | ForEach-Object { $k, $v = $_ -split "=", 2; if ($k) { $hechas[$k] = $v } } }
    Get-ChildItem -Path $wtf -Recurse -Filter "ForeverYoshiTrader_Subida.lua" -ErrorAction SilentlyContinue |
      Where-Object { $_.DirectoryName -like "*SavedVariables" } | ForEach-Object {
        $marca = $_.LastWriteTimeUtc.Ticks.ToString()
        if ($hechas[$_.FullName] -eq $marca) { return }
        try {
          $bytes = [System.IO.File]::ReadAllBytes($_.FullName)
          $req = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Post, "$urlBase/functions/v1/subir")
          if ($conf["CLAVE_SUBIDA"]) { $req.Headers.TryAddWithoutValidation("x-clave", $conf["CLAVE_SUBIDA"]) | Out-Null }
          if ($conf["USUARIO"]) { $req.Headers.TryAddWithoutValidation("x-usuario", $conf["USUARIO"]) | Out-Null }
          if ($conf["ORDENES_CLAVE"]) { $req.Headers.TryAddWithoutValidation("x-clave-addon", $conf["ORDENES_CLAVE"]) | Out-Null }
          $req.Content = [System.Net.Http.ByteArrayContent]::new($bytes)
          $res = $cli.SendAsync($req).Result
          $txt = $res.Content.ReadAsStringAsync().Result
          if (-not $res.IsSuccessStatusCode) { throw "HTTP $([int]$res.StatusCode) $txt" }
          $hechas[$_.FullName] = $marca
          Escribir-Log "subida $($_.Directory.Parent.Name): $txt"
          # copia gzip del escaneo subido (si falla, la subida sigue contando como hecha)
          if ($archivoOn) {
            $fa = $_
            try {
              $dirEsc = Join-Path (Join-Path $carpetaArchivo "escaneos") $fa.Directory.Parent.Name
              [System.IO.Directory]::CreateDirectory($dirEsc) | Out-Null
              $fin = Join-Path $dirEsc ($fa.LastWriteTimeUtc.ToString("yyyyMMdd-HHmmss") + ".lua.gz")
              if (-not (Test-Path $fin)) {
                $ms = New-Object System.IO.MemoryStream
                $gzs = New-Object System.IO.Compression.GZipStream($ms, [System.IO.Compression.CompressionMode]::Compress, $true)
                $gzs.Write($bytes, 0, $bytes.Length)
                $gzs.Close()
                $tmpz = "$fin.tmp"
                [System.IO.File]::WriteAllBytes($tmpz, $ms.ToArray())
                Move-Item $tmpz $fin -Force
                $ms.Dispose()
              }
            } catch {
              Escribir-Log "archivo escaneo error: $_"
            }
          }
        } catch {
          Escribir-Log "subida error: $_"
        }
      }
    $hechas.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" } | Set-Content $marcas
  }
  # ------------------------------------------------------------ ordenes (clave generada en la web)
  if ($conf["ORDENES_CLAVE"]) {
    try {
      $cuerpo = ConvertTo-Json -Compress @{ p_clave = $conf["ORDENES_CLAVE"] }
      $req = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Post, "$urlBase/rest/v1/rpc/ordenes_addon")
      $req.Headers.TryAddWithoutValidation("apikey", $anon) | Out-Null
      $req.Headers.TryAddWithoutValidation("Authorization", "Bearer $anon") | Out-Null
      $req.Content = [System.Net.Http.StringContent]::new($cuerpo, (New-Object System.Text.UTF8Encoding($false)), "application/json")
      $res = $cli.SendAsync($req).Result
      $txt = $res.Content.ReadAsStringAsync().Result
      if (-not $res.IsSuccessStatusCode) { throw "HTTP $([int]$res.StatusCode) $txt" }
      $lua = $txt | ConvertFrom-Json
      if (($lua -isnot [string]) -or (-not $lua.Trim())) { throw "respuesta inesperada" }
      $utf8 = New-Object System.Text.UTF8Encoding($false)
      $actual = [System.IO.File]::ReadAllText($ordenes, $utf8)
      if ($actual -ne $lua) {
        $tmp = "$ordenes.tmp"
        [System.IO.File]::WriteAllText($tmp, $lua, $utf8)
        Move-Item $tmp $ordenes -Force
        Escribir-Log "Ordenes.lua $($lua.Length) caracteres"
      }
    } catch {
      Escribir-Log "ordenes error: $_"
    }
  }
  # ------------------------------------------------------------ archivo del bruto (fotos crudas de la cache de la nube)
  if ($archivoOn -and $cacheUrl -and $cacheClave) {
    try {
      $estadoArch = Join-Path $dir "archivo_estado.txt"
      $est = @{}
      if (Test-Path $estadoArch) { Get-Content $estadoArch | ForEach-Object { $k, $v = $_ -split "=", 2; if ($k) { $est[$k.Trim()] = "$v".Trim() } } }
      $ahora = [DateTime]::UtcNow
      $toca = $true
      if ($est["comprobado"]) {
        $ult = [DateTime]::MinValue
        $ok = [DateTime]::TryParse($est["comprobado"], [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::RoundtripKind, [ref]$ult)
        if ($ok) {
          $min = ($ahora - $ult.ToUniversalTime()).TotalMinutes
          if ($min -ge 0 -and $min -lt 30) { $toca = $false }
        }
      }
      if ($toca) {
        $urlArch = $cacheUrl
        $desde = ""
        if ($est["desde"] -match '^\d{4}-\d{2}-\d{2}$') {
          $desde = [DateTime]::ParseExact($est["desde"], "yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture).AddDays(-1).ToString("yyyy-MM-dd")
        }
        $urlLista = "$urlArch`?lista=1"
        if ($desde) { $urlLista = "$urlLista&desde=$desde" }
        $req = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Get, $urlLista)
        $req.Headers.TryAddWithoutValidation("x-clave", $cacheClave) | Out-Null
        $res = $cli.SendAsync($req).Result
        $txt = $res.Content.ReadAsStringAsync().Result
        if (-not $res.IsSuccessStatusCode) { throw "lista HTTP $([int]$res.StatusCode)" }
        $ficheros = @(($txt | ConvertFrom-Json).ficheros)
        $bajados = 0; $bytesTot = [long]0; $quedan = 0; $errores = 0; $ultimoError = ""
        $maxDia = ""
        foreach ($it in $ficheros) {
          $f = [string]$it.f
          if ($f -notmatch '^crudo/(\d{3}[ic])/(\d{4}-\d{2}-\d{2})/(\d{4}\.(completa|delta)\.json\.gz)$') { continue }
          $fuente = $Matches[1]; $dia = $Matches[2]; $nombre = $Matches[3]
          if ($dia -gt $maxDia) { $maxDia = $dia }
          $n = [long]$it.n
          $dirLocal = Join-Path (Join-Path (Join-Path $carpetaArchivo "crudo") $fuente) $dia
          $local = Join-Path $dirLocal $nombre
          if (Test-Path $local) {
            $tam = (Get-Item $local).Length
            if ((($n -gt 0) -and ($tam -eq $n)) -or (($n -le 0) -and ($tam -gt 0))) { continue }
          }
          if ($bajados -ge 60) { $quedan++; continue }
          try {
            $rq = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Get, ($urlArch + "?f=" + [Uri]::EscapeDataString($f)))
            $rq.Headers.TryAddWithoutValidation("x-clave", $cacheClave) | Out-Null
            $rs = $cli.SendAsync($rq).Result
            if (-not $rs.IsSuccessStatusCode) { throw "HTTP $([int]$rs.StatusCode) $f" }
            $datos = $rs.Content.ReadAsByteArrayAsync().Result
            if (($n -gt 0) -and ($datos.Length -ne $n)) { throw "tamano $($datos.Length) distinto de $n en $f" }
            [System.IO.Directory]::CreateDirectory($dirLocal) | Out-Null
            $tmpf = "$local.tmp"
            [System.IO.File]::WriteAllBytes($tmpf, $datos)
            Move-Item $tmpf $local -Force
            $bajados++
            $bytesTot += $datos.Length
          } catch {
            $errores++
            $ultimoError = "$_"
            if (Test-Path "$local.tmp") { Remove-Item "$local.tmp" -Force -ErrorAction SilentlyContinue }
          }
        }
        if ($bajados -gt 0) {
          $linea = "archivo: $bajados ficheros, $([math]::Round($bytesTot / 1MB, 1)) MB"
          if ($quedan -gt 0) { $linea = "$linea, quedan $quedan" }
          Escribir-Log $linea
        }
        if ($errores -gt 0) { Escribir-Log "archivo error: $errores fallos, ultimo: $ultimoError" }
        # al dia: guarda la hora y el dia mas reciente; si quedan pendientes o hubo fallos, la siguiente pasada sigue
        if ($quedan -eq 0 -and $errores -eq 0) {
          if (-not $maxDia) { $maxDia = [string]$est["desde"] }
          $marcaArch = $ahora.ToString("o")
          Set-Content $estadoArch @("comprobado=$marcaArch", "desde=$maxDia")
        }
      }
    } catch {
      Escribir-Log "archivo error: $_"
    }
  }
}
