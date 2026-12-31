# Internal launcher used by the Windows Scheduled Task to capture stdout/stderr to server.log
$ErrorActionPreference = 'Continue'

$BackendDir = Resolve-Path (Join-Path $PSScriptRoot '..\backend')
$DataDir = Join-Path $BackendDir 'data'
if (-not (Test-Path $DataDir)) {
  New-Item -ItemType Directory -Path $DataDir -Force | Out-Null
}

$LogFile = Join-Path $DataDir 'server.log'
$OldLogFile = Join-Path $DataDir 'server.log.old'

# Rotate log if > 5 MB
if ((Test-Path $LogFile) -and ((Get-Item $LogFile).Length -gt 5MB)) {
  Move-Item -Path $LogFile -Destination $OldLogFile -Force
}

$NodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $NodeCmd) {
  $FallbackNode = 'C:\Program Files\nodejs\node.exe'
  if (Test-Path $FallbackNode) {
    $NodePath = $FallbackNode
  } else {
    Add-Content -Path $LogFile -Value "[$(Get-Date -Format o)] ERROR: node.exe not found."
    exit 1
  }
} else {
  $NodePath = $NodeCmd.Source
}

# Wait briefly for PostgreSQL service on cold boot (up to 45 seconds)
$pgSvc = Get-Service | Where-Object { $_.Name -like 'postgresql*' } | Select-Object -First 1
if ($pgSvc) {
  for ($i = 0; $i -lt 15; $i++) {
    $pgSvc.Refresh()
    if ($pgSvc.Status -eq 'Running') { break }
    Start-Sleep -Seconds 3
  }
}

Set-Location $BackendDir
Add-Content -Path $LogFile -Value "[$(Get-Date -Format o)] Starting Contract Manager LAN Server..."
& $NodePath (Join-Path $BackendDir 'dist\index.js') *>> $LogFile
exit $LASTEXITCODE
