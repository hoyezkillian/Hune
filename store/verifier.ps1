# Passe le paquet au « Windows App Certification Kit », les vérifications automatiques que Microsoft
# refait à l'envoi. Le détail est dans dist/store/rapport/certification.xml.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$kit = "${env:ProgramFiles(x86)}\Windows Kits\10\App Certification Kit\appcert.exe"
if (-not (Test-Path $kit)) { throw 'Windows App Certification Kit introuvable (fourni avec le SDK Windows)' }
$file = Join-Path (New-Item -ItemType Directory dist/store/rapport -Force) 'certification.xml'
if (Test-Path $file) { Remove-Item $file }
$package = if (Test-Path "$env:TEMP\Hune.msix") { "$env:TEMP\Hune.msix" } else { Join-Path (Get-Location) 'dist/store/Hune.msix' }
& $kit reset | Out-Null
& $kit test -appxpackagepath $package -reportoutputpath $file
if (-not (Test-Path $file)) { throw 'aucun rapport' }
[xml]$xml = Get-Content $file -Raw
Write-Host "Résultat : $($xml.REPORT.OVERALL_RESULT)"
$bad = 0
foreach ($t in $xml.SelectNodes('//TEST')) {
  $r = $t.RESULT.InnerText
  if ($r -eq 'PASS') { continue }
  Write-Host "$r $(if ($t.OPTIONAL -eq 'TRUE') { '(facultatif) ' })- $($t.NAME)"
  foreach ($m in $t.SelectNodes('.//MESSAGE')) { Write-Host "    $($m.TEXT)" }
  if ($r -eq 'FAIL' -and $t.OPTIONAL -ne 'TRUE') { $bad++ }
}
if ($bad) { throw "$bad vérification(s) obligatoire(s) en échec" }
