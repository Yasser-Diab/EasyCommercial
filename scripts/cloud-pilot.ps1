$ErrorActionPreference='Stop'
$secret=Read-Host 'Temporary local owner password (15+ characters, never use a real password)' -AsSecureString
if ($secret.Length -lt 15) {throw 'Use at least 15 characters'}
try {
  $env:EC_PREVIEW_PASSWORD=[Net.NetworkCredential]::new('',$secret).Password
  node scripts/cloud-pilot.cjs
  if ($LASTEXITCODE) {throw 'Local pilot stopped'}
} finally {Remove-Item Env:EC_PREVIEW_PASSWORD -ErrorAction SilentlyContinue}
