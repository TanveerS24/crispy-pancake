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

if ($proc.ProcessName -ne $ExpectedName) {
  Write-Output '{"status":"mismatch","message":"Process changed before closing."}'
  exit 0
}

try {
  $sent = $proc.CloseMainWindow()
  if (-not $sent -and $proc.HasExited) {
    Write-Output '{"status":"closed"}'
    exit 0
  }
  $exited = $proc.WaitForExit(5000)
  if ($exited) {
    Write-Output '{"status":"closed"}'
  } else {
    Write-Output '{"status":"still_running"}'
  }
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
