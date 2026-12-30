param(
 [Parameter(Mandatory=$true)][string]$TV,
 [Parameter(Mandatory=$true)][ValidatePattern('^[A-Za-z0-9_.-]+$')][string]$Profile,
 [string]$Studio='C:\tizen-studio',
 [switch]$Once
)
$ErrorActionPreference='Stop'
$repo='https://github.com/mahmoud-gala-dev/NaderTV-Pro.git'
$folder=Join-Path $env:LOCALAPPDATA 'NaderTV-Pro'
New-Item -ItemType Directory -Force -Path $folder | Out-Null
$stamp=Join-Path $folder ("version-"+$TV+"-"+$Profile+".txt")
if ($TV -notmatch '^(192\.168|10\.\d{1,3}|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$') {throw 'Invalid TV IP'}
$version=[version]([xml](Get-Content -Raw "$PSScriptRoot\NaderTV\config.xml")).widget.version
if(Test-Path $stamp){$saved=[version](Get-Content $stamp -Raw).Trim();if($saved -gt $version){$version=$saved}}
function Update-NaderTV {
 $work=Join-Path $folder ([guid]::NewGuid().ToString())
 try {
  & git clone --depth 1 --single-branch --branch main --no-tags $repo $work
  if($LASTEXITCODE){throw 'GitHub download failed'}
  $source=Join-Path $work 'NaderTV'
  $widget=([xml](Get-Content -Raw "$source\config.xml")).widget
  if($widget.id -ne 'https://example.org/NaderTV' -or $widget.application.id -ne 'NaderTv001.NaderTV'){throw 'Unexpected application identity'}
  $new=[version]$widget.version
  if($new -le $script:version){Write-Host "No newer version than $script:version"; return}
  # Use only the installer already on the PC, never the downloaded PowerShell.
  & "$PSScriptRoot\Install.ps1" -Project $source -Address $TV -Signing $Profile -StudioRoot $Studio
  Set-Content -Path $stamp -Value $new.ToString()
  $script:version=$new
 } finally {
  Set-Location $PSScriptRoot
  if(Test-Path $work){Remove-Item -LiteralPath $work -Recurse -Force}
 }
}
do {
 try {Update-NaderTV} catch {if($Once){throw};Write-Warning $_}
 if(!$Once){Start-Sleep -Seconds 21600}
} while (!$Once)
