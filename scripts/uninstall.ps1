[CmdletBinding()]
param(
  [switch]$PurgeConfig
)

$ErrorActionPreference = "Stop"

$pluginDest = Join-Path $env:USERPROFILE ".gemini\config\plugins\agy-local-worker"
$userConfigDir = Join-Path $env:USERPROFILE ".gemini\config\agy-local-worker"

Write-Host "=== agy-local-worker Uninstaller ===" -ForegroundColor Cyan

if (Test-Path $pluginDest) {
  Remove-Item -Path $pluginDest -Recurse -Force
  Write-Host "[OK] Removed plugin directory: $pluginDest" -ForegroundColor Green
} else {
  Write-Host "[INFO] Plugin directory not found (already uninstalled): $pluginDest" -ForegroundColor Yellow
}

if ($PurgeConfig) {
  if (Test-Path $userConfigDir) {
    Remove-Item -Path $userConfigDir -Recurse -Force
    Write-Host "[OK] Purged user config directory: $userConfigDir" -ForegroundColor Green
  }
} else {
  Write-Host "[OK] Preserved user config directory: $userConfigDir (pass -PurgeConfig to remove)" -ForegroundColor Yellow
}

Write-Host "Uninstall complete." -ForegroundColor Green
