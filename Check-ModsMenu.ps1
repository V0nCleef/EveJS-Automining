# Read-only diagnosis. Run with Game running, from the installed mod folder.
param([string]$Root = (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent))
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path -LiteralPath $Root).Path
$ManifestPath = Join-Path $PSScriptRoot 'evejs-launcher.mod.json'
$Manifest = Get-Content -LiteralPath $ManifestPath -Raw | ConvertFrom-Json
$MenuPath = Join-Path $PSScriptRoot 'client\menu.py'
$MenuHash = (Get-FileHash -LiteralPath $MenuPath -Algorithm SHA256).Hash
Write-Host "AutoMining $($Manifest.version) | Root: $Root"
Write-Host "Enabled loader: $(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'loader.js'))"
Write-Host "Menu entry: $($Manifest.clientMenu.entrypoint) (API $($Manifest.clientMenu.apiVersion))"
Write-Host "Menu SHA256: $MenuHash"
$Source64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($MenuPath))
$Stage = Join-Path $Root '.evejs-launcher\shared-menu'
$Found = @()
if (Test-Path -LiteralPath $Stage) {
    foreach ($Directory in (Get-ChildItem -LiteralPath $Stage -Directory | Sort-Object LastWriteTime -Descending | Select-Object -First 30)) {
        $File = Join-Path $Directory.FullName 'loader.cjs'
        if (Test-Path -LiteralPath $File -PathType Leaf) {
            if ((Get-Item -LiteralPath $File).Length -gt 1048576) { continue }
            $Body = [IO.File]::ReadAllText($File)
            if ($Body.Contains($Source64)) { $Found += $Directory.Name }
        }
    }
}
Write-Host "Recent staged menu payloads containing the current entry: $($Found.Count)"
# Output only process IDs and stage digests, never raw process command lines.
try {
    $Running = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ForEach-Object {
        $Command = $_.CommandLine
        if ($Command -and $Command.IndexOf($Root, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $Command -match 'shared-menu[/\\]([a-f0-9]{64})[/\\]loader\.cjs') {
            [pscustomobject]@{ PID = $_.ProcessId; MenuDigest = $Matches[1]; CurrentEntry = ($Found -contains $Matches[1]) }
        }
    })
    if ($Running.Count) { $Running | Format-Table -AutoSize }
    else { Write-Warning 'No matching running Node process with the shared-menu loader found. This can also mean the launch path is relative. Check Launcher startup logs.' }
} catch { Write-Warning 'Windows process inspection unavailable.' }
Write-Host 'Client markers: EVEJS_MOD_MENU:BOOTSTRAP_READY:v1, AUTOMINING_MENU:REGISTERED, EVEJS_MOD_MENU:NEOCOM_READY:v1'
Write-Host 'Client errors: EVEJS_MOD_MENU:BOOTSTRAP_FAILED or EVEJS_MOD_MENU:ERROR:*'
Write-Host 'No files were modified.'
