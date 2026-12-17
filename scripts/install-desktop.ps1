$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$dir = Join-Path $root 'workspace\desktop'
$name = 'Offer' + [char]0x6765
$launcher = Join-Path $dir 'OfferLauncher.exe'
$icon = Join-Path $dir 'offer.ico'
if (!(Test-Path -LiteralPath (Join-Path $dir "$name.exe"))) { throw 'Pake executable missing' }
# Pake restores decorations after creating the window, overriding the build flag on upgrades.
$stateFile = Join-Path $env:APPDATA 'com.offerlaistudio.workbench\.window-state.json'
if (Test-Path -LiteralPath $stateFile) {
    $state = Get-Content -LiteralPath $stateFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($state.pake.decorated -eq $true) {
        $state.pake.decorated = $false
        [IO.File]::WriteAllText($stateFile, ($state | ConvertTo-Json -Depth 20))
    }
}
Set-Content -LiteralPath (Join-Path $dir 'node-path.txt') -Value (Get-Command node.exe).Source -Encoding UTF8
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /codepage:65001 "/win32icon:$icon" "/out:$launcher" "$PSScriptRoot\OfferLauncher.cs"
if ($LASTEXITCODE) { throw 'Launcher build failed' }
$path = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) "$name.lnk"
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
if ((Test-Path -LiteralPath $path) -and $shortcut.TargetPath -ne $launcher) { throw "Existing shortcut: $path" }
$shortcut.TargetPath = $launcher
$shortcut.WorkingDirectory = $dir
$shortcut.IconLocation = "$icon,0"
$shortcut.Description = $name
$shortcut.Save()
