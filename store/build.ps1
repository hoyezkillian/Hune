# Fabrique le paquet du Microsoft Store (dist/store/Hune.msix) à partir de dist/hune-windows-amd64.exe.
# À lancer sous Windows, avec le SDK Windows (makeappx, makepri) :
#   ./store/build.ps1 -Version v1.0.0
# Le paquet n'est pas signé : c'est le Store qui le signe, gratuitement, après l'avoir vérifié.
param([string]$Version = 'v1.0.0', [string]$Exe = 'dist/hune-windows-amd64.exe')
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

if ($Version -notmatch '^v?(\d+)\.(\d+)\.(\d+)$') { throw "Version illisible : $Version" }
if ([int]$Matches[1] -eq 0) { throw 'Le Store refuse une version qui commence par 0 : il attend la v1.0.0.' }
$number = "$($Matches[1]).$($Matches[2]).$($Matches[3]).0" # le dernier nombre est réservé au Store

$id = Get-Content store/identity.json -Raw -Encoding utf8 | ConvertFrom-Json
$sdk = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\makeappx.exe" | Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
if (-not $sdk) { throw 'SDK Windows introuvable (makeappx.exe)' }

$out = Join-Path (Get-Location) 'dist/store'
$pkg = Join-Path $out 'paquet'
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory "$pkg/images" -Force | Out-Null
Copy-Item $Exe "$pkg/Hune.exe"
Copy-Item store/images/*.png "$pkg/images/"

$xml = Get-Content store/AppxManifest.xml -Raw -Encoding utf8
$values = @{ NAME = $id.name; PUBLISHER = $id.publisher; PUBLISHER_NAME = $id.publisherName; DESCRIPTION = $id.description; VERSION = $number }
foreach ($k in $values.Keys) { $xml = $xml.Replace("@$k@", [Security.SecurityElement]::Escape($values[$k])) }
[IO.File]::WriteAllText("$pkg/AppxManifest.xml", $xml) # UTF-8 sans BOM

# resources.pri : l'index qui permet à Windows de choisir la bonne taille d'icône.
$tools = $sdk.DirectoryName
& "$tools/makepri.exe" createconfig /cf "$out/priconfig.xml" /dq fr-FR /o | Out-Null
if ($LASTEXITCODE) { throw 'makepri createconfig' }
& "$tools/makepri.exe" new /pr $pkg /cf "$out/priconfig.xml" /of "$pkg/resources.pri" /mn "$pkg/AppxManifest.xml" /o | Out-Null
if ($LASTEXITCODE) { throw 'makepri new' }

& "$tools/makeappx.exe" pack /d $pkg /p "$out/Hune.msix" /o
if ($LASTEXITCODE) { throw 'makeappx pack' }
Write-Host "Paquet prêt : $out\Hune.msix ($number)"
