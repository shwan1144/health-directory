<#
.SYNOPSIS
  Stops and removes the Contract Manager LAN Server Windows Scheduled Task and Firewall rule.
  Does NOT delete PostgreSQL data or uploaded files.
#>
param(
  [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Please run this script in an Administrator PowerShell window.'
}

$taskName = 'ContractManagerLANServer'
$existingTask = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existingTask) {
  Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  Write-Host "[OK] Removed Scheduled Task '$taskName'." -ForegroundColor Green
} else {
  Write-Host "[INFO] Scheduled Task '$taskName' was not installed." -ForegroundColor Gray
}

$ruleName = "Contract Manager LAN Server (TCP $Port)"
$existingRule = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existingRule) {
  Remove-NetFirewallRule -DisplayName $ruleName
  Write-Host "[OK] Removed Firewall rule '$ruleName'." -ForegroundColor Green
} else {
  Write-Host "[INFO] Firewall rule '$ruleName' was not found." -ForegroundColor Gray
}

Write-Host 'Note: Your PostgreSQL database and web-app\backend\data files were NOT deleted.' -ForegroundColor Yellow
