# Publica Latidia en GitHub Pages.
#   .\publicar.ps1 "Que cambio"                          sube los cambios
#   .\publicar.ps1 "Que cambio" -Aviso "Texto del aviso"  y ademas avisa a los dispositivos
param([Parameter(Mandatory = $true)][string]$Mensaje, [string]$Aviso = '')
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Fallo($t) { Write-Host "DETENIDO: $t" -ForegroundColor Red; exit 1 }

if (-not (git status --porcelain)) { Fallo 'no hay cambios que publicar.' }
if ((Get-Content js/firebase-config.js -Raw) -notmatch "apiKey: 'AIza") { Fallo 'js/firebase-config.js no tiene la apiKey.' }

Write-Host '1/4 Revisando el codigo...'
foreach ($f in (Get-ChildItem js/*.js) + (Get-Item sw.js)) { node --check $f.FullName; if ($LASTEXITCODE) { Fallo "error en $($f.Name)" } }
node tests/core.test.js | Out-Null; if ($LASTEXITCODE) { Fallo 'fallaron las pruebas (node tests/core.test.js).' }

# Sin este cambio de numero, los telefonos se quedan con la version anterior
$ruta = Join-Path $PSScriptRoot 'sw.js'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$sw = [IO.File]::ReadAllText($ruta, $utf8)
$ya = (git diff HEAD -- sw.js) -match '^\+const CACHE'
if (-not $ya) {
  $sw = [regex]::Replace($sw, "latidia-v(\d+)", { param($m) 'latidia-v' + ([int]$m.Groups[1].Value + 1) })
  [IO.File]::WriteAllText($ruta, $sw, $utf8)
}
$version = [regex]::Match($sw, 'latidia-v\d+').Value
Write-Host "2/4 Version $version"

Write-Host '3/4 Subiendo a GitHub...'
$ErrorActionPreference = 'Continue' # git escribe avisos normales en la salida de errores
git add -A; if ($LASTEXITCODE) { Fallo 'git add' }
git commit -q -m $Mensaje; if ($LASTEXITCODE) { Fallo 'git commit' }
git push -q origin main; if ($LASTEXITCODE) { Fallo 'git push (revisa tu conexion o tu sesion de GitHub)' }

Write-Host '4/4 Esperando a que GitHub publique (1 o 2 minutos)...'
$listo = $false
for ($i = 0; $i -lt 40 -and -not $listo; $i++) {
  Start-Sleep 8
  try { $listo = (Invoke-WebRequest -UseBasicParsing "https://misaelzepeda.github.io/latidia/sw.js?x=$(Get-Random)").Content -match "'$version'" } catch { }
}
if (-not $listo) { Fallo 'ya se subio, pero GitHub no termino de publicar. Revisa la pestana Actions del repositorio.' }
Write-Host "Publicado: $version" -ForegroundColor Green

if ($Aviso) {
  $clave = Join-Path $HOME 'Latidia-claves\admin-key.txt'
  if (-not (Test-Path $clave)) { Fallo "no encuentro $clave" }
  $cuerpo = [Text.Encoding]::UTF8.GetBytes((@{ body = $Aviso } | ConvertTo-Json))
  $r = Invoke-RestMethod -Method Post 'https://latidia-push.latidia-push.workers.dev/broadcast' -ContentType 'application/json; charset=utf-8' -Headers @{ Authorization = 'Bearer ' + (Get-Content $clave -Raw).Trim() } -Body $cuerpo
  Write-Host "Aviso entregado a $($r.delivered) dispositivo(s)." -ForegroundColor Green
}
