param(
  [string]$OutputDirectory = "dist"
)

$ErrorActionPreference = "Stop"

$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
$manifestPath = Join-Path $repoRoot "manifest.json"
$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$files = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
[void]$files.Add("manifest.json")

function Add-ManifestFileReference {
  param([object]$Value)

  if ($null -eq $Value) {
    return
  }

  if ($Value -is [string]) {
    if ($Value -match '^[a-zA-Z][a-zA-Z0-9+.-]*://') {
      return
    }
    $relativePath = $Value.Replace("/", [System.IO.Path]::DirectorySeparatorChar)
    $repoPrefix = $repoRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar

    if ($relativePath.IndexOfAny([char[]]"*?") -ge 0) {
      if ([System.IO.Path]::IsPathRooted($relativePath) -or $relativePath -match '(^|[\\/])\.\.([\\/]|$)') {
        return
      }
      Get-ChildItem -Path (Join-Path $repoRoot $relativePath) -File -ErrorAction SilentlyContinue | ForEach-Object {
        $matchedPath = [System.IO.Path]::GetFullPath($_.FullName)
        if ($matchedPath.StartsWith($repoPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
          $normalized = $matchedPath.Substring($repoPrefix.Length).Replace([System.IO.Path]::DirectorySeparatorChar, "/")
          [void]$files.Add($normalized)
        }
      }
      return
    }

    try {
      $candidate = [System.IO.Path]::GetFullPath((Join-Path $repoRoot $relativePath))
    } catch {
      return
    }
    if (-not $candidate.StartsWith($repoPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
      return
    }

    if (Test-Path -LiteralPath $candidate -PathType Leaf) {
      $normalized = $candidate.Substring($repoPrefix.Length).Replace([System.IO.Path]::DirectorySeparatorChar, "/")
      [void]$files.Add($normalized)
    }
    return
  }

  if ($Value -is [System.Collections.IEnumerable] -and $Value -isnot [System.Management.Automation.PSCustomObject]) {
    foreach ($entry in $Value) {
      Add-ManifestFileReference $entry
    }
    return
  }

  if ($Value -is [System.Management.Automation.PSCustomObject]) {
    foreach ($property in $Value.PSObject.Properties) {
      Add-ManifestFileReference $property.Value
    }
  }
}

Add-ManifestFileReference $manifest

$version = [string]$manifest.version
if (-not $version) {
  throw "manifest.json does not contain a version."
}

$outputRoot = if ([System.IO.Path]::IsPathRooted($OutputDirectory)) {
  [System.IO.Path]::GetFullPath($OutputDirectory)
} else {
  [System.IO.Path]::GetFullPath((Join-Path $repoRoot $OutputDirectory))
}
$zipPath = Join-Path $outputRoot "ar2e-charasheet-helper-$version.zip"
$stageRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("ytsheet-ar2e-store-" + [System.Guid]::NewGuid().ToString("N"))

try {
  New-Item -ItemType Directory -Path $stageRoot -Force | Out-Null
  New-Item -ItemType Directory -Path $outputRoot -Force | Out-Null

  foreach ($relativePath in ($files | Sort-Object)) {
    $sourcePath = Join-Path $repoRoot $relativePath
    if (-not (Test-Path -LiteralPath $sourcePath -PathType Leaf)) {
      throw "Required extension file is missing: $relativePath"
    }

    $destinationPath = Join-Path $stageRoot $relativePath
    $destinationDirectory = Split-Path -Parent $destinationPath
    New-Item -ItemType Directory -Path $destinationDirectory -Force | Out-Null
    Copy-Item -LiteralPath $sourcePath -Destination $destinationPath
  }

  if (Test-Path -LiteralPath $zipPath) {
    Remove-Item -LiteralPath $zipPath -Force
  }
  Get-ChildItem -LiteralPath $stageRoot | Compress-Archive -DestinationPath $zipPath -CompressionLevel Optimal

  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $archive = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
  try {
    $actualFiles = @($archive.Entries |
      Where-Object { $_.Name } |
      ForEach-Object { $_.FullName.Replace("\", "/") } |
      Sort-Object)
    $expectedFiles = @($files | Sort-Object)
    if (Compare-Object -ReferenceObject $expectedFiles -DifferenceObject $actualFiles) {
      throw "Packaged file list does not match manifest references."
    }
  } finally {
    $archive.Dispose()
  }

  Write-Host "Created: $zipPath"
  Write-Host "Files: $($files.Count)"
  $files | Sort-Object | ForEach-Object { Write-Host "  $_" }
} finally {
  $tempPrefix = [System.IO.Path]::GetTempPath().TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
  $resolvedStage = [System.IO.Path]::GetFullPath($stageRoot)
  if ($resolvedStage.StartsWith($tempPrefix, [System.StringComparison]::OrdinalIgnoreCase) -and
      (Split-Path -Leaf $resolvedStage).StartsWith("ytsheet-ar2e-store-")) {
    Remove-Item -LiteralPath $resolvedStage -Recurse -Force -ErrorAction SilentlyContinue
  }
}
