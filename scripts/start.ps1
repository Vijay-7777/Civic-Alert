# Starts the Express API and the React dev server in the background.
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $projectRoot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$node = (Get-Command node.exe).Source

foreach ($name in 'server', 'frontend') {
    if (-not (Test-Path -LiteralPath (Join-Path $projectRoot "$name\node_modules"))) { throw "Run 'npm.cmd --prefix $name install' first." }
}
if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'server\.env'))) { throw 'Copy server/.env.example to server/.env and set JWT_SECRET first.' }

function Start-App($name, $arguments) {
    Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory (Join-Path $projectRoot $name) -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir "$name.log") -RedirectStandardError (Join-Path $logDir "$name-error.log") -PassThru
}
$api = Start-App 'server' @('--import', 'tsx', 'src/index.ts')
$web = Start-App 'frontend' @('node_modules/vite/bin/vite.js')
Write-Host "Website: http://localhost:3000 (PID $($web.Id))"
Write-Host "API:     http://localhost:4000 (PID $($api.Id))"
Write-Host "Logs:    $logDir"
Write-Host "Stop:    Stop-Process -Id $($web.Id),$($api.Id)"
