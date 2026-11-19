[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet("setup", "doctor", "local", "configure", "help")]
    [string]$Command = "help",

    [Parameter(Position = 1)]
    [string]$Action = "",

    [Parameter(Position = 2)]
    [string]$File = ""
)

$ErrorActionPreference = "Stop"
if ($PSVersionTable.PSVersion.Major -ge 7) { $PSNativeCommandUseErrorActionPreference = $false }
$Root = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
$BaseComposeFile = Join-Path $Root "infrastructure/compose.yml"
$LocalComposeFile = Join-Path $Root "infrastructure/local/compose.yml"
$EnvFile = Join-Path $Root ".env"

function Invoke-Compose {
    param([string[]]$ComposeCommand)
    # Docker Compose writes status/progress to stderr. Under Windows PowerShell
    # 5.1, $ErrorActionPreference="Stop" turns any stderr line from a native
    # command into a terminating NativeCommandError, even with 2>&1. Lower the
    # preference for this call and render stderr lines as plain text; real
    # failures are still detected via $LASTEXITCODE.
    $ErrorActionPreference = "Continue"
    & docker compose -f $BaseComposeFile -f $LocalComposeFile --env-file $EnvFile @ComposeCommand 2>&1 |
        ForEach-Object {
            if ($_ -is [System.Management.Automation.ErrorRecord]) { $_.Exception.Message }
            else { $_ }
        }
    if ($LASTEXITCODE -ne 0) { throw "Docker Compose failed with exit code $LASTEXITCODE." }
}

function Assert-Docker {
    $ErrorActionPreference = "Continue"
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw "Docker Desktop is required. Install it from https://docs.docker.com/desktop/install/windows-install/"
    }
    & docker compose version *> $null
    if ($LASTEXITCODE -ne 0) { throw "Docker Compose v2 is required." }
    & docker info *> $null
    if ($LASTEXITCODE -ne 0) { throw "Docker Desktop is installed, but its Linux container engine is not ready." }
}

function Invoke-ApmInstall {
    # Deploys the APM-managed agent skills from apm.yml / apm.lock.yaml into the
    # tool folders such as .claude/skills, .agents/skills, .kiro/skills and .opencode.
    $ErrorActionPreference = "Continue"
    if (-not (Get-Command apm -ErrorAction SilentlyContinue)) {
        throw "Agent Package Manager (apm) is required. Install it following the instructions at https://microsoft.github.io/apm/quickstart/, then rerun setup."
    }
    Push-Location $Root
    try {
        & apm install
        if ($LASTEXITCODE -ne 0) { throw "apm install failed with exit code $LASTEXITCODE." }
    }
    finally { Pop-Location }
}

function Assert-Openspec {
    # apm.yml deploys the Fission-AI/OpenSpec skills, but they shell out to the
    # openspec CLI, which apm install does not provide.
    $ErrorActionPreference = "Continue"
    if (-not (Get-Command openspec -ErrorAction SilentlyContinue)) {
        throw "OpenSpec CLI is required for the spec-driven workflow skills. Install it following the instructions at https://github.com/Fission-AI/OpenSpec, then rerun setup."
    }
}

function Assert-Graphify {
    # apm.yml deploys the Graphify-Labs/graphify skill, but it shells out to the
    # graphify CLI, which apm install does not provide.
    $ErrorActionPreference = "Continue"
    if (-not (Get-Command graphify -ErrorAction SilentlyContinue)) {
        throw "graphify CLI is required for the graphify skill. Install it following the instructions at https://github.com/Graphify-Labs/graphify, then rerun setup."
    }
}

function New-HexSecret([int]$Bytes = 32) {
    $buffer = New-Object byte[] $Bytes
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buffer)
    return -join ($buffer | ForEach-Object { $_.ToString("x2") })
}

function New-LocalPassword {
    return (New-HexSecret 12).Substring(0, 20)
}

function Initialize-Environment {
    $templatePath = Join-Path $Root ".env.example"
    $wasNew = -not (Test-Path $EnvFile)

    # Preserve any existing .env values, then fill in keys introduced by newer
    # templates. Existing values always win over template defaults.
    $map = [ordered]@{}
    foreach ($path in @($EnvFile, $templatePath)) {
        if (-not (Test-Path $path)) { continue }
        foreach ($line in [IO.File]::ReadAllLines($path)) {
            if ($line.Trim() -eq "" -or $line -match "^\s*#") { continue }
            $idx = $line.IndexOf("=")
            if ($idx -le 0) { continue }
            $key = $line.Substring(0, $idx).Trim()
            if (-not $map.Contains($key)) { $map[$key] = $line.Substring($idx + 1).Trim() }
        }
    }

    $changed = $false

    # Generate fresh secrets for any key that is missing or still a placeholder.
    foreach ($key in @("SESSION_SECRET", "INTERNAL_TOKEN", "LOCAL_DEMO_PASSWORD", "POSTGRES_PASSWORD", "RABBITMQ_PASSWORD", "MINIO_ROOT_PASSWORD", "S3_SECRET_KEY", "TELEGRAM_WEBHOOK_SECRET")) {
        $current = ""
        if ($map.Contains($key)) { $current = $map[$key] }
        if ($current -eq "" -or $current -eq "generated-by-setup") {
            switch ($key) {
                "LOCAL_DEMO_PASSWORD" { $map[$key] = New-LocalPassword }
                "POSTGRES_PASSWORD"   { $map[$key] = New-HexSecret 20 }
                "RABBITMQ_PASSWORD"   { $map[$key] = New-HexSecret 20 }
                "MINIO_ROOT_PASSWORD" { $map[$key] = New-HexSecret 20 }
                "S3_SECRET_KEY"       { $map[$key] = New-HexSecret 20 }
                default               { $map[$key] = New-HexSecret 32 }
            }
            $changed = $true
        }
    }

    # Keep the credential URLs in sync with the generated passwords.
    $db = $map["POSTGRES_PASSWORD"]
    $mq = $map["RABBITMQ_PASSWORD"]
    if ($map.Contains("DATABASE_URL") -and $map["DATABASE_URL"] -match ":generated@postgres") {
        $map["DATABASE_URL"] = $map["DATABASE_URL"].Replace("securehub:generated@postgres", "securehub:$db@postgres")
        $changed = $true
    }
    if ($map.Contains("RABBITMQ_URL") -and $map["RABBITMQ_URL"] -match ":generated@rabbitmq") {
        $map["RABBITMQ_URL"] = $map["RABBITMQ_URL"].Replace("securehub:generated@rabbitmq", "securehub:$mq@rabbitmq")
        $changed = $true
    }

    if ($changed -or $wasNew) {
        $lines = foreach ($entry in $map.GetEnumerator()) { "$($entry.Key)=$($entry.Value)" }
        [IO.File]::WriteAllText($EnvFile, ($lines -join "`n") + "`n", (New-Object Text.UTF8Encoding($false)))
    }

    if ($wasNew) {
        Write-Host "Created .env. Local login: owner@demo.local / $($map['LOCAL_DEMO_PASSWORD'])"
        Write-Warning "The password is shown once. Store it securely; .env is excluded from Git."
    }
}

function Get-GitAutoCrlf {
    $ErrorActionPreference = "Continue"
    if (-not (Get-Command git -ErrorAction SilentlyContinue)) { return $null }
    $value = & git config --get core.autocrlf 2>$null
    if ($null -eq $value) { return "" }
    return "$value".Trim().ToLowerInvariant()
}

function Set-GitLineEndings {
    # Git for Windows defaults to core.autocrlf=true, which rewrites LF to CRLF
    # in every clone, including the ones `apm install` makes. The rewritten
    # files no longer match the content hashes in apm.lock.yaml, so APM aborts
    # with "Content hash mismatch". `input` keeps LF on checkout and still
    # converts CRLF to LF on commit.
    $ErrorActionPreference = "Continue"
    if ((Get-GitAutoCrlf) -ne "true") { return }
    & git config --global core.autocrlf input
    if ($LASTEXITCODE -ne 0) { throw "Could not set git core.autocrlf to input." }
    Write-Host "Set git core.autocrlf=input globally so apm install matches apm.lock.yaml."
}

function Invoke-Migrations {
    $ErrorActionPreference = "Continue"
    $ready = $false
    for ($attempt = 1; $attempt -le 60; $attempt++) {
        # Invoke pg_isready directly so PowerShell never has to pass a nested
        # shell expression containing quotes and command substitution.
        & docker compose -f $BaseComposeFile -f $LocalComposeFile --env-file $EnvFile exec -T postgres pg_isready -U securehub -d securehub *> $null
        if ($LASTEXITCODE -eq 0) {
            $ready = $true
            break
        }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) {
        & docker compose -f $BaseComposeFile -f $LocalComposeFile --env-file $EnvFile logs --tail=100 postgres 2>&1 |
            ForEach-Object { if ($_ -is [System.Management.Automation.ErrorRecord]) { $_.Exception.Message } else { $_ } }
        throw "PostgreSQL did not become ready within 60 seconds."
    }
    Get-ChildItem (Join-Path $Root "backend/database/migrations/*.sql") | Sort-Object Name | ForEach-Object {
        $migrationOutput = Get-Content -Raw $_.FullName | & docker compose -f $BaseComposeFile -f $LocalComposeFile --env-file $EnvFile exec -T postgres psql -v ON_ERROR_STOP=1 -U securehub -d securehub 2>&1
        if ($LASTEXITCODE -ne 0) {
            $migrationOutput | Out-String | Write-Host
            throw "Database migration failed: $($_.Name)"
        }
    }
    Write-Host "Database migrations applied."
}

function Show-Doctor {
    $ErrorActionPreference = "Continue"
    Write-Host "SecureHub doctor"
    Write-Host "OS: Windows $([Environment]::OSVersion.Version)"
    Write-Host "PowerShell: $($PSVersionTable.PSVersion)"
    if (Get-Command docker -ErrorAction SilentlyContinue) {
        & docker version --format '[ok] Docker client {{.Client.Version}} server {{.Server.Version}}'
        & docker compose version
        if ($LASTEXITCODE -ne 0) { Write-Warning "Docker Desktop or Compose is not ready." }
    } else { Write-Warning "Docker Desktop is missing." }
    # AI is optional: probe the OpenAI-compatible endpoint the way ai-analysis does (host view of AI_BASE_URL).
    $aiUrl = if ($env:AI_HOST_URL) { $env:AI_HOST_URL } else { "http://localhost:11434/v1" }
    $aiModel = if ($env:AI_MODEL) { $env:AI_MODEL } else { "qwen2.5-coder:7b" }
    try {
        $models = Invoke-RestMethod -Uri "$aiUrl/models" -TimeoutSec 3
        Write-Host "[ok] AI endpoint $aiUrl"
        if (@($models.data | ForEach-Object { $_.id }) -contains $aiModel) { Write-Host "[ok] AI model $aiModel" }
        else { Write-Warning "AI model $aiModel is not listed by the endpoint." }
    } catch { Write-Host "[optional] No AI endpoint at $aiUrl; AI features stay unavailable until AI_BASE_URL points at an OpenAI-compatible server." }
    $autoCrlf = Get-GitAutoCrlf
    if ($null -eq $autoCrlf) { Write-Warning "Git is missing." }
    elseif ($autoCrlf -eq "true") { Write-Warning "git core.autocrlf=true makes apm install fail with a content hash mismatch. Run setup, or: git config --global core.autocrlf input" }
    else { Write-Host "[ok] git core.autocrlf=$(if ($autoCrlf) { $autoCrlf } else { 'unset' })" }
    # The Graphify-Labs/graphify graphify skill queries the project knowledge graph via the CLI.
    $graphifyCommand = Get-Command graphify -ErrorAction SilentlyContinue
    if ($null -ne $graphifyCommand) {
        & graphify --version
        if ($LASTEXITCODE -ne 0) { Write-Warning "graphify CLI found, but its version check failed." }
    } else { Write-Warning "graphify CLI is not installed. The graphify skill needs it; install it following the instructions at https://github.com/Graphify-Labs/graphify." }
    # The Fission-AI/OpenSpec skills deployed by apm.yml shell out to the openspec CLI.
    if (Get-Command openspec -ErrorAction SilentlyContinue) {
        & openspec --version
        if ($LASTEXITCODE -ne 0) { Write-Warning "openspec CLI found, but its version check failed." }
    } else { Write-Warning "openspec CLI is not installed. The OpenSpec skills need it; install it from https://github.com/Fission-AI/OpenSpec." }
    $drive = Get-PSDrive -Name ([IO.Path]::GetPathRoot($Root).TrimEnd('\').TrimEnd(':'))
    Write-Host ("Free disk: {0:N1} GB" -f ($drive.Free / 1GB))
}

function Confirm-Destructive([string]$Prompt) {
    if ((Read-Host "$Prompt Type yes") -ne "yes") { throw "Cancelled." }
}

switch ("$Command`:$Action") {
    "setup:" {
        Assert-Docker; Set-GitLineEndings; Initialize-Environment; Invoke-ApmInstall; Assert-Openspec; Assert-Graphify
        Invoke-Compose -ComposeCommand @("up", "-d", "postgres")
        Invoke-Migrations
        Invoke-Compose -ComposeCommand @("up", "-d", "--build", "--remove-orphans")
        Invoke-Compose -ComposeCommand @("run", "--rm", "acceptance")
    }
    "doctor:" { Show-Doctor }
    "local:up" {
        Assert-Docker; Initialize-Environment
        Invoke-Compose -ComposeCommand @("up", "-d", "postgres")
        Invoke-Migrations
        Invoke-Compose -ComposeCommand @("up", "-d", "--build", "--remove-orphans")
    }
    "local:down" { Assert-Docker; Invoke-Compose -ComposeCommand @("down", "--remove-orphans") }
    "local:status" { Assert-Docker; Invoke-Compose -ComposeCommand @("ps") }
    "local:logs" { Assert-Docker; Invoke-Compose -ComposeCommand @("logs", "-f", "--tail=200") }
    "local:test" { Assert-Docker; Invoke-Compose -ComposeCommand @("run", "--rm", "acceptance") }
    "local:backup" {
        Assert-Docker
        $backupDirectory = Join-Path $Root "backups"
        New-Item -ItemType Directory -Force $backupDirectory | Out-Null
        $backup = Join-Path $backupDirectory ("db-{0}.sql" -f (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ"))
        Invoke-Compose -ComposeCommand @("exec", "-T", "postgres", "sh", "-c", "pg_dump -U securehub securehub > /tmp/securehub-backup.sql")
        Invoke-Compose -ComposeCommand @("cp", "postgres:/tmp/securehub-backup.sql", $backup)
        Invoke-Compose -ComposeCommand @("exec", "-T", "postgres", "rm", "-f", "/tmp/securehub-backup.sql")
        Write-Host "Created $backup"
    }
    "local:restore" {
        Assert-Docker
        if (-not $File -or -not (Test-Path $File)) { throw "Usage: .\scripts\local_setup\securehub.ps1 local restore PATH_TO_SQL" }
        Confirm-Destructive "Restore this SQL file into the local database?"
        $restorePath = (Resolve-Path $File).Path
        Invoke-Compose -ComposeCommand @("cp", $restorePath, "postgres:/tmp/securehub-restore.sql")
        Invoke-Compose -ComposeCommand @("exec", "-T", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-U", "securehub", "-d", "securehub", "-f", "/tmp/securehub-restore.sql")
        Invoke-Compose -ComposeCommand @("exec", "-T", "postgres", "rm", "-f", "/tmp/securehub-restore.sql")
    }
    "local:reset" {
        Assert-Docker
        Confirm-Destructive "Delete all SecureHub local Docker volumes?"
        Invoke-Compose -ComposeCommand @("down", "-v", "--remove-orphans")
    }
    "configure:integrations" {
        Initialize-Environment
        Write-Host "Edit $EnvFile to configure AI, Telegram, authentication, GitHub, and storage integrations. Never commit it."
    }
    default {
        Write-Host "Usage:"
        Write-Host "  .\scripts\local_setup\securehub.ps1 setup"
        Write-Host "  .\scripts\local_setup\securehub.ps1 doctor"
        Write-Host "  .\scripts\local_setup\securehub.ps1 configure integrations"
        Write-Host "  .\scripts\local_setup\securehub.ps1 local {up|down|status|logs|test|backup|restore|reset}"
    }
}
