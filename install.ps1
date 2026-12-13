<#
.SYNOPSIS
  Installs the ai-instances command (the Go build) on Windows.

.DESCRIPTION
  Downloads the release for this system, checks its checksum and runs
  'ai-instances self install', which puts ai-instances.exe in
  %USERPROFILE%\.local\bin unless the same or a newer version is installed
  already. Safe to run again to update.

    irm https://raw.githubusercontent.com/ribeirohugo/ai-instances/main/install.ps1 | iex

  Set $env:AI_INSTANCES_VERSION = 'v0.1.0' for a given release (default: latest).
#>
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$repo    = 'ribeirohugo/ai-instances'
$version = if ($env:AI_INSTANCES_VERSION) { $env:AI_INSTANCES_VERSION } else { 'latest' }
$arch    = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'amd64' }
$base    = if ($version -eq 'latest') { "https://github.com/$repo/releases/latest/download" }
           else { "https://github.com/$repo/releases/download/$version" }
$archive = "ai-instances_windows_$arch.zip"

$tmp = Join-Path ([IO.Path]::GetTempPath()) ("ai-instances-" + [Guid]::NewGuid())
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    Write-Host "Downloading $base/$archive"
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$archive" -OutFile (Join-Path $tmp $archive)
    Invoke-WebRequest -UseBasicParsing -Uri "$base/checksums.txt" -OutFile (Join-Path $tmp 'checksums.txt')

    $line = Get-Content (Join-Path $tmp 'checksums.txt') | Where-Object { $_ -match " $([regex]::Escape($archive))$" } | Select-Object -First 1
    $want = if ($line) { ($line -split ' ')[0] } else { '' }
    $got  = (Get-FileHash -Algorithm SHA256 (Join-Path $tmp $archive)).Hash
    if (-not $want -or $want -ne $got.ToLower()) {
        throw "Checksum mismatch for $archive; nothing installed."
    }

    Expand-Archive -Path (Join-Path $tmp $archive) -DestinationPath $tmp -Force
    & (Join-Path $tmp 'ai-instances.exe') self install @args
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Write-Host ''
    Write-Host 'Next: open a new terminal and run'
    Write-Host '  ai-instances create claude-work'
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
