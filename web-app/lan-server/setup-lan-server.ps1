<#
.SYNOPSIS
  Configures this Windows PC as a native LAN server (Node.js + PostgreSQL, no Docker)
  for the Contract Manager web app.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\setup-lan-server.ps1
  powershell -ExecutionPolicy Bypass -File .\setup-lan-server.ps1 -Port 80 -InstallAutoStart
#>
param(
  [int]$Port = 8000,
  [string]$DbName = 'contracts',
  [string]$DbUser = 'contracts_user',
  [string]$DbPassword = '',
  [string]$PgHost = '127.0.0.1',
  [int]$PgPort = 5432,
  [string]$PgAdminUser = 'postgres',
  [string]$FirewallProfile = 'Private,Domain',
  [switch]$SkipDbCreate,
  [switch]$SkipBuild,
  [switch]$InstallAutoStart
)

$ErrorActionPreference = 'Stop'

function Test-IsAdmin {
  $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function New-RandomHex([int]$ByteLength = 32) {
  $bytes = New-Object byte[] $ByteLength
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $rng.GetBytes($bytes)
  } finally {
    $rng.Dispose()
  }
  return ([BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant())
}

function Read-PlainPassword([string]$Prompt) {
  $sec = Read-Host -Prompt $Prompt -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

function Find-PostgresTool([string]$ToolName) {
  $cmd = Get-Command $ToolName -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }

  $candidates = Get-ChildItem -Path 'C:\Program Files\PostgreSQL\*\bin' -Filter $ToolName -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending
  if ($candidates -and $candidates.Count -gt 0) {
    return $candidates[0].FullName
  }
  return $null
}

function Get-LanIps {
  $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object {
      $_.InterfaceAlias -notlike '*Loopback*' -and
      $_.IPAddress -notlike '169.254.*' -and
      $_.IPAddress -ne '127.0.0.1'
    } |
    Select-Object -ExpandProperty IPAddress
  return @($ips)
}

if ($DbName -notmatch '^[a-zA-Z_][a-zA-Z0-9_]*$') {
  throw "Invalid DbName '$DbName'. Use only letters, numbers, and underscores."
}
if ($DbUser -notmatch '^[a-zA-Z_][a-zA-Z0-9_]*$') {
  throw "Invalid DbUser '$DbUser'. Use only letters, numbers, and underscores."
}

$WebAppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$BackendDir = Join-Path $WebAppDir 'backend'
$FrontendDir = Join-Path $WebAppDir 'frontend'
$EnvPath = Join-Path $BackendDir '.env'
$IsAdmin = Test-IsAdmin

Write-Host ''
Write-Host '======================================================' -ForegroundColor Cyan
Write-Host '  Contract Manager - Windows LAN Server Setup (PG)    ' -ForegroundColor Cyan
Write-Host '======================================================' -ForegroundColor Cyan
Write-Host "Web App Path : $WebAppDir"
Write-Host "Server Port  : $Port"
Write-Host "Administrator: $IsAdmin"
Write-Host ''

# 1. Verify Node.js 22+
$nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  throw 'Node.js is not installed or not in PATH. Install Node.js 22 LTS from https://nodejs.org/'
}
$nodeVersion = (& $nodeCmd.Source -v).Trim()
Write-Host "[OK] Node.js found: $nodeVersion ($($nodeCmd.Source))" -ForegroundColor Green

# 2. Verify PostgreSQL service & psql
$pgService = Get-Service | Where-Object { $_.Name -like 'postgresql*' } | Select-Object -First 1
if ($pgService) {
  Write-Host "[OK] PostgreSQL service found: $($pgService.Name) ($($pgService.Status))" -ForegroundColor Green
  if ($pgService.Status -ne 'Running') {
    if ($IsAdmin) {
      Write-Host "Starting $($pgService.Name)..." -ForegroundColor Yellow
      Start-Service -Name $pgService.Name
    } else {
      throw "PostgreSQL service '$($pgService.Name)' is stopped. Start it as Administrator and re-run."
    }
  }
} else {
  Write-Host '[WARN] No local postgresql* Windows service detected. Proceeding with configured PgHost.' -ForegroundColor Yellow
}

$psqlPath = Find-PostgresTool 'psql.exe'
if (-not $psqlPath -and -not $SkipDbCreate) {
  throw 'psql.exe not found. Install PostgreSQL (16 or 18) or pass -SkipDbCreate if your database is already created.'
}
if ($psqlPath) {
  Write-Host "[OK] psql found: $psqlPath" -ForegroundColor Green
}

# 3. Database & user creation
if ([string]::IsNullOrWhiteSpace($DbPassword)) {
  if ($SkipDbCreate) {
    $DbPassword = Read-PlainPassword "Enter existing PostgreSQL password for user '$DbUser'"
  } else {
    $DbPassword = New-RandomHex 16
    Write-Host "[INFO] Auto-generated strong password for PostgreSQL user '$DbUser'." -ForegroundColor Gray
  }
}

if (-not $SkipDbCreate) {
  Write-Host ''
  Write-Host "Configuring PostgreSQL database '$DbName' and user '$DbUser'..." -ForegroundColor Cyan
  $pgAdminPass = Read-PlainPassword "Enter PostgreSQL superuser ('$PgAdminUser') password"

  $prevPgPass = $env:PGPASSWORD
  $env:PGPASSWORD = $pgAdminPass
  try {
    $escapedPwd = $DbPassword.Replace("'", "''")

    $roleExists = (& $psqlPath -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname = '$DbUser'").Trim()
    if ($LASTEXITCODE -ne 0) {
      throw "Failed to connect to PostgreSQL as '$PgAdminUser'. Check the password and PostgreSQL service."
    }

    if ($roleExists -eq '1') {
      Write-Host "  Updating password for existing role '$DbUser'..."
      & $psqlPath -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -v ON_ERROR_STOP=1 -c "ALTER ROLE `"$DbUser`" WITH LOGIN PASSWORD '$escapedPwd';" | Out-Null
    } else {
      Write-Host "  Creating role '$DbUser'..."
      & $psqlPath -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -v ON_ERROR_STOP=1 -c "CREATE ROLE `"$DbUser`" LOGIN PASSWORD '$escapedPwd';" | Out-Null
    }
    if ($LASTEXITCODE -ne 0) { throw "Failed to create/update role '$DbUser'." }

    $dbExists = (& $psqlPath -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$DbName'").Trim()
    if ($dbExists -ne '1') {
      Write-Host "  Creating database '$DbName'..."
      & $psqlPath -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE `"$DbName`" OWNER `"$DbUser`";" | Out-Null
      if ($LASTEXITCODE -ne 0) { throw "Failed to create database '$DbName'." }
    } else {
      Write-Host "  Database '$DbName' already exists. Ensuring ownership and privileges..."
      & $psqlPath -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -v ON_ERROR_STOP=1 -c "ALTER DATABASE `"$DbName`" OWNER TO `"$DbUser`";" | Out-Null
    }

    # PostgreSQL 15+ requires explicit schema permissions on public
    & $psqlPath -h $PgHost -p $PgPort -U $PgAdminUser -d $DbName -v ON_ERROR_STOP=1 -c "GRANT ALL ON SCHEMA public TO `"$DbUser`"; ALTER SCHEMA public OWNER TO `"$DbUser`";" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Failed to grant public schema permissions on '$DbName'." }
  } finally {
    $env:PGPASSWORD = $prevPgPass
  }

  # Verify app user connection
  $prevPgPass = $env:PGPASSWORD
  $env:PGPASSWORD = $DbPassword
  try {
    $check = (& $psqlPath -h $PgHost -p $PgPort -U $DbUser -d $DbName -tAc "SELECT 'connected'").Trim()
    if ($LASTEXITCODE -ne 0 -or $check -ne 'connected') {
      throw "Verification failed: could not connect to '$DbName' as '$DbUser'."
    }
    Write-Host "[OK] Verified PostgreSQL connection as '$DbUser' -> '$DbName'." -ForegroundColor Green
  } finally {
    $env:PGPASSWORD = $prevPgPass
  }
}

# 4. Write web-app\backend\.env
$encodedPwd = [System.Uri]::EscapeDataString($DbPassword)
$databaseUrl = "postgres://${DbUser}:${encodedPwd}@${PgHost}:${PgPort}/${DbName}"
$jwtSecret = New-RandomHex 32
$dataDir = Join-Path $BackendDir 'data'

$lanIps = Get-LanIps
$portSuffix = if ($Port -eq 80) { '' } else { ":$Port" }
$corsOrigins = @("http://localhost$portSuffix")
foreach ($ip in $lanIps) {
  $corsOrigins += "http://$ip$portSuffix"
}
$corsOriginStr = ($corsOrigins -join ',')

if (Test-Path $EnvPath) {
  $backupEnv = "$EnvPath.bak.$(Get-Date -Format 'yyyyMMdd_HHmmss')"
  Copy-Item -Path $EnvPath -Destination $backupEnv -Force
  Write-Host "[INFO] Backed up existing .env to $backupEnv" -ForegroundColor Gray
}

$envLines = @(
  '# Generated by setup-lan-server.ps1 (Native Windows LAN Server + PostgreSQL)',
  'HOST=0.0.0.0',
  "PORT=$Port",
  "DATA_DIR=$dataDir",
  "DATABASE_URL=$databaseUrl",
  "JWT_SECRET=$jwtSecret",
  'COOKIE_SECURE=false',
  "CORS_ORIGIN=$corsOriginStr"
)
Set-Content -Path $EnvPath -Value ($envLines -join "`r`n") -Encoding UTF8
Write-Host "[OK] Wrote configuration to $EnvPath" -ForegroundColor Green

# 5. Build frontend and backend
if (-not $SkipBuild) {
  Write-Host ''
  Write-Host 'Building frontend and backend...' -ForegroundColor Cyan

  Push-Location $FrontendDir
  try {
    if (-not (Test-Path (Join-Path $FrontendDir 'node_modules'))) {
      npm ci
      if ($LASTEXITCODE -ne 0) { throw 'Frontend npm ci failed.' }
    }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
  } finally {
    Pop-Location
  }

  Push-Location $BackendDir
  try {
    if (-not (Test-Path (Join-Path $BackendDir 'node_modules'))) {
      npm ci
      if ($LASTEXITCODE -ne 0) { throw 'Backend npm ci failed.' }
    }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Backend build failed.' }
  } finally {
    Pop-Location
  }
  Write-Host '[OK] Frontend and backend built successfully.' -ForegroundColor Green
}

# 6. Windows Firewall rule
$ruleName = "Contract Manager LAN Server (TCP $Port)"
Write-Host ''
if ($IsAdmin) {
  $existingRule = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
  if ($existingRule) {
    Remove-NetFirewallRule -DisplayName $ruleName
  }
  $profiles = $FirewallProfile.Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ }
  New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port -Profile $profiles | Out-Null
  Write-Host "[OK] Windows Firewall rule enabled: $ruleName (Profiles: $($profiles -join ', '))" -ForegroundColor Green
} else {
  Write-Host '[ACTION REQUIRED] Run PowerShell as Administrator to open Windows Firewall:' -ForegroundColor Yellow
  Write-Host "  New-NetFirewallRule -DisplayName `"$ruleName`" -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port -Profile Private,Domain" -ForegroundColor White
}

# 7. Auto-start background Windows Scheduled Task
$taskName = 'ContractManagerLANServer'
$shouldInstallTask = $InstallAutoStart.IsPresent
if (-not $shouldInstallTask -and $IsAdmin) {
  $ans = Read-Host 'Install background auto-start on Windows boot (Scheduled Task)? [Y/n]'
  if ([string]::IsNullOrWhiteSpace($ans) -or $ans -match '^[Yy]') {
    $shouldInstallTask = $true
  }
}

if ($shouldInstallTask) {
  if (-not $IsAdmin) {
    Write-Host '[WARN] Skipping auto-start task: Administrator privileges are required. Re-run in an Admin PowerShell with -InstallAutoStart.' -ForegroundColor Yellow
  } else {
    $runnerScript = Join-Path $PSScriptRoot 'run-server-service.ps1'
    $existingTask = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($existingTask) {
      Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
      Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    }

    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runnerScript`"" -WorkingDirectory $BackendDir
    $trigger = New-ScheduledTaskTrigger -AtStartup
    $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet `
      -AllowStartIfOnBatteries `
      -DontStopIfGoingOnBatteries `
      -ExecutionTimeLimit (New-TimeSpan -Seconds 0) `
      -RestartCount 3 `
      -RestartInterval (New-TimeSpan -Minutes 1)

    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Contract Manager Web App LAN Server (Node.js + PostgreSQL)' | Out-Null
    Start-ScheduledTask -TaskName $taskName
    Write-Host "[OK] Installed and started Windows Startup Task '$taskName'." -ForegroundColor Green

    # Verify health endpoint
    Write-Host 'Waiting for server health check...' -ForegroundColor Gray
    $healthy = $false
    for ($i = 0; $i -lt 10; $i++) {
      Start-Sleep -Seconds 2
      try {
        $resp = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 3
        if ($resp.ok -eq $true) {
          Write-Host "[OK] Server is LIVE! Health response: dialect=$($resp.dialect), ok=$($resp.ok)" -ForegroundColor Green
          $healthy = $true
          break
        }
      } catch {
        # keep waiting
      }
    }
    if (-not $healthy) {
      Write-Host "[WARN] Server did not respond yet. Check log: $(Join-Path $dataDir 'server.log')" -ForegroundColor Yellow
    }
  }
}

Write-Host ''
Write-Host '======================================================' -ForegroundColor Cyan
Write-Host '  Setup Complete! Open from any PC on your network:   ' -ForegroundColor Cyan
Write-Host '======================================================' -ForegroundColor Cyan
Write-Host "  On this PC : http://localhost$portSuffix" -ForegroundColor White
foreach ($ip in $lanIps) {
  Write-Host "  LAN URL    : http://$ip$portSuffix" -ForegroundColor Green
}
Write-Host "  Hostname   : http://$($env:COMPUTERNAME)$portSuffix" -ForegroundColor White
Write-Host ''
Write-Host 'Tip: Give this PC a static IP (or router DHCP reservation) so the LAN URL never changes.' -ForegroundColor Gray
if (-not $shouldInstallTask) {
  Write-Host "To run manually right now, double-click: $(Join-Path $PSScriptRoot 'start-lan-server.bat')" -ForegroundColor Gray
}
Write-Host ''
