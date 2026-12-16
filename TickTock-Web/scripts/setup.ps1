$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $projectRoot

function Copy-ExampleIfMissing {
  param(
    [Parameter(Mandatory = $true)][string]$Example,
    [Parameter(Mandatory = $true)][string]$Target
  )

  if (-not (Test-Path -LiteralPath $Target)) {
    Copy-Item -LiteralPath $Example -Destination $Target
    Write-Host "Created $Target"
  } else {
    Write-Host "Keeping existing $Target"
  }
}

& npm.cmd ci
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Copy-ExampleIfMissing 'backend/.env.example' 'backend/.env'
Copy-ExampleIfMissing 'frontend/customer/.env.example' 'frontend/customer/.env'
Copy-ExampleIfMissing 'frontend/admin/.env.example' 'frontend/admin/.env'

& npm.cmd run prisma:generate
exit $LASTEXITCODE
