param([switch]$Stop)
# Stops the running server (by data/server.pid) and, unless -Stop, starts it again hidden.
$root = Split-Path $PSScriptRoot -Parent
$pidFile = Join-Path $root 'data\server.pid'
if (Test-Path $pidFile) {
    $p = Get-Process -Id ([int](Get-Content $pidFile)) -ErrorAction SilentlyContinue
    if ($p -and $p.ProcessName -eq 'node') { Stop-Process -Id $p.Id; Start-Sleep -Milliseconds 500; Write-Host "Da tat server (PID $($p.Id))" }
}
if (-not $Stop) {
    Start-Process wscript.exe -ArgumentList "`"$(Join-Path $root 'start-hidden.vbs')`""
    Write-Host 'Da bat server: http://127.0.0.1:5173'
}
