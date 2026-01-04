# Start Backend Service
Write-Host "Starting ERP Demo Backend..." -ForegroundColor Green
Set-Location "$PSScriptRoot\backend"
$env:DATABASE_URL="postgresql://erpuser:erppassword@localhost:5432/erpdemo?schema=public"
npm run start:dev




























