[CmdletBinding()]
param(
  [string]$BaseUrl = "",
  [string]$DefaultModel = "",
  [switch]$SkipGatewayCheck
)

$ErrorActionPreference = "Stop"

function Write-Utf8NoBom([string]$Path, [string]$Content) {
  $dir = Split-Path -Parent $Path
  if ($dir -and -not (Test-Path $dir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
  }
  $enc = [System.Text.UTF8Encoding]::new($false)
  [System.IO.File]::WriteAllText($Path, $Content, $enc)
}

Write-Host "=== agy-local-worker Installer ===" -ForegroundColor Cyan

# 1. Check Node.js >= 22
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  throw "Node.js not found in PATH. Please install Node.js >= 22.5 first."
}
$nodeVerRaw = (& node -v).Trim()
if ($nodeVerRaw -match '^v(\d+)\.(\d+)') {
  $major = [int]$Matches[1]
  if ($major -lt 22) {
    throw "Node.js $nodeVerRaw is too old. Node.js >= 22 is required."
  }
}
Write-Host "[OK] Node.js: $nodeVerRaw" -ForegroundColor Green

$repoRoot = Split-Path -Parent $PSScriptRoot
$pluginSrc = Join-Path $repoRoot "plugin"
$exampleCfg = Join-Path $repoRoot "config.example.json"

$userConfigDir = Join-Path $env:USERPROFILE ".gemini\config\agy-local-worker"
$userConfigPath = Join-Path $userConfigDir "config.json"
$pluginDest = Join-Path $env:USERPROFILE ".gemini\config\plugins\agy-local-worker"

# 2. Initialize user runtime config (preserve existing config!)
if (-not (Test-Path $userConfigDir)) {
  New-Item -ItemType Directory -Path $userConfigDir -Force | Out-Null
}
if (-not (Test-Path $userConfigPath)) {
  $cfgText = Get-Content -Path $exampleCfg -Raw -Encoding UTF8
  Write-Utf8NoBom -Path $userConfigPath -Content $cfgText
  Write-Host "[OK] Created initial config: $userConfigPath" -ForegroundColor Green
} else {
  Write-Host "[OK] Preserved existing config: $userConfigPath" -ForegroundColor Yellow
}

# Optional overrides via installer flags
if ($BaseUrl -or $DefaultModel) {
  $cfgObj = (Get-Content -Path $userConfigPath -Raw -Encoding UTF8).TrimStart([char]0xFEFF) | ConvertFrom-Json
  if ($BaseUrl) {
    $normUrl = $BaseUrl.Trim().TrimEnd('/')
    if ($normUrl -notmatch '^https?://') { $normUrl = "http://$normUrl" }
    $uri = [Uri]$normUrl
    if ([string]::IsNullOrEmpty($uri.AbsolutePath) -or $uri.AbsolutePath -eq '/') {
      $normUrl = "$($uri.Scheme)://$($uri.Authority)/v1"
    }
    $cfgObj.baseUrl = $normUrl
  }
  if ($DefaultModel) {
    $cfgObj.defaultModel = $DefaultModel.Trim()
  }
  Write-Utf8NoBom -Path $userConfigPath -Content (($cfgObj | ConvertTo-Json -Depth 10) + "`n")
  Write-Host "[OK] Updated config overrides in $userConfigPath" -ForegroundColor Green
}

# 3. Sync plugin directory in-place (Windows-safe when Antigravity sidecar holds directory CWD handle)
if (-not (Test-Path $pluginDest)) {
  New-Item -ItemType Directory -Path $pluginDest -Force | Out-Null
}
Get-ChildItem -Path $pluginSrc -Recurse -File | ForEach-Object {
  $relPath = $_.FullName.Substring($pluginSrc.Length).TrimStart('\', '/')
  $destFile = Join-Path $pluginDest $relPath
  $destParent = Split-Path -Parent $destFile
  if ($destParent -and -not (Test-Path $destParent)) {
    New-Item -ItemType Directory -Path $destParent -Force | Out-Null
  }
  Copy-Item -Path $_.FullName -Destination $destFile -Force
}

# 4. Generate installed mcp_config.json with forward-slash absolute paths
$serverEntry = (Join-Path $pluginDest "server\index.mjs").Replace('\', '/')
$cfgForward = $userConfigPath.Replace('\', '/')
$mcpConfigObj = [ordered]@{
  mcpServers = [ordered]@{
    "local-worker" = [ordered]@{
      command = "node"
      args = @($serverEntry)
      env = [ordered]@{
        AGY_LOCAL_WORKER_CONFIG = $cfgForward
      }
      tools = [ordered]@{
        delegate_coding_task   = [ordered]@{ eager = $true }
        delegate_batch_tasks   = [ordered]@{ eager = $true }
        local_model_ask        = [ordered]@{ eager = $true }
        list_local_models      = [ordered]@{ eager = $true }
        configure_local_worker = [ordered]@{ eager = $true }
      }
    }
  }
}
$mcpConfigPath = Join-Path $pluginDest "mcp_config.json"
Write-Utf8NoBom -Path $mcpConfigPath -Content (($mcpConfigObj | ConvertTo-Json -Depth 10) + "`n")
Write-Host "[OK] Installed plugin to: $pluginDest" -ForegroundColor Green
Write-Host "[OK] Wrote MCP config:    $mcpConfigPath" -ForegroundColor Green

# 5. Built-in MCP Stdio handshake verification (zero stdout noise)
Write-Host "[..] Verifying MCP Stdio handshake..." -ForegroundColor Cyan
$checkScript = @"
import { spawn } from 'node:child_process';
const child = spawn(process.execPath, [process.argv[1]], {
  env: { ...process.env, AGY_LOCAL_WORKER_CONFIG: process.argv[2] },
  stdio: ['pipe', 'pipe', 'pipe'],
});
let stdout = '';
let stderr = '';
child.stdout.on('data', d => stdout += d.toString('utf8'));
child.stderr.on('data', d => stderr += d.toString('utf8'));
const reqs = [
  { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'installer', version: '1.0' } } },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
];
for (const r of reqs) child.stdin.write(JSON.stringify(r) + '\n');
child.stdin.end();
child.on('close', () => {
  const lines = stdout.split(/\r?\n/).filter(Boolean);
  if (lines.length !== 2) {
    console.error('Expected 2 JSON-RPC responses on stdout, got ' + lines.length + '. Raw stdout: ' + stdout);
    process.exit(1);
  }
  const initResp = JSON.parse(lines[0]);
  const listResp = JSON.parse(lines[1]);
  const tools = (listResp?.result?.tools || []).map(t => t.name);
  if (!initResp?.result?.serverInfo?.name || tools.length < 5) {
    console.error('Unexpected handshake response: ' + stdout);
    process.exit(1);
  }
  console.log('HANDSHAKE_OK:' + tools.join(','));
});
"@
$handshakeOut = & node --input-type=module -e $checkScript $serverEntry $cfgForward
if ($LASTEXITCODE -ne 0 -or ($handshakeOut -notmatch '^HANDSHAKE_OK:')) {
  throw "MCP Stdio handshake verification failed: $handshakeOut"
}
$toolNames = ($handshakeOut -replace '^HANDSHAKE_OK:', '').Trim()
Write-Host "[OK] MCP handshake passed! Tools: $toolNames" -ForegroundColor Green

# 6. Check configured local gateway connectivity
if (-not $SkipGatewayCheck) {
  $activeCfg = (Get-Content -Path $userConfigPath -Raw -Encoding UTF8).TrimStart([char]0xFEFF) | ConvertFrom-Json
  $modelsUrl = "$($activeCfg.baseUrl.TrimEnd('/'))/models"
  Write-Host "[..] Checking local gateway: $modelsUrl" -ForegroundColor Cyan
  try {
    $headers = @{}
    if ($activeCfg.apiKey) { $headers["Authorization"] = "Bearer $($activeCfg.apiKey)" }
    $resp = Invoke-RestMethod -Uri $modelsUrl -Headers $headers -TimeoutSec 5
    $models = @($resp.data | ForEach-Object { $_.id })
    Write-Host "[OK] Gateway reachable! Found $($models.Count) models." -ForegroundColor Green
    if ($models -contains $activeCfg.defaultModel) {
      Write-Host "[OK] Default worker model ready: $($activeCfg.defaultModel)" -ForegroundColor Green
    } else {
      Write-Host "[WARN] Configured defaultModel '$($activeCfg.defaultModel)' not found in gateway list." -ForegroundColor Yellow
      Write-Host "       Available models: $($models -join ', ')" -ForegroundColor Yellow
      Write-Host "       Run scripts\configure.ps1 or open the Local Worker side panel to pick a model." -ForegroundColor Yellow
    }
  } catch {
    Write-Host "[WARN] Gateway $modelsUrl is currently unreachable: $($_.Exception.Message)" -ForegroundColor Yellow
    Write-Host "       You can configure another URL/port anytime via scripts\configure.ps1, the side panel, or MCP tool configure_local_worker." -ForegroundColor Yellow
  }
}

Write-Host ""
Write-Host "=== Installation Complete ===" -ForegroundColor Green
Write-Host "1. Antigravity Desktop: Open Customizations -> Installed and confirm 'agy-local-worker' is enabled."
Write-Host "2. Sidebar UI Panel:    Click 'Local Worker' in the side pane '+' menu to edit URL/port & pick models."
Write-Host "3. Antigravity CLI:     Run 'agy plugin list' / 'agy mcp list' to verify 'local-worker' tools."
Write-Host "4. Terminal Wizard:     Run 'powershell -ExecutionPolicy Bypass -File scripts\configure.ps1' to switch URL/model anytime."
