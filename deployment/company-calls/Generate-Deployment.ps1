param([string]$OutputDirectory = (Join-Path $PSScriptRoot 'generated'))
$ErrorActionPreference = 'Stop'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw 'Docker is not installed. Run this generator on a development computer with Docker, then deploy the generated files to your Linux media host. See README.txt.'
}
$targetDirectory = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $targetDirectory | Out-Null
Write-Host 'This runs the official LiveKit deployment generator. Enter your media/TURN DNS names when prompted.'
Write-Host 'Generated output contains API secrets. Keep it private.'
& docker pull livekit/generate
if ($LASTEXITCODE -ne 0) { throw 'Could not download the official LiveKit generator.' }
& docker run --rm -it --mount "type=bind,source=$targetDirectory,target=/output" livekit/generate
if ($LASTEXITCODE -ne 0) { throw 'The LiveKit generator did not complete.' }
Write-Host "Deployment files were generated in $targetDirectory. Follow README.txt to deploy them and connect Easy Commercial."
