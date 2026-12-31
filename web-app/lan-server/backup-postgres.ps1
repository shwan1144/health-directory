<#
.SYNOPSIS
  Creates a timestamped PostgreSQL dump (.dump) and copies backend data files (templates, assets, fonts)
  using DATABASE_URL from web-app\backend\.env.
#>
param(
  [string]$BackupDir = ''
)

$ErrorActionPreference = 'Stop'

$WebAppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$BackendDir = Join-Path $WebAppDir 'backend'
$EnvPath = Join-Path $BackendDir '.env'

if (-not (Test-Path $EnvPath)) {
  throw "Missing $EnvPath. Run setup-lan-server.ps1 first."
}

$envMap = @{}
foreach ($rawLine in (Get-Content -Path $EnvPath)) {
  $line = $rawLine.Trim()
  if (-not $line -or $line.StartsWith('#')) { continue }
  $eq = $line.IndexOf('=')
  if ($eq -le 0) { continue }
  $k = $line.Substring(0, $eq).Trim()
  $v = $line.Substring($eq + 1).Trim().Trim('"').Trim("'")
  $envMap[$k] = $v
}

$dbUrl = $envMap['DATABASE_URL']
if ([string]::IsNullOrWhiteSpace($dbUrl)) {
  throw 'DATABASE_URL is not set in web-app\backend\.env'
}

$pgDump = Get-Command pg_dump.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
if (-not $pgDump) {
  $found = Get-ChildItem -Path 'C:\Program Files\PostgreSQL\*\bin' -Filter 'pg_dump.exe' -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending | Select-Object -First 1
  if ($found) { $pgDump = $found.FullName }
}
if (-not $pgDump) {
  throw 'pg_dump.exe not found. Ensure PostgreSQL is installed.'
}

if ([string]::IsNullOrWhiteSpace($BackupDir)) {
  $BackupDir = Join-Path $WebAppDir 'backups'
}
$stamp = Get-Date -Format 'yyyy-MM-dd_HH-mm-ss'
$destFolder = Join-Path $BackupDir "lan_backup_$stamp"
New-Item -ItemType Directory -Path $destFolder -Force | Out-Null

$dumpFile = Join-Path $destFolder 'database.dump'
Write-Host "Backing up PostgreSQL database to $dumpFile..." -ForegroundColor Cyan
& $pgDump --format=custom --file="$dumpFile" "$dbUrl"
if ($LASTEXITCODE -ne 0) {
  throw 'pg_dump failed.'
}

$dataDir = if ($envMap['DATA_DIR']) { $envMap['DATA_DIR'] } else { Join-Path $BackendDir 'data' }
foreach ($sub in @('templates', 'assets', 'fonts', 'archive')) {
  $src = Join-Path $dataDir $sub
  if (Test-Path $src) {
    Copy-Item -Path $src -Destination (Join-Path $destFolder $sub) -Recurse -Force
  }
}

Write-Host "[OK] Backup created at: $destFolder" -ForegroundColor Green
