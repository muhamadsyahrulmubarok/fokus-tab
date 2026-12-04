# Builds the Fokus App package that people download from fokus.bytara.web.id
# and install with "Load unpacked".
#
#   - manifest "key" comes from release-key.txt, so every install gets the same
#     extension ID (needed for Google sign-in and the Worker's allow-list).
#     Your own dev copy (manifest.json without "key") keeps its own ID and data.
#   - import/todos.json is shipped as [] (your own day plan stays on disk)
#   - README, build script, release-key.txt and dist/ are not included
#
# Output: dist\fokus-app-<version>.zip, plus a copy for the website in
# ..\fokus-auth\public\ (download\fokus-app.zip and version.json). Deploy the
# Worker afterwards to publish it.
#
# Usage:  powershell -ExecutionPolicy Bypass -File .\build.ps1

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)

$manifest = Get-Content (Join-Path $root 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$version = $manifest.version

$config = Get-Content (Join-Path $root 'js\lib\config.js') -Raw -Encoding UTF8
if ($config -match "GOOGLE_CLIENT_ID\s*=\s*''") {
  Write-Warning "GOOGLE_CLIENT_ID di js\lib\config.js masih kosong: tombol Hubungkan Google tidak akan muncul."
}

# Fixed extension ID from the release public key.
$keyFile = Join-Path $root 'release-key.txt'
if (-not (Test-Path $keyFile)) { throw "release-key.txt tidak ditemukan." }
$publicKey = (Get-Content $keyFile -Raw).Trim()
$der = [Convert]::FromBase64String($publicKey)
$sha = [Security.Cryptography.SHA256]::Create().ComputeHash($der)
$extensionId = -join ($sha[0..15] | ForEach-Object { '{0:x2}' -f $_ } | ForEach-Object { $_.ToCharArray() } | ForEach-Object { [char](97 + [Convert]::ToInt32([string]$_, 16)) })

$stage = Join-Path ([IO.Path]::GetTempPath()) ("fokus-build-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $stage | Out-Null
try {
  foreach ($item in 'newtab.html', 'popup.html', 'blocked.html', 'background.js', 'css', 'js', 'icons', 'LICENSE') {
    Copy-Item -Path (Join-Path $root $item) -Destination $stage -Recurse
  }

  New-Item -ItemType Directory -Path (Join-Path $stage 'import') | Out-Null
  [IO.File]::WriteAllText((Join-Path $stage 'import\todos.json'), "[]`n", $utf8)

  $manifest | Add-Member -NotePropertyName 'key' -NotePropertyValue $publicKey -Force
  [IO.File]::WriteAllText((Join-Path $stage 'manifest.json'), ($manifest | ConvertTo-Json -Depth 20), $utf8)

  $dist = Join-Path $root 'dist'
  New-Item -ItemType Directory -Path $dist -Force | Out-Null
  $zip = Join-Path $dist "fokus-app-$version.zip"
  if (Test-Path $zip) { Remove-Item $zip }

  # Windows' bsdtar writes zip entries with forward slashes.
  $tar = Join-Path $env:SystemRoot 'System32\tar.exe'
  if (Test-Path $tar) {
    $names = Get-ChildItem -Path $stage -Name
    & $tar -a -c -f $zip -C $stage @names
    if ($LASTEXITCODE -ne 0) { throw "tar gagal ($LASTEXITCODE)" }
  } else {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip)
  }
  $size = (Get-Item $zip).Length
  Write-Host "Selesai: $zip ($([math]::Round($size / 1KB)) KB)"
  Write-Host "ID extension: $extensionId"

  # Copy for the website (served by the fokus-auth Worker as static assets).
  $site = Join-Path (Split-Path $root -Parent) 'fokus-auth\public'
  if (Test-Path (Split-Path $site -Parent)) {
    $downloads = Join-Path $site 'download'
    New-Item -ItemType Directory -Path $downloads -Force | Out-Null
    Copy-Item $zip (Join-Path $downloads 'fokus-app.zip') -Force
    Copy-Item $zip (Join-Path $downloads "fokus-app-$version.zip") -Force
    $info = [ordered]@{
      version      = $version
      extension_id = $extensionId
      download     = '/download/fokus-app.zip'
      size         = $size
      released     = (Get-Date).ToString('yyyy-MM-dd')
    }
    [IO.File]::WriteAllText((Join-Path $site 'version.json'), ($info | ConvertTo-Json), $utf8)
    Write-Host "Website: $downloads (jalankan 'npx wrangler deploy' di fokus-auth untuk menerbitkan)"
  }
} finally {
  Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
}
