# Start Finance Tracker in single-origin LAN mode (serves Angular SPA + ASP.NET Core API on port 5180)
param(
    [int]$Port = 5180,
    [switch]$RebuildFrontend
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

if ($RebuildFrontend) {
    Push-Location (Join-Path $root "frontend")
    npm run build
    if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
    Pop-Location

    $wwwroot = Join-Path $root "backend\src\FinanceTracker.API\wwwroot"
    if (Test-Path $wwwroot) { Remove-Item -Recurse -Force $wwwroot }
    New-Item -ItemType Directory -Force -Path $wwwroot | Out-Null
    Copy-Item -Path (Join-Path $root "frontend\dist\finance-tracker-web\browser\*") -Destination $wwwroot -Recurse -Force
}

$lanIp = (Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" -and $_.InterfaceAlias -notlike "*Loopback*" -and $_.InterfaceAlias -notlike "*vEthernet*" } |
    Select-Object -First 1 -ExpandProperty IPAddress)

Write-Host ""
Write-Host "Starting Finance Tracker (Single-Origin LAN Mode)" -ForegroundColor Cyan
Write-Host "  Local URL : http://localhost:$Port/" -ForegroundColor Green
if ($lanIp) {
    Write-Host "  LAN URL   : http://${lanIp}:$Port/" -ForegroundColor Green
}
Write-Host "  Swagger   : http://localhost:$Port/swagger" -ForegroundColor DarkCyan
Write-Host ""

Push-Location (Join-Path $root "backend")
$env:ASPNETCORE_ENVIRONMENT = "Development"
dotnet run --project src/FinanceTracker.API -c Release --no-launch-profile --urls "http://0.0.0.0:$Port"
Pop-Location
