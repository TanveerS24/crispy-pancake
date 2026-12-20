param(
  [int]$ProcessId,
  [string]$ExpectedName
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

try {
  $proc = Get-Process -Id $ProcessId -ErrorAction Stop
} catch {
  Write-Output '{"status":"not_found"}'
  exit 0
}

# Re-verify PID still belongs to the exact same process name before force-closing.
if ($proc.ProcessName -ne $ExpectedName) {
  Write-Output '{"status":"mismatch","message":"Process ID was reused by another app; aborted force close."}'
  exit 0
}

try {
  Stop-Process -Id $ProcessId -Force -ErrorAction Stop
  Write-Output '{"status":"closed"}'
} catch [System.ComponentModel.Win32Exception] {
  Write-Output '{"status":"access_denied","message":"Access denied. This app may be running as administrator."}'
} catch [System.UnauthorizedAccessException] {
  Write-Output '{"status":"access_denied","message":"Access denied. This app may be running as administrator."}'
} catch {
  $msg = ($_.Exception.Message -replace '"', "'")
  if ($msg -match "Access is denied|denied") {
    Write-Output '{"status":"access_denied","message":"Access denied. This app may be running as administrator."}'
  } else {
    Write-Output "{`"status`":`"error`",`"message`":`"$msg`"}"
  }
}
