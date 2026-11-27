param(
    [string]$Blender = 'D:/读研/blender/blender.exe',
    [ValidateSet('all','aerial','rooftop','street','rear','plan')][string]$Camera = 'all'
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $Blender)) { throw "Blender executable not found: $Blender" }
$ufScript = Join-Path $PSScriptRoot 'build_waterfront.py'
& $Blender --background --factory-startup --python-exit-code 1 --python $ufScript -- --render --camera $Camera
if ($LASTEXITCODE -ne 0) { throw 'Blender modeling or rendering failed.' }
