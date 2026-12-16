$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$requiredEnvFiles = @(
  'backend/.env',
  'frontend/customer/.env',
  'frontend/admin/.env'
)

$missingEnvFiles = $requiredEnvFiles | Where-Object {
  -not (Test-Path -LiteralPath (Join-Path $projectRoot $_))
}

if ($missingEnvFiles.Count -gt 0) {
  Write-Error "Missing environment files: $($missingEnvFiles -join ', '). Run npm run setup first."
}

$services = @(
  @{ Name = 'backend'; Script = 'dev:backend'; Url = 'http://localhost:11100' },
  @{ Name = 'customer'; Script = 'dev:customer'; Url = 'http://localhost:11200' },
  @{ Name = 'admin'; Script = 'dev:admin'; Url = 'http://localhost:11300' }
)

foreach ($service in $services) {
  $command = "Set-Location -LiteralPath '$projectRoot'; npm.cmd run $($service.Script)"
  Start-Process powershell -WorkingDirectory $projectRoot -ArgumentList @(
    '-NoExit',
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    $command
  ) | Out-Null
  Write-Host "Started $($service.Name): $($service.Url)"
}
