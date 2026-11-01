# Compatibility shim for the old root-level launcher path.
# The maintained implementation lives at scripts/local_setup/securehub.ps1,
# which selects both Compose files and bootstraps the root .env. This file only
# forwards its arguments, so `.\securehub.ps1 local up` behaves exactly like the
# documented `.\scripts\local_setup\securehub.ps1 local up`.
[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [string]$Command = "",

    [Parameter(Position = 1)]
    [string]$Action = "",

    [Parameter(Position = 2)]
    [string]$File = ""
)

$target = Join-Path $PSScriptRoot "scripts/local_setup/securehub.ps1"
if (-not (Test-Path -LiteralPath $target)) {
    throw "Cannot find the maintained launcher at scripts/local_setup/securehub.ps1."
}

# Build an array explicitly: splatting a single bare string would pass it as
# one character per argument.
$forward = @()
foreach ($value in @($Command, $Action, $File)) {
    if (-not [string]::IsNullOrWhiteSpace($value)) { $forward += $value }
}

# Start a fresh PowerShell so the launcher runs even when the caller's
# execution policy is Restricted, and so its exit code survives.
$shell = (Get-Process -Id $PID).Path
& $shell -NoProfile -ExecutionPolicy Bypass -File $target @forward
$code = $LASTEXITCODE
if ($null -eq $code) { $code = 0 }
exit $code
