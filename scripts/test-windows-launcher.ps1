$ErrorActionPreference = "Stop"
$launcher = Join-Path $PSScriptRoot "local_setup/securehub.ps1"
$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($launcher, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count -gt 0) { throw "securehub.ps1 has PowerShell parse errors." }

$composeFunction = $ast.Find({
    param($node)
    $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq "Invoke-Compose"
}, $true)
if (-not $composeFunction) { throw "Invoke-Compose was not found." }
. ([scriptblock]::Create($composeFunction.Extent.Text))

$BaseComposeFile = "C:\SecureHub\infrastructure\compose.yml"
$LocalComposeFile = "C:\SecureHub\infrastructure\local\compose.yml"
$EnvFile = "C:\SecureHub\.env"
$script:dockerArgs = @()
$global:dockerCalls = [Collections.Generic.List[string]]::new()
function docker {
    $script:dockerArgs = @($args)
    $global:dockerCalls.Add(($args -join "|"))
    $global:LASTEXITCODE = 0
}

Invoke-Compose -ComposeCommand @("up", "-d", "postgres")
$expected = @("compose", "-f", $BaseComposeFile, "-f", $LocalComposeFile, "--env-file", $EnvFile, "up", "-d", "postgres")
if (($script:dockerArgs -join "`n") -ne ($expected -join "`n")) {
    throw "Compose arguments changed: $($script:dockerArgs -join ' ')"
}

Invoke-Compose -ComposeCommand @("logs", "-f", "--tail=200")
$expected = @("compose", "-f", $BaseComposeFile, "-f", $LocalComposeFile, "--env-file", $EnvFile, "logs", "-f", "--tail=200")
if (($script:dockerArgs -join "`n") -ne ($expected -join "`n")) {
    throw "Compose logs arguments changed: $($script:dockerArgs -join ' ')"
}

$fixtureRoot = Join-Path ([IO.Path]::GetTempPath()) ("securehub-launcher-test-" + [guid]::NewGuid().ToString("N"))
try {
    New-Item -ItemType Directory -Path (Join-Path $fixtureRoot "infrastructure/local") -Force | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $fixtureRoot "backend/database/migrations") -Force | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $fixtureRoot "scripts/local_setup") -Force | Out-Null
    Copy-Item $launcher (Join-Path $fixtureRoot "scripts/local_setup/securehub.ps1")
    [IO.File]::WriteAllText((Join-Path $fixtureRoot ".env"), "POSTGRES_PASSWORD=test`n")
    [IO.File]::WriteAllText((Join-Path $fixtureRoot "backend/database/migrations/001.sql"), "SELECT 1;`n")
    $global:dockerCalls.Clear()

    & (Join-Path $fixtureRoot "scripts/local_setup/securehub.ps1") local up

    if (-not ($global:dockerCalls | Where-Object { $_ -match '\|up\|-d\|postgres$' })) {
        throw "local up did not start PostgreSQL in detached mode."
    }
    $readinessCall = $global:dockerCalls | Where-Object { $_ -match '\|exec\|-T\|postgres\|pg_isready\|-U\|securehub\|-d\|securehub$' }
    if (-not $readinessCall) {
        throw "local up did not invoke pg_isready directly in the PostgreSQL container."
    }
    if ($global:dockerCalls | Where-Object { $_ -match '\|sh\|-c\|' }) {
        throw "local up passed a nested shell command through PowerShell."
    }
    if (-not ($global:dockerCalls | Where-Object { $_ -match '\|up\|-d\|--build\|--remove-orphans$' })) {
        throw "local up did not start the application in detached mode."
    }
} finally {
    Remove-Item -LiteralPath $fixtureRoot -Recurse -Force
}

Write-Host "Windows launcher Compose argument regression: PASS"

foreach ($name in @("Get-GitAutoCrlf", "Set-GitLineEndings")) {
    $definition = $ast.Find({
        param($node)
        $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name
    }, $true)
    if (-not $definition) { throw "$name was not found." }
    . ([scriptblock]::Create($definition.Extent.Text))
}

$global:gitAutoCrlf = "true"
$global:gitCalls = [Collections.Generic.List[string]]::new()
function git {
    $global:gitCalls.Add(($args -join "|"))
    $global:LASTEXITCODE = 0
    if ($args[0] -eq "config" -and $args[1] -eq "--get") { return $global:gitAutoCrlf }
}

Set-GitLineEndings | Out-Null
if (-not ($global:gitCalls -contains "config|--global|core.autocrlf|input")) {
    throw "setup did not switch core.autocrlf=true to input."
}

foreach ($value in @("input", "false", $null)) {
    $global:gitAutoCrlf = $value
    $global:gitCalls.Clear()
    Set-GitLineEndings | Out-Null
    if ($global:gitCalls | Where-Object { $_ -match '^config\|--global' }) {
        throw "setup changed core.autocrlf when it was '$value'."
    }
}

Write-Host "Windows launcher git line-ending regression: PASS"
