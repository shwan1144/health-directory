<#
.SYNOPSIS
  Builds the single-file offline Windows LAN Server installer:
  ContractManagerServer_Setup.exe
  Includes bundled Node.js 22, Portable PostgreSQL 18, built React + Express app,
  bilingual (EN / Kurdish Sorani) Server Control Panel (with System Tray, LAN Status,
  QR Code, Guardrails, Backup/Restore, Logs), and Uninstaller.
#>
param(
  [switch]$SkipWebBuild,
  [switch]$KeepStage
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$InstallerDir = $PSScriptRoot
$WebAppDir    = Split-Path -Parent $InstallerDir
$ProjectRoot  = Split-Path -Parent $WebAppDir
$BackendDir   = Join-Path $WebAppDir 'backend'
$FrontendDir  = Join-Path $WebAppDir 'frontend'
$StageDir     = Join-Path $InstallerDir 'stage'
$PayloadZip   = Join-Path $InstallerDir 'payload.zip'
$OutExe       = Join-Path $ProjectRoot 'ContractManagerServer_Setup.exe'
$IconPath     = Join-Path $ProjectRoot 'windows\runner\resources\app_icon.ico'
$ManifestPath = Join-Path $InstallerDir 'admin.manifest'
$CscExe       = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'

Write-Host '=== 1. Checking prerequisites ===' -ForegroundColor Cyan
if (-not (Test-Path $CscExe)) { throw "csc.exe not found at $CscExe" }
if (-not (Test-Path $ManifestPath)) { throw "Manifest not found at $ManifestPath" }

$NodeExe = (Get-Command node.exe -ErrorAction Stop).Source
Write-Host "Node.js    : $NodeExe ($(& $NodeExe -v))"

$PgRoot = Get-ChildItem 'C:\Program Files\PostgreSQL' -Directory -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending | Select-Object -First 1
if (-not $PgRoot -or -not (Test-Path (Join-Path $PgRoot.FullName 'bin\postgres.exe'))) {
  throw 'PostgreSQL installation not found under C:\Program Files\PostgreSQL\*'
}
Write-Host "PostgreSQL : $($PgRoot.FullName)"

# Locate VC++ x64 CRT DLLs for zero-prerequisite bundling
$CrtDir = $null
$CrtCandidates = Get-ChildItem 'C:\Program Files (x86)\Microsoft Visual Studio' -Recurse -Directory -Filter 'Microsoft.VC143.CRT' -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -match '\\x64\\' } | Sort-Object FullName -Descending
if ($CrtCandidates -and $CrtCandidates.Count -gt 0) {
  $CrtDir = $CrtCandidates[0].FullName
  Write-Host "VC++ CRT   : $CrtDir"
} elseif (Test-Path 'C:\Windows\System32\vcruntime140.dll') {
  $CrtDir = 'C:\Windows\System32'
  Write-Host "VC++ CRT   : $CrtDir (System32 fallback)"
}

if (-not $SkipWebBuild) {
  Write-Host ''
  Write-Host '=== 2. Building Frontend & Backend ===' -ForegroundColor Cyan
  Push-Location $FrontendDir
  try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
  } finally { Pop-Location }

  Push-Location $BackendDir
  try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Backend build failed.' }
  } finally { Pop-Location }
}

Write-Host ''
Write-Host '=== 3. Staging runtime & application files ===' -ForegroundColor Cyan
if (Test-Path $StageDir) { Remove-Item $StageDir -Recurse -Force }

$StageBackend  = Join-Path $StageDir 'app\backend'
$StageFrontend = Join-Path $StageDir 'app\frontend\dist'
$StageNode     = Join-Path $StageDir 'runtime\node'
$StagePgBin    = Join-Path $StageDir 'runtime\postgres\bin'
$StagePgLib    = Join-Path $StageDir 'runtime\postgres\lib'
$StagePgShare  = Join-Path $StageDir 'runtime\postgres\share'

New-Item -ItemType Directory -Path $StageBackend, $StageFrontend, $StageNode, $StagePgBin, $StagePgLib, $StagePgShare -Force | Out-Null

# Stage frontend dist
Copy-Item (Join-Path $FrontendDir 'dist\*') -Destination $StageFrontend -Recurse -Force

# Stage backend dist + production-only node_modules
Copy-Item (Join-Path $BackendDir 'dist') -Destination (Join-Path $StageBackend 'dist') -Recurse -Force
Copy-Item (Join-Path $BackendDir 'package.json') -Destination $StageBackend -Force
if (Test-Path (Join-Path $BackendDir 'package-lock.json')) {
  Copy-Item (Join-Path $BackendDir 'package-lock.json') -Destination $StageBackend -Force
}
Write-Host 'Installing lean production node_modules into stage...'
Push-Location $StageBackend
try {
  npm ci --omit=dev --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'npm ci --omit=dev failed.' }
} finally { Pop-Location }
Remove-Item (Join-Path $StageBackend 'package-lock.json') -Force -ErrorAction SilentlyContinue

# Stage Node.js runtime
Copy-Item $NodeExe -Destination (Join-Path $StageNode 'node.exe') -Force

# Stage trimmed Portable PostgreSQL runtime
Write-Host 'Staging portable PostgreSQL runtime...'
$PgEssentialExes = @(
  'postgres.exe', 'initdb.exe', 'pg_ctl.exe', 'pg_isready.exe',
  'psql.exe', 'pg_dump.exe', 'pg_dumpall.exe', 'pg_restore.exe',
  'createdb.exe', 'dropdb.exe', 'createuser.exe', 'dropuser.exe',
  'pg_controldata.exe', 'pg_resetwal.exe', 'vacuumdb.exe', 'reindexdb.exe'
)
$PgSrcBin = Join-Path $PgRoot.FullName 'bin'
foreach ($exe in $PgEssentialExes) {
  $src = Join-Path $PgSrcBin $exe
  if (Test-Path $src) { Copy-Item $src -Destination $StagePgBin -Force }
}
Get-ChildItem $PgSrcBin -Filter '*.dll' -File | Where-Object { $_.Name -notlike 'wx*' -and $_.Name -ne 'testplug.dll' } | ForEach-Object {
  Copy-Item $_.FullName -Destination $StagePgBin -Force
}

# Copy PostgreSQL runtime extension/encoding DLLs from lib (skip .lib/.a dev archives)
Get-ChildItem (Join-Path $PgRoot.FullName 'lib') -Filter '*.dll' -File | ForEach-Object {
  Copy-Item $_.FullName -Destination $StagePgLib -Force
}

# Copy PostgreSQL share (skip locale & doc to save ~26 MB)
$PgSrcShare = Join-Path $PgRoot.FullName 'share'
Get-ChildItem $PgSrcShare -File | ForEach-Object {
  Copy-Item $_.FullName -Destination $StagePgShare -Force
}
Get-ChildItem $PgSrcShare -Directory | Where-Object { $_.Name -notin @('locale', 'doc') } | ForEach-Object {
  Copy-Item $_.FullName -Destination (Join-Path $StagePgShare $_.Name) -Recurse -Force
}

# Copy VC++ CRT DLLs alongside node.exe and postgres.exe
if ($CrtDir) {
  foreach ($dll in @('msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll')) {
    $src = Join-Path $CrtDir $dll
    if (Test-Path $src) {
      Copy-Item $src -Destination $StageNode -Force
      Copy-Item $src -Destination $StagePgBin -Force
    }
  }
}

Write-Host ''
Write-Host '=== 4. Compiling ContractManagerServerControl.exe & Uninstall.exe ===' -ForegroundColor Cyan
$CoreCs    = Join-Path $InstallerDir 'ServerCore.cs'
$QrCs      = Join-Path $InstallerDir 'QrCodeGenerator.cs'
$ControlCs = Join-Path $InstallerDir 'ServerControl.cs'
$UninstCs  = Join-Path $InstallerDir 'Uninstall.cs'
$SetupCs   = Join-Path $InstallerDir 'Setup.cs'

$ControlExe = Join-Path $StageDir 'ContractManagerServerControl.exe'
$UninstExe  = Join-Path $StageDir 'Uninstall.exe'

$IconArg = if (Test-Path $IconPath) { "/win32icon:$IconPath" } else { $null }

$ctrlArgs = @(
  '/nologo', '/target:winexe', '/platform:x64', '/optimize+',
  "/win32manifest:$ManifestPath",
  "/out:$ControlExe",
  '/reference:System.dll',
  '/reference:System.Core.dll',
  '/reference:System.Windows.Forms.dll',
  '/reference:System.Drawing.dll',
  $CoreCs, $QrCs, $ControlCs
)
if ($IconArg) { $ctrlArgs = @($IconArg) + $ctrlArgs }
& $CscExe @ctrlArgs
if ($LASTEXITCODE -ne 0) { throw 'Failed to compile ContractManagerServerControl.exe' }

$uninstArgs = @(
  '/nologo', '/target:winexe', '/platform:x64', '/optimize+',
  "/win32manifest:$ManifestPath",
  "/out:$UninstExe",
  '/reference:System.dll',
  '/reference:System.Core.dll',
  '/reference:System.Windows.Forms.dll',
  '/reference:System.Drawing.dll',
  $CoreCs, $UninstCs
)
if ($IconArg) { $uninstArgs = @($IconArg) + $uninstArgs }
& $CscExe @uninstArgs
if ($LASTEXITCODE -ne 0) { throw 'Failed to compile Uninstall.exe' }

Write-Host ''
Write-Host '=== 5. Packing UTF-8 payload.zip ===' -ForegroundColor Cyan
if (Test-Path $PayloadZip) { Remove-Item $PayloadZip -Force }
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$fs = [System.IO.File]::Create($PayloadZip)
$zip = New-Object System.IO.Compression.ZipArchive($fs, [System.IO.Compression.ZipArchiveMode]::Create, $false, [System.Text.Encoding]::UTF8)
try {
  $rootLen = $StageDir.TrimEnd('\').Length + 1
  Get-ChildItem $StageDir -Recurse -File | Sort-Object FullName | ForEach-Object {
    $rel = $_.FullName.Substring($rootLen).Replace('\', '/')
    $entry = $zip.CreateEntry($rel, [System.IO.Compression.CompressionLevel]::Optimal)
    $es = $entry.Open()
    $is = [System.IO.File]::OpenRead($_.FullName)
    try { $is.CopyTo($es) } finally { $is.Dispose(); $es.Dispose() }
  }
} finally {
  $zip.Dispose()
  $fs.Dispose()
}
Write-Host ("payload.zip size: {0:N2} MB" -f ((Get-Item $PayloadZip).Length / 1MB))

Write-Host ''
Write-Host '=== 6. Compiling single-file ContractManagerServer_Setup.exe ===' -ForegroundColor Cyan
if (Test-Path $OutExe) { Remove-Item $OutExe -Force }
$setupArgs = @(
  '/nologo', '/target:winexe', '/platform:x64', '/optimize+',
  "/win32manifest:$ManifestPath",
  "/out:$OutExe",
  "/resource:$PayloadZip,payload.zip",
  '/reference:System.dll',
  '/reference:System.Core.dll',
  '/reference:System.Windows.Forms.dll',
  '/reference:System.Drawing.dll',
  '/reference:System.IO.Compression.dll',
  '/reference:System.IO.Compression.FileSystem.dll',
  $CoreCs, $QrCs, $SetupCs
)
if ($IconArg) { $setupArgs = @($IconArg) + $setupArgs }
& $CscExe @setupArgs
if ($LASTEXITCODE -ne 0) { throw 'Failed to compile ContractManagerServer_Setup.exe' }

if (-not $KeepStage) {
  Remove-Item $StageDir -Recurse -Force -ErrorAction SilentlyContinue
}
Remove-Item $PayloadZip -Force -ErrorAction SilentlyContinue

$info = Get-Item $OutExe
Write-Host ''
Write-Host "SUCCESS: $($info.FullName)" -ForegroundColor Green
Write-Host ("Installer size: {0:N2} MB ({1:N0} bytes)" -f ($info.Length / 1MB), $info.Length) -ForegroundColor Green
