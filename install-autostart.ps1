param([switch]$Remove)
# Adds (or with -Remove, deletes) a Startup-folder shortcut that launches the server hidden at login.
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Mochi Vocab Server.lnk'
if ($Remove) {
    if (Test-Path $link) { Remove-Item $link; Write-Host "Removed $link" } else { Write-Host 'Not installed.' }
    return
}
$vbs = Join-Path $PSScriptRoot 'start-hidden.vbs'
$sh = New-Object -ComObject WScript.Shell
$sc = $sh.CreateShortcut($link)
$sc.TargetPath = "$env:WINDIR\System32\wscript.exe"
$sc.Arguments = "`"$vbs`""
$sc.WorkingDirectory = $PSScriptRoot
$sc.Save()
Write-Host "Installed $link"
