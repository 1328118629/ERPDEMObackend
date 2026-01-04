# Start Nexus SCM Core UI + NestJS backend (StateLog API)
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\start-nexus-dev.ps1

$ErrorActionPreference = "Stop"

Write-Host "Starting Nexus ERP demo stack (backend + nexus-erp---scm-core)..." -ForegroundColor Green

$root = Split-Path -Parent $MyInvocation.MyCommand.Path

# Backend
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd `"$root\backend`"; npm run start:dev" | Out-Null
Start-Sleep -Milliseconds 500

# Frontend (Nexus SCM Core)
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd `"$root\nexus-erp---scm-core`"; npm run dev -- --host 0.0.0.0 --port 5173" | Out-Null

Write-Host "Done." -ForegroundColor Green
Write-Host "Backend:  http://localhost:4000/health" -ForegroundColor Cyan
Write-Host "StateLog: http://localhost:4000/api/state-logs" -ForegroundColor Cyan
Write-Host "UI:       http://localhost:5173" -ForegroundColor Cyan


























