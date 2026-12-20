$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$procs = Get-Process | Where-Object {
  $_.MainWindowHandle -ne 0 -and -not [string]::IsNullOrWhiteSpace($_.MainWindowTitle)
} | Select-Object @{
  Name = "pid"; Expression = { [int]$_.Id }
}, @{
  Name = "name"; Expression = { [string]$_.ProcessName }
}, @{
  Name = "title"; Expression = { [string]$_.MainWindowTitle }
}

if (-not $procs) {
  Write-Output "[]"
} else {
  $procs | ConvertTo-Json -Compress
}
