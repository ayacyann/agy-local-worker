[CmdletBinding()]
param(
  [string]$BaseUrl = "",
  [string]$ApiKey = "",
  [string]$Model = "",
  [string]$ReasoningEffort = "",
  [switch]$ListModels
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$configMjs = Join-Path $repoRoot "plugin\server\config.mjs"
$clientMjs = Join-Path $repoRoot "plugin\server\llm_client.mjs"
$cfgPath = Join-Path $env:USERPROFILE ".gemini\config\agy-local-worker\config.json"

function Invoke-NodeJson([string]$Script, [string[]]$ArgsList) {
  $out = & node --input-type=module -e $Script @ArgsList
  if ($LASTEXITCODE -ne 0) {
    throw "Node helper failed: $out"
  }
  return ($out -join "`n") | ConvertFrom-Json
}

# Read current config
$current = Invoke-NodeJson @"
import { pathToFileURL } from 'node:url';
const { loadConfig, getConfigPath } = await import(pathToFileURL(process.argv[1]).href);
const cfg = loadConfig(process.argv[2]);
console.log(JSON.stringify({ path: getConfigPath(process.argv[2]), cfg }));
"@ @($configMjs, $cfgPath)

Write-Host "=== agy-local-worker Configuration Wizard ===" -ForegroundColor Cyan
Write-Host "Config file:   $($current.path)"
Write-Host "Current URL:   $($current.cfg.baseUrl)"
Write-Host "Current Model: $($current.cfg.defaultModel)"
Write-Host "Reasoning:     $($current.cfg.defaultReasoningEffort)"
Write-Host ""

$targetUrl = $BaseUrl
if (-not $targetUrl -and -not $ListModels -and -not $Model -and -not $ReasoningEffort) {
  $inputUrl = Read-Host "Enter gateway URL/port (press Enter to keep '$($current.cfg.baseUrl)')"
  $targetUrl = if ($inputUrl.Trim()) { $inputUrl.Trim() } else { $current.cfg.baseUrl }
} elseif (-not $targetUrl) {
  $targetUrl = $current.cfg.baseUrl
}

$targetKey = if ($PSBoundParameters.ContainsKey('ApiKey')) { $ApiKey } else { $current.cfg.apiKey }

# Pull models from target URL
Write-Host "[..] Pulling models from $targetUrl ..." -ForegroundColor Cyan
$pulled = Invoke-NodeJson @"
import { pathToFileURL } from 'node:url';
const { listModels } = await import(pathToFileURL(process.argv[1]).href);
const res = await listModels({ baseUrl: process.argv[2], apiKey: process.argv[3], timeoutMs: 15000 });
console.log(JSON.stringify(res));
"@ @($clientMjs, $targetUrl, $targetKey)

$models = @($pulled.models)
Write-Host "[OK] Normalized URL: $($pulled.baseUrl) ($($models.Count) models)" -ForegroundColor Green
for ($i = 0; $i -lt $models.Count; $i++) {
  $m = $models[$i]
  $mark = if ($m.id -eq $current.cfg.defaultModel) { " *ACTIVE*" } else { "" }
  $ctx = if ($m.context_window) { " | ctx=$([math]::Round($m.context_window / 1000))K" } else { "" }
  $tools = if ($m.tool_call) { " | tools" } else { "" }
  $r = if ($m.reasoning_levels -and $m.reasoning_levels.Count -gt 0) { " | reasoning=$($m.reasoning_levels -join '/')" } else { "" }
  Write-Host ("  [{0}] {1}{2}{3}{4}{5}" -f ($i + 1), $m.id, $ctx, $tools, $r, $mark)
}

if ($ListModels) {
  exit 0
}

$selectedModel = $Model
if (-not $selectedModel -and $models.Count -gt 0) {
  Write-Host ""
  $pick = Read-Host "Pick model number [1-$($models.Count)] or type model ID (Enter to keep '$($current.cfg.defaultModel)')"
  if ($pick.Trim()) {
    $num = 0
    if ([int]::TryParse($pick.Trim(), [ref]$num) -and $num -ge 1 -and $num -le $models.Count) {
      $selectedModel = $models[$num - 1].id
    } else {
      $selectedModel = $pick.Trim()
    }
  } else {
    $selectedModel = $current.cfg.defaultModel
  }
} elseif (-not $selectedModel) {
  $selectedModel = $current.cfg.defaultModel
}

$selectedEffort = $ReasoningEffort
if (-not $selectedEffort -and -not $BaseUrl -and -not $Model) {
  $effInput = Read-Host "Default reasoning effort (none/low/medium/high/max, Enter to keep '$($current.cfg.defaultReasoningEffort)')"
  $selectedEffort = if ($effInput.Trim()) { $effInput.Trim() } else { $current.cfg.defaultReasoningEffort }
} elseif (-not $selectedEffort) {
  $selectedEffort = $current.cfg.defaultReasoningEffort
}

$patchJson = @{
  baseUrl = $pulled.baseUrl
  defaultModel = $selectedModel
  defaultReasoningEffort = $selectedEffort
}
if ($PSBoundParameters.ContainsKey('ApiKey')) {
  $patchJson.apiKey = $ApiKey
}
$patchStr = $patchJson | ConvertTo-Json -Compress

$saved = Invoke-NodeJson @"
import { pathToFileURL } from 'node:url';
const { updateConfig, sanitizeConfigForDisplay } = await import(pathToFileURL(process.argv[1]).href);
const updated = updateConfig(JSON.parse(process.argv[3]), process.argv[2]);
console.log(JSON.stringify(sanitizeConfigForDisplay(updated)));
"@ @($configMjs, $cfgPath, $patchStr)

Write-Host ""
Write-Host "[OK] Saved! Changes hot-reload immediately without restarting Antigravity." -ForegroundColor Green
Write-Host "     baseUrl:      $($saved.baseUrl)"
Write-Host "     defaultModel: $($saved.defaultModel)"
Write-Host "     reasoning:    $($saved.defaultReasoningEffort)"
