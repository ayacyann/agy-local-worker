[CmdletBinding()]
param()

$ErrorActionPreference = "Continue"
$failures = 0

function Pass([string]$Msg) { Write-Host "[PASS] $Msg" -ForegroundColor Green }
function Warn([string]$Msg) { Write-Host "[WARN] $Msg" -ForegroundColor Yellow }
function Fail([string]$Msg) { Write-Host "[FAIL] $Msg" -ForegroundColor Red; $script:failures++ }

Write-Host "=== agy-local-worker Doctor ===" -ForegroundColor Cyan

# 1. Node.js check
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Fail "Node.js not found in PATH."
} else {
  $ver = (& node -v).Trim()
  if ($ver -match '^v(\d+)' -and [int]$Matches[1] -ge 22) {
    Pass "Node.js version: $ver"
  } else {
    Fail "Node.js $ver < v22.0.0"
  }
}

# 2. User config check
$cfgPath = Join-Path $env:USERPROFILE ".gemini\config\agy-local-worker\config.json"
$cfgObj = $null
if (Test-Path $cfgPath) {
  try {
    $cfgObj = (Get-Content -Path $cfgPath -Raw -Encoding UTF8).TrimStart([char]0xFEFF) | ConvertFrom-Json
    Pass "Config loaded: $cfgPath"
    Write-Host "       baseUrl:      $($cfgObj.baseUrl)"
    Write-Host "       defaultModel: $($cfgObj.defaultModel)"
    if ($cfgObj.roleModels) {
      Write-Host "       roleModels:   coding=$($cfgObj.roleModels.coding) batch=$($cfgObj.roleModels.batch) ask=$($cfgObj.roleModels.ask)"
    }
  } catch {
    Fail "Invalid JSON in ${cfgPath}: $($_.Exception.Message)"
  }
} else {
  Fail "Missing user config: $cfgPath (run scripts\install.ps1)"
}

# 3. Installed plugin files check
$pluginDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\agy-local-worker"
$requiredFiles = @(
  "plugin.json",
  "mcp_config.json",
  "rules\AGENTS.md",
  "skills\local-worker-dispatch\SKILL.md",
  "server\index.mjs",
  "sidecars\local_worker_ui\sidecar.json",
  "sidecars\local_worker_ui\server.mjs"
)
$missing = @()
foreach ($rel in $requiredFiles) {
  $full = Join-Path $pluginDir $rel
  if (-not (Test-Path $full)) { $missing += $rel }
}
if ($missing.Count -eq 0) {
  Pass "All required plugin files installed in $pluginDir"
} else {
  Fail "Missing installed plugin files: $($missing -join ', ')"
}

# 4. Gateway /v1/models check
if ($cfgObj -and $cfgObj.baseUrl) {
  $modelsUrl = "$($cfgObj.baseUrl.TrimEnd('/'))/models"
  try {
    $headers = @{}
    if ($cfgObj.apiKey) { $headers["Authorization"] = "Bearer $($cfgObj.apiKey)" }
    $resp = Invoke-RestMethod -Uri $modelsUrl -Headers $headers -TimeoutSec 6
    $ids = @($resp.data | ForEach-Object { $_.id })
    Pass "Gateway reachable ($modelsUrl): $($ids.Count) models"
    if ($ids -contains $cfgObj.defaultModel) {
      Pass "Active defaultModel '$($cfgObj.defaultModel)' is available on gateway."
    } else {
      Warn "Active defaultModel '$($cfgObj.defaultModel)' not listed on gateway. Available: $($ids -join ', ')"
    }
  } catch {
    Fail "Cannot reach gateway ${modelsUrl}: $($_.Exception.Message)"
  }
}

# 5. Live MCP Stdio handshake check
$serverEntry = Join-Path $pluginDir "server\index.mjs"
if ((Test-Path $serverEntry) -and $nodeCmd) {
  $probeScript = @"
import { spawn } from 'node:child_process';
const child = spawn(process.execPath, [process.argv[1]], {
  env: { ...process.env, AGY_LOCAL_WORKER_CONFIG: process.argv[2] },
  stdio: ['pipe', 'pipe', 'pipe'],
});
let stdout = '';
child.stdout.on('data', d => stdout += d.toString('utf8'));
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'doctor', version: '1.0' } } }) + '\n');
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping', params: {} }) + '\n');
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} }) + '\n');
child.stdin.end();
child.on('close', () => {
  const lines = stdout.split(/\r?\n/).filter(Boolean);
  if (lines.length !== 3) { console.error('BAD_LINE_COUNT:' + lines.length); process.exit(1); }
  const r1 = JSON.parse(lines[0]);
  const r2 = JSON.parse(lines[1]);
  const r3 = JSON.parse(lines[2]);
  const names = (r3?.result?.tools || []).map(t => t.name);
  if (!r1?.result?.serverInfo || r2?.result === undefined || names.length < 5) { process.exit(1); }
  console.log('OK:' + names.join(','));
});
"@
  $out = & node --input-type=module -e $probeScript $serverEntry $cfgPath
  if ($LASTEXITCODE -eq 0 -and $out -match '^OK:') {
    Pass "MCP Stdio handshake clean (zero stdout pollution). Tools: $($out -replace '^OK:', '')"
  } else {
    Fail "MCP Stdio handshake failed: $out"
  }
}

Write-Host ""
if ($failures -eq 0) {
  Write-Host "Doctor finished: ALL CHECKS PASSED." -ForegroundColor Green
  exit 0
} else {
  Write-Host "Doctor finished with $failures failure(s)." -ForegroundColor Red
  exit 1
}
