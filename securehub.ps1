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
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ComposeFile = Join-Path $Root "infrastructure/local/compose.yml"
$EnvFile = Join-Path $Root ".env"

function Invoke-Compose {
    param([string[]]$ComposeCommand)
    & docker compose -f $ComposeFile --env-file $EnvFile @ComposeCommand
    if ($LASTEXITCODE -ne 0) { throw "Docker Compose failed with exit code $LASTEXITCODE." }
}

function Assert-Docker {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw "Docker Desktop is required. Install it from https://docs.docker.com/desktop/install/windows-install/"
    }
    & docker compose version *> $null
    if ($LASTEXITCODE -ne 0) { throw "Docker Compose v2 is required." }
    & docker info *> $null
    if ($LASTEXITCODE -ne 0) { throw "Docker Desktop is installed, but its Linux container engine is not ready." }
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
    if (Test-Path $EnvFile) { return }
    $session = New-HexSecret 32
    $internal = New-HexSecret 32
    $database = New-HexSecret 20
    $rabbit = New-HexSecret 20
    $storage = New-HexSecret 20
    $telegramWebhook = New-HexSecret 32
    $localPassword = New-LocalPassword
    $template = [IO.File]::ReadAllText((Join-Path $Root ".env.example"))
    $content = $template.Replace("SESSION_SECRET=generated-by-setup", "SESSION_SECRET=$session")
    $content = $content.Replace("INTERNAL_TOKEN=generated-by-setup", "INTERNAL_TOKEN=$internal")
    $content = $content.Replace("LOCAL_DEMO_PASSWORD=generated-by-setup", "LOCAL_DEMO_PASSWORD=$localPassword")
    $content = $content.Replace("securehub:generated@postgres", "securehub:$database@postgres")
    $content = $content.Replace("securehub:generated@rabbitmq", "securehub:$rabbit@rabbitmq")
    $content = $content.Replace("S3_SECRET_KEY=generated-by-setup", "S3_SECRET_KEY=$storage")
    $content = $content.Replace("TELEGRAM_WEBHOOK_SECRET=generated-by-setup", "TELEGRAM_WEBHOOK_SECRET=$telegramWebhook")
    $content += "`nPOSTGRES_PASSWORD=$database`nRABBITMQ_PASSWORD=$rabbit`nMINIO_ROOT_PASSWORD=$storage`n"
    [IO.File]::WriteAllText($EnvFile, $content, (New-Object Text.UTF8Encoding($false)))
    Write-Host "Created .env. Local login: owner@demo.local / $localPassword"
    Write-Warning "The password is shown once. Store it securely; .env is excluded from Git."
}

function Invoke-Migrations {
    $ready = $false
    for ($attempt = 1; $attempt -le 60; $attempt++) {
        # Invoke pg_isready directly so PowerShell never has to pass a nested
        # shell expression containing quotes and command substitution.
        & docker compose -f $ComposeFile --env-file $EnvFile exec -T postgres pg_isready -U securehub -d securehub *> $null
        if ($LASTEXITCODE -eq 0) {
            $ready = $true
            break
        }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) {
        & docker compose -f $ComposeFile --env-file $EnvFile logs --tail=100 postgres
        throw "PostgreSQL did not become ready within 60 seconds."
    }
    Get-ChildItem (Join-Path $Root "backend/database/migrations/*.sql") | Sort-Object Name | ForEach-Object {
        Get-Content -Raw $_.FullName | & docker compose -f $ComposeFile --env-file $EnvFile exec -T postgres psql -v ON_ERROR_STOP=1 -U securehub -d securehub | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Database migration failed: $($_.Name)" }
    }
    Write-Host "Database migrations applied."
}

function Show-Doctor {
    Write-Host "SecureHub doctor"
    Write-Host "OS: Windows $([Environment]::OSVersion.Version)"
    Write-Host "PowerShell: $($PSVersionTable.PSVersion)"
    if (Get-Command docker -ErrorAction SilentlyContinue) {
        & docker version --format '[ok] Docker client {{.Client.Version}} server {{.Server.Version}}'
        & docker compose version
        if ($LASTEXITCODE -ne 0) { Write-Warning "Docker Desktop or Compose is not ready." }
    } else { Write-Warning "Docker Desktop is missing." }
    if (Get-Command ollama -ErrorAction SilentlyContinue) {
        Write-Host "[ok] Ollama installed"
        try {
            Invoke-RestMethod -Uri "http://localhost:11434/api/version" -TimeoutSec 3 | Out-Null
            Write-Host "[ok] Ollama service http://localhost:11434"
        } catch { Write-Warning "Ollama is installed but is not responding." }
    } else { Write-Host "[optional] Ollama is required only when AI_PROVIDER=ollama." }
    $drive = Get-PSDrive -Name ([IO.Path]::GetPathRoot($Root).TrimEnd('\').TrimEnd(':'))
    Write-Host ("Free disk: {0:N1} GB" -f ($drive.Free / 1GB))
}

function Confirm-Destructive([string]$Prompt) {
    if ((Read-Host "$Prompt Type yes") -ne "yes") { throw "Cancelled." }
}

switch ("$Command`:$Action") {
    "setup:" {
        Assert-Docker; Initialize-Environment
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
    "local:down" { Assert-Docker; Invoke-Compose -ComposeCommand @("down") }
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
        if (-not $File -or -not (Test-Path $File)) { throw "Usage: .\securehub.ps1 local restore PATH_TO_SQL" }
        Confirm-Destructive "Restore this SQL file into the local database?"
        $restorePath = (Resolve-Path $File).Path
        Invoke-Compose -ComposeCommand @("cp", $restorePath, "postgres:/tmp/securehub-restore.sql")
        Invoke-Compose -ComposeCommand @("exec", "-T", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-U", "securehub", "-d", "securehub", "-f", "/tmp/securehub-restore.sql")
        Invoke-Compose -ComposeCommand @("exec", "-T", "postgres", "rm", "-f", "/tmp/securehub-restore.sql")
    }
    "local:reset" {
        Assert-Docker
        Confirm-Destructive "Delete all SecureHub local Docker volumes?"
        Invoke-Compose -ComposeCommand @("down", "-v")
    }
    "configure:integrations" {
        Initialize-Environment
        Write-Host "Edit $EnvFile to configure AI, Telegram, authentication, GitHub, and storage integrations. Never commit it."
    }
    default {
        Write-Host "Usage:"
        Write-Host "  .\securehub.ps1 setup"
        Write-Host "  .\securehub.ps1 doctor"
        Write-Host "  .\securehub.ps1 configure integrations"
        Write-Host "  .\securehub.ps1 local {up|down|status|logs|test|backup|restore|reset}"
    }
}
