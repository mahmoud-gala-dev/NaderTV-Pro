param([string]$Project="$PSScriptRoot\NaderTV",[string]$Address,[string]$Signing,[string]$StudioRoot)
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $Project
$root = $StudioRoot
if (!$root) { $root = Read-Host "Tizen Studio directory [C:\tizen-studio]" }
if (!$root) { $root = "C:\tizen-studio" }
$sdb = Join-Path $root 'tools\sdb.exe'
$cli = Join-Path $root 'tools\ide\bin\tizen.bat'
foreach ($file in @($sdb,$cli)) { if (!(Test-Path $file)) {throw "Missing $file"} }
$ip = $Address
if (!$ip) { $ip = Read-Host "TV IPv4 address" }
if ($ip -notmatch '^(192\.168|10\.\d{1,3}|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$') {throw "Use a private IPv4 address"}
$serial = "${ip}:26101"
& $sdb connect $serial
$devices = & $sdb devices
if (!($devices -match ([regex]::Escape($serial)+'\s+device\s+'))) {throw "TV offline. Check Developer Mode and PC IP."}
$profile = $Signing
if (!$profile) { $profile = Read-Host 'Samsung TV signing profile name' }
if ($profile -notmatch '^[A-Za-z0-9_.-]+$') {throw "Use a simple certificate profile name"}
& $cli build-web
if ($LASTEXITCODE) {throw 'Build failed'}
$started = (Get-Date).AddSeconds(-3)
& $cli package -t wgt -s $profile -- .buildResult
if ($LASTEXITCODE) {throw 'Signing failed'}
$pkg = @(Get-ChildItem .buildResult -Filter *.wgt | Where-Object { $_.LastWriteTime -ge $started })
if ($pkg.Count -ne 1) {throw 'Expected one fresh signed widget'}
& $cli install -n $pkg[0].Name -s $serial -- .buildResult
if ($LASTEXITCODE) {throw 'Install failed'}
Write-Host 'Check the TV and the installation output above.'
