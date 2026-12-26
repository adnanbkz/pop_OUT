# Checks the Windows packages before anyone gets them. Run it from desktop/ after building:
#
#   pwsh packaging/windows/check-packages.ps1
#   pwsh packaging/windows/check-packages.ps1 -Signing release-signing
#
# Always: both installers carry the very same app, byte for byte, that sits next to them. The app is
# signed before it goes into the installers, and a signature only covers the exact bytes it was made
# for: if the packaging changed one, the signature would be broken. This finds out on every pull
# request, without needing a certificate.
#
# With -Signing, also the signatures: "release-signing" wants the real certificate, trusted by Windows
# and with a timestamp; "test-signing" only that they are there and match the file, because Windows
# doesn't trust a test certificate.
param(
  [ValidateSet('', 'test-signing', 'release-signing')] [string] $Signing = '',
  [string] $Release = 'src-tauri/target/release'
)
$ErrorActionPreference = 'Stop'

function Get-One([string] $pattern) {
  $found = @(Get-ChildItem -Path $pattern -File)
  if ($found.Count -ne 1) { throw "Expected one file like $pattern, found $($found.Count)" }
  $found[0].FullName
}

$version = (Get-Content -Raw 'src-tauri/tauri.conf.json' | ConvertFrom-Json).version
$app = Get-One "$Release/pop-out-windows.exe"
$setup = Get-One "$Release/bundle/nsis/*.exe"
$msi = Get-One "$Release/bundle/msi/*.msi"
$work = Join-Path ([IO.Path]::GetTempPath()) "pop-out-packages-$([guid]::NewGuid())"

# What SignPath compares before it signs (packaging/windows/signpath/*.xml).
foreach ($file in $app, $setup) {
  $info = (Get-Item $file).VersionInfo
  if ("$($info.ProductName)".Trim() -cne 'pop_OUT') { throw "$file says its product is '$($info.ProductName)'" }
  if ("$($info.ProductVersion)".Trim() -cne $version) { throw "$file says its version is '$($info.ProductVersion)', not $version" }
}
$installer = New-Object -ComObject WindowsInstaller.Installer
$summary = $installer.SummaryInformation($msi, 0)
$subject = $summary.Property(3)
if ($subject -cne 'pop_OUT') { throw "$msi says its subject is '$subject'" }
# Let go of the file, or nothing else can write to it.
[void][Runtime.InteropServices.Marshal]::ReleaseComObject($summary)
[void][Runtime.InteropServices.Marshal]::ReleaseComObject($installer)

# Take both installers apart, without installing anything.
& 7z x $setup "-o$work/setup" -y | Out-Null
if ($LASTEXITCODE) { throw "7z could not open $setup" }
$admin = Start-Process msiexec.exe -Wait -PassThru -ArgumentList '/a', "`"$msi`"", '/qn', "TARGETDIR=`"$(Join-Path $work 'msi')`""
if ($admin.ExitCode) { throw "msiexec could not open $msi ($($admin.ExitCode))" }

$expected = (Get-FileHash $app).Hash
foreach ($from in 'setup', 'msi') {
  $inside = @(Get-ChildItem "$work/$from" -Recurse -Filter 'pop-out-windows.exe')
  if ($inside.Count -ne 1) { throw "Expected one app inside the $from, found $($inside.Count)" }
  if ((Get-FileHash $inside[0].FullName).Hash -ne $expected) { throw "The app inside the $from is not the one next to it" }
}
Write-Host "Both installers carry the same app: $expected"

if ($Signing) {
  foreach ($file in $app, $setup, $msi) {
    $signature = Get-AuthenticodeSignature $file
    $signer = $signature.SignerCertificate.Subject
    Write-Host "$(Split-Path $file -Leaf): $($signature.Status), $signer"
    if (-not $signer) { throw "$file is not signed" }
    if ($signature.Status -eq 'HashMismatch') { throw "$file changed after it was signed" }
    if ($Signing -eq 'release-signing') {
      if ($signature.Status -ne 'Valid') { throw "Windows does not accept the signature of ${file}: $($signature.StatusMessage)" }
      if ($signer -notmatch 'SignPath Foundation') { throw "$file is signed by somebody else: $signer" }
      # Without it, the signature would stop being valid the day the certificate expires.
      if (-not $signature.TimeStamperCertificate) { throw "The signature of $file has no timestamp" }
    }
  }
}
Remove-Item $work -Recurse -Force
