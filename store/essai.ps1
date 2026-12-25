# Essaie le paquet sur un Windows jetable (GitHub Actions) : installation, réglages repris,
# démarrage avec Windows, redémarrage de Hune, désinstallation. Ne pas lancer sur son propre PC :
# il y ajoute un certificat d'essai et retire Hune à la fin.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Seulement sur un Windows jetable.' }
Set-Location (Join-Path $PSScriptRoot '..')
Import-Module Appx -UseWindowsPowerShell -WarningAction SilentlyContinue

$report = New-Item -ItemType Directory dist/store/rapport -Force
$failed = 0
function Check($what, $ok, $detail) {
  if ($ok) { Write-Host "OK    $what" } else { Write-Host "::error::$what ($detail)"; $script:failed++ }
}

# 1. Signer avec un certificat jetable : hors du Store, Windows refuse un paquet non signé.
$id = Get-Content store/identity.json -Raw -Encoding utf8 | ConvertFrom-Json
$cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject $id.publisher -CertStoreLocation Cert:\CurrentUser\My
Export-Certificate -Cert $cert -FilePath "$env:TEMP\essai.cer" | Out-Null
Import-Certificate "$env:TEMP\essai.cer" -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
Copy-Item dist/store/Hune.msix "$env:TEMP\Hune.msix" -Force
$signtool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\signtool.exe" | Select-Object -Last 1
& $signtool sign /fd SHA256 /sha1 $cert.Thumbprint "$env:TEMP\Hune.msix"
if ($LASTEXITCODE) { throw 'signature' }

# 2. Un Hune téléchargé sur le site a déjà servi sur ce PC : ses réglages doivent être repris.
$old = New-Item -ItemType Directory "$env:APPDATA\hune" -Force
'{"language":"en"}' | Set-Content "$old\language.json" -Encoding utf8NoBOM

Add-AppxPackage "$env:TEMP\Hune.msix"
$app = Get-AppxPackage $id.name
Write-Host "Installé : $($app.PackageFullName) dans $($app.InstallLocation)"
$data = "$env:LOCALAPPDATA\Packages\$($app.PackageFamilyName)\LocalState\hune"

function Wait-Hune {
  foreach ($i in 1..60) {
    try { Invoke-WebRequest 'http://127.0.0.1:8484/' -TimeoutSec 2 | Out-Null; return $true } catch { Start-Sleep 1 }
  }
  return $false
}
function Api($method, $path, $body) {
  $a = @{ Method = $method; Uri = "http://127.0.0.1:8484$path"; Headers = @{ Authorization = "Bearer $((Get-Content "$data\token").Trim())"; 'X-Hune' = '1' }; SkipHttpErrorCheck = $true; StatusCodeVariable = 'code' }
  if ($null -ne $body) { $a.Body = ($body | ConvertTo-Json -Depth 50 -Compress); $a.ContentType = 'application/json' }
  $r = Invoke-RestMethod @a
  [pscustomobject]@{ Code = $code; Body = $r }
}
function Startup($step) {
  $r = Api GET /api/autostart
  Check "$step : coupé au départ" ($r.Code -eq 200 -and $r.Body.supported -and -not $r.Body.enabled) ($r | ConvertTo-Json -Compress)
  $r = Api PUT /api/autostart @{ enabled = $true }
  Check "$step : s'allume" ($r.Code -eq 200 -and $r.Body.enabled) ($r | ConvertTo-Json -Compress)
  $r = Api PUT /api/autostart @{ enabled = $false }
  Check "$step : s'éteint" ($r.Code -eq 200 -and -not $r.Body.enabled) ($r | ConvertTo-Json -Compress)
}

# 3. Lancer Hune comme depuis le menu Démarrer.
Start-Process "shell:AppsFolder\$($app.PackageFamilyName)!Hune"
Check 'Hune démarre' (Wait-Hune) 'pas de réponse sur le port 8484'
Check 'réglages dans le dossier du paquet' (Test-Path "$data\token") $data
Check "rien d'écrit dans la copie cachée de AppData" (-not (Test-Path "$env:LOCALAPPDATA\Packages\$($app.PackageFamilyName)\LocalCache\Roaming\hune")) 'LocalCache\Roaming\hune existe'
$r = Api GET /api/language
Check "réglages de l'autre version repris" (($r.Body | ConvertTo-Json -Compress) -match '"en"') ($r | ConvertTo-Json -Compress)
$r = Api GET /api/update
Check 'mises à jour laissées au Store' ($r.Body.store -and -not $r.Body.supported) ($r | ConvertTo-Json -Compress)
$r = Api POST /api/update
Check 'pas de mise à jour par Hune' ($r.Code -ge 400) $r.Code
$r = Api POST /api/elevate
Check 'pas de relance en administrateur' ($r.Code -eq 501) $r.Code
$r = Api POST /api/toolbox/link @{ url = 'https://youtu.be/abc'; allowed = $true }
Check 'pas de vidéo YouTube par son lien' ($r.Code -ge 400) $r.Code
Startup 'démarrage avec Windows'

Start-Sleep 5
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$img = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($img).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$img.Save("$report\ecran.png")

# 4. Hune se relance lui-même après un retour de réglages : il doit rester la version du Store.
$before = (Get-Process Hune | Sort-Object StartTime | Select-Object -First 1).Id
$saved = (Api POST /api/transfer/save @{ browser = @{} }).Body
$r = Api POST /api/transfer/restore @{ file = $saved }
Check 'retour des réglages accepté' ($r.Code -lt 300) ($r | ConvertTo-Json -Compress -Depth 5)
foreach ($i in 1..30) { if (-not (Get-Process -Id $before -ErrorAction SilentlyContinue)) { break }; Start-Sleep 1 }
Check 'Hune redémarre' ((Wait-Hune) -and -not (Get-Process -Id $before -ErrorAction SilentlyContinue)) 'ancienne copie toujours là'
$r = Api GET /api/update
Check 'toujours la version du Store' ($r.Body.store) ($r | ConvertTo-Json -Compress)
Startup 'après le redémarrage'

# 5. Tout s'en va avec l'appli, et l'autre Hune garde ses réglages.
Get-Process Hune -ErrorAction SilentlyContinue | Stop-Process -Force
Get-Process msedge, chrome -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep 3
Remove-AppxPackage $app.PackageFullName
Check 'réglages du paquet retirés' (-not (Test-Path $data)) $data
Check "réglages de l'autre version gardés" (Test-Path "$old\language.json") $old

if ($failed) { throw "$failed essai(s) en échec" }
