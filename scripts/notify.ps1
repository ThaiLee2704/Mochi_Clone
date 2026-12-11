param(
    [int]$Count = 1,
    [string]$Url = 'http://127.0.0.1:5173/#/review'
)
# Windows PowerShell 5.1 toast. Keep this file UTF-8 WITH BOM (Vietnamese text).
$ErrorActionPreference = 'Stop'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null

$appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
$esc = { param($s) [System.Security.SecurityElement]::Escape($s) }
$title = 'Đến giờ ôn tập'
$text = "Có $Count từ cần ôn"

$xml = @"
<toast activationType="protocol" launch="$(& $esc $Url)">
  <visual>
    <binding template="ToastGeneric">
      <text>$(& $esc $title)</text>
      <text>$(& $esc $text)</text>
    </binding>
  </visual>
</toast>
"@

$doc = New-Object Windows.Data.Xml.Dom.XmlDocument
$doc.LoadXml($xml)
$toast = New-Object Windows.UI.Notifications.ToastNotification $doc
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
