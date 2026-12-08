$truckDashBase = "https://raw.githubusercontent.com/Nethercap/truck-companion/HEAD"
$scsFallbackBase = "https://github.com/truckermudgeon/scs-sdk-plugin/releases/latest/download"
$destDir = Join-Path $PSScriptRoot "..\bin\scs-sdk-plugin"

New-Item -ItemType Directory -Force -Path (Join-Path $destDir "windows") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $destDir "macos") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $destDir "linux") | Out-Null

Write-Host "Downloading MIT truckdash-telemetry binaries from Nethercap/truck-companion..."
try {
    Invoke-WebRequest -Uri "$truckDashBase/client/vendor/truckdash-telemetry.dll" -OutFile (Join-Path $destDir "windows\truckdash-telemetry.dll")
    Invoke-WebRequest -Uri "$truckDashBase/client/vendor/truckdash-telemetry.dylib" -OutFile (Join-Path $destDir "macos\truckdash-telemetry.dylib")
    Invoke-WebRequest -Uri "$truckDashBase/plugin/LICENSE" -OutFile (Join-Path $destDir "LICENSE-truckdash-telemetry.txt")
    Write-Host "truckdash-telemetry binaries updated."
} catch {
    Write-Host "Failed to download truckdash-telemetry binaries: $($_.Exception.Message)"
}

Write-Host "Downloading Linux fallback scs-sdk-plugin..."
try {
    $linuxZip = Join-Path $destDir "build-ubuntu-latest.zip"
    Invoke-WebRequest -Uri "$scsFallbackBase/build-ubuntu-latest.zip" -OutFile $linuxZip
    Expand-Archive -Path $linuxZip -DestinationPath (Join-Path $destDir "linux") -Force
    Remove-Item $linuxZip
    Write-Host "Linux fallback scs-sdk-plugin updated."
} catch {
    Write-Host "Failed to download Linux fallback plugin: $($_.Exception.Message)"
}
