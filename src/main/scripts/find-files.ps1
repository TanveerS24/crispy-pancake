param(
  [string]$Query = ""
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$trimmed = $Query.Trim()
if ([string]::IsNullOrWhiteSpace($trimmed)) {
  Write-Output "[]"
  exit 0
}

# Escape single quotes and SQL LIKE wildcards for OleDb SystemIndex
$escaped = $trimmed.Replace("'", "''")
$escaped = $escaped.Replace("[", "[[]")
$escaped = $escaped.Replace("%", "[%]")
$escaped = $escaped.Replace("_", "[_]")

$sql = "SELECT TOP 30 System.ItemPathDisplay, System.FileName FROM SystemIndex WHERE System.FileName LIKE '%$escaped%' ORDER BY System.ItemDate DESC"

$conn = $null
$cmd = $null
$reader = $null

try {
  $conn = New-Object System.Data.OleDb.OleDbConnection("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';")
  $conn.Open()
  $cmd = $conn.CreateCommand()
  $cmd.CommandText = $sql
  $reader = $cmd.ExecuteReader()

  $results = New-Object System.Collections.ArrayList
  while ($reader.Read()) {
    $itemPath = $reader["System.ItemPathDisplay"]
    $fileName = $reader["System.FileName"]
    if ($itemPath -and $fileName) {
      [void]$results.Add(@{
        path = [string]$itemPath
        name = [string]$fileName
      })
    }
  }

  if ($results.Count -eq 0) {
    Write-Output "[]"
  } else {
    $results | ConvertTo-Json -Compress
  }
} finally {
  if ($reader) { $reader.Close() }
  if ($cmd) { $cmd.Dispose() }
  if ($conn) { $conn.Close(); $conn.Dispose() }
}
