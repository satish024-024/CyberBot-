# PowerShell script to create native Windows shortcut and clean up old launchers

$desktopPath = "C:\Users\Satis\Desktop"
$repoRoot = "c:\Users\Satis\Documents\Playground"
$exePath = Join-Path $repoRoot "dist\nanobot.exe"
$icoPath = Join-Path $repoRoot "nanobot.ico"

# Clean up old command launchers
$oldLaunchers = @(
    (Join-Path $desktopPath "Launch Nanobot.cmd"),
    (Join-Path $desktopPath "Launch-Nanobot-UI.cmd"),
    (Join-Path $repoRoot "Launch-Nanobot-UI.cmd")
)

foreach ($old in $oldLaunchers) {
    if (Test-Path $old) {
        Write-Host "Removing old launcher: $old"
        Remove-Item $old -Force
    }
}

# Create native shortcut (.lnk) on Desktop
$shortcutPath = Join-Path $desktopPath "Nanobot.lnk"
Write-Host "Creating native Windows shortcut at: $shortcutPath"

try {
    $WshShell = New-Object -ComObject WScript.Shell
    $Shortcut = $WshShell.CreateShortcut($shortcutPath)
    $Shortcut.TargetPath = $exePath
    $Shortcut.WorkingDirectory = $repoRoot
    
    # Set the icon if the .ico file exists
    if (Test-Path $icoPath) {
        $Shortcut.IconLocation = $icoPath
    } else {
        Write-Host "Warning: Icon not found at $icoPath"
    }
    
    $Shortcut.Save()
    Write-Host "[OK] Desktop shortcut created successfully!"
} catch {
    Write-Host "Error creating desktop shortcut: $_"
    exit 1
}
