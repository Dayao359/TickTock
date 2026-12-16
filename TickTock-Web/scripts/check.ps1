$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $projectRoot

$steps = @(
  'prisma:generate',
  'lint',
  'test',
  'build'
)

foreach ($step in $steps) {
  Write-Host "Running npm run $step..."
  & npm.cmd run $step
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
}
