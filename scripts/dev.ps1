<#
.SYNOPSIS
  Start, stop, restart and inspect the local platform: engine (8080), UI (5173), the example end-user app (5175) and the AI agents.

.DESCRIPTION
  Everything runs in the background by default, with logs in .dev\logs, so a person or a tool can restart one
  part without hunting for windows. Only the processes this script started (its pid files) and whatever
  listens on the engine or UI port are ever stopped; nothing else on the machine is touched.

.EXAMPLE
  .\scripts\dev.ps1 start                 # engine, UI and agents in the background, waits until they answer
  .\scripts\dev.ps1 restart engine        # after a change to the Java code
  .\scripts\dev.ps1 start app             # the example end-user application on 5175
  .\scripts\dev.ps1 restart engine -Engine camunda   # the platform on Camunda 8 instead of the embedded engine
  .\scripts\dev.ps1 start camunda         # Camunda 8 Run on 8088 (API /v2, Operate, Tasklist); never part of 'all'
  .\scripts\dev.ps1 stop                  # everything
  .\scripts\dev.ps1 status
  .\scripts\dev.ps1 logs engine           # last lines of a log (add -Follow to keep watching)
  .\scripts\dev.ps1 start -Windows        # each part in its own visible window instead
  .\scripts\dev.ps1 clean                 # remove test leftovers (models and data sources made by the check scripts)
#>
param(
    [Parameter(Position = 0)][ValidateSet('start', 'stop', 'restart', 'status', 'logs', 'clean')][string]$Action = 'status',
    [Parameter(Position = 1)][ValidateSet('all', 'engine', 'ui', 'agents', 'app', 'camunda')][string]$Target = 'all',
    [switch]$Windows,
    [switch]$Follow,
    # which engine the platform runs cases on: flowable (embedded) or camunda (needs: start camunda)
    [ValidateSet('', 'flowable', 'camunda')][string]$Engine = ''
)

$ErrorActionPreference = 'Stop'
# the engine service reads platform.engine from this; the processes started below inherit it
if ($Engine) { $env:PLATFORM_ENGINE = $Engine }
$root = Split-Path $PSScriptRoot -Parent
$state = Join-Path $root '.dev'
$logs = Join-Path $state 'logs'
New-Item -ItemType Directory -Force -Path $logs | Out-Null

$engineUrl = 'http://localhost:8080/api/models'
$uiUrl = 'http://localhost:5173/'

# name -> how to run it; port is set for the parts that serve HTTP
$parts = [ordered]@{
    'engine'          = @{ Group = 'engine'; Dir = 'engine-service'; Command = '.\mvnw.cmd -q spring-boot:run'; Port = 8080; Url = $engineUrl; Wait = 180 }
    'ui'              = @{ Group = 'ui'; Dir = 'platform-ui'; Command = 'npm run dev'; Port = 5173; Url = $uiUrl; Wait = 60 }
    'app'             = @{ Group = 'app'; Dir = 'apps\example-app'; Command = 'npm run dev'; Port = 5175; Url = 'http://localhost:5175/'; Wait = 60 }
    'agent-documents' = @{ Group = 'agents'; Dir = 'agents'; Command = 'python document_review_agent.py'; Script = 'document_review_agent.py'; Port = 0; Url = $null; Wait = 0 }
    'agent-settlement' = @{ Group = 'agents'; Dir = 'agents'; Command = 'python settlement_repair_agent.py'; Script = 'settlement_repair_agent.py'; Port = 0; Url = $null; Wait = 0 }
    'agent-assessment' = @{ Group = 'agents'; Dir = 'agents'; Command = 'python assessment_draft_agent.py'; Script = 'assessment_draft_agent.py'; Port = 0; Url = $null; Wait = 0 }
}

# Camunda 8 Run, unpacked under .dev\camunda (see docs/camunda.md). It starts and stops through its own
# launcher, and only when asked for by name: 'all' is the platform itself.
$camundaPort = 8088
$camundaHome = Get-ChildItem (Join-Path $state 'camunda') -Directory -Filter 'c8run-*' -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
$parts['camunda'] = @{ Group = 'camunda'; Port = $camundaPort; Url = "http://localhost:$camundaPort/v2/topology"; Wait = 240 }

function Select-Parts {
    $parts.Keys | Where-Object { if ($Target -eq 'all') { $parts[$_].Group -ne 'camunda' } else { $parts[$_].Group -eq $Target } }
}

function Invoke-Camunda([string[]]$arguments) {
    if (-not $camundaHome) { throw 'Camunda 8 Run is not installed: unpack it under .dev\camunda (docs/camunda.md).' }
    $log = Join-Path $logs 'camunda.log'
    Push-Location $camundaHome.FullName
    # cmd does the redirect: PowerShell 5 turns a native program's stderr lines into errors
    try { & cmd /c "c8run.exe $($arguments -join ' ') >> `"$log`" 2>&1" } finally { Pop-Location }
}

function Test-Url($url) {
    try { (Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3).StatusCode -lt 500 } catch { $false }
}

function Get-PidFile($name) { Join-Path $state "$name.pid" }

function Get-ListenerPids($port) {
    if (-not $port) { return @() }
    @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)
}

function Stop-Tree($processId) {
    if ($processId -and (Get-Process -Id $processId -ErrorAction SilentlyContinue)) {
        & taskkill.exe /PID $processId /T /F 2>&1 | Out-Null
    }
}

# Python processes running an agent script, found by command line so strays and duplicates are caught too
function Get-AgentPids($part) {
    if (-not $part.Script) { return @() }
    @(Get-AgentProcesses $part | Select-Object -ExpandProperty ProcessId)
}

# Python on Windows often runs as a launcher plus the real interpreter; count one agent per launcher/real pair
function Get-AgentProcesses($part) {
    $all = @(Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like "*$($part.Script)*" })
    $all
}

function Get-AgentCount($part) {
    $all = @(Get-AgentProcesses $part)
    $ids = @($all | Select-Object -ExpandProperty ProcessId)
    @($all | Where-Object { $ids -notcontains $_.ParentProcessId }).Count
}

function Stop-Part($name) {
    $part = $parts[$name]
    if ($name -eq 'camunda') { Invoke-Camunda @('stop'); return }
    $file = Get-PidFile $name
    if (Test-Path $file) {
        Stop-Tree ([int](Get-Content $file -ErrorAction SilentlyContinue | Select-Object -First 1))
        Remove-Item $file -Force -ErrorAction SilentlyContinue
    }
    # Whatever still listens on this part's port is the platform's own (the engine or the dev server)
    foreach ($listener in (Get-ListenerPids $part.Port)) { Stop-Tree $listener }
    foreach ($agent in (Get-AgentPids $part)) { Stop-Tree $agent }
}

function Start-Part($name) {
    $part = $parts[$name]
    if ($part.Port -and (Get-ListenerPids $part.Port).Count -gt 0) {
        Write-Host ("  {0,-17} already running on port {1}" -f $name, $part.Port)
        return
    }
    if ($name -eq 'camunda') {
        # the bundled connectors runtime is left out: the platform's own connectors and workers do that job
        Invoke-Camunda @('start', '--port', "$camundaPort", '--no-browser', '--disable-connectors', '--detached')
        Write-Host ("  {0,-17} started, log .dev\logs\camunda.log" -f $name)
        return
    }
    if ($part.Script -and (Get-AgentPids $part).Count -gt 0) {
        Write-Host ("  {0,-17} already running" -f $name)
        return
    }
    $dir = Join-Path $root $part.Dir
    if ($name -eq 'ui' -and -not (Test-Path (Join-Path $dir 'node_modules'))) { $part.Command = 'npm install; npm run dev' }
    $log = Join-Path $logs "$name.log"
    if ($Windows) {
        $inner = "`$host.UI.RawUI.WindowTitle = '$name'; Set-Location '$dir'; $($part.Command)"
        $p = Start-Process powershell -ArgumentList '-NoExit', '-Command', $inner -PassThru
    } else {
        # cmd does the redirect, so the log is written even when this script has finished
        $p = Start-Process cmd -ArgumentList '/c', "$($part.Command) > `"$log`" 2>&1" -WorkingDirectory $dir -WindowStyle Hidden -PassThru
    }
    Set-Content -Path (Get-PidFile $name) -Value $p.Id
    Write-Host ("  {0,-17} started (pid {1}){2}" -f $name, $p.Id, $(if ($Windows) { '' } else { ", log .dev\logs\$name.log" }))
}

function Wait-Part($name) {
    $part = $parts[$name]
    if (-not $part.Url) { return }
    $deadline = (Get-Date).AddSeconds($part.Wait)
    while ((Get-Date) -lt $deadline) {
        if (Test-Url $part.Url) { Write-Host ("  {0,-17} ready  {1}" -f $name, $part.Url); return }
        Start-Sleep -Seconds 2
    }
    Write-Host ("  {0,-17} NOT answering after {1}s; see .dev\logs\{0}.log" -f $name, $part.Wait) -ForegroundColor Red
    $script:failed = $true
}

function Show-Status {
    foreach ($name in (Select-Parts)) {
        $part = $parts[$name]
        if ($part.Port) {
            $up = (Get-ListenerPids $part.Port).Count -gt 0
            $answers = $up -and (Test-Url $part.Url)
            $label = if ($answers) { 'running' } elseif ($up) { 'starting (port open, not answering yet)' } else { 'stopped' }
            Write-Host ("  {0,-17} {1,-8} port {2}" -f $name, $label, $part.Port)
        } else {
            $count = Get-AgentCount $part
            $text = 'stopped'
            if ($count -eq 1) { $text = 'running' }
            if ($count -gt 1) { $text = 'running as ' + $count + ' copies, run: dev.ps1 restart agents' }
            Write-Host ('  {0,-17} {1}' -f $name, $text)
        }
    }
}

$script:failed = $false
switch ($Action) {
    'start' {
        Write-Host 'Starting:'
        foreach ($name in (Select-Parts)) { Start-Part $name }
        foreach ($name in (Select-Parts)) { Wait-Part $name }
        if ($script:failed) { exit 1 }
        Write-Host "UI http://localhost:5173   engine http://localhost:8080   (Models > Demo content > Load the demo models once on a fresh database)"
    }
    'stop' {
        Write-Host 'Stopping:'
        foreach ($name in (Select-Parts)) { Stop-Part $name; Write-Host ("  {0,-17} stopped" -f $name) }
    }
    'restart' {
        Write-Host 'Restarting:'
        foreach ($name in (Select-Parts)) { Stop-Part $name }
        Start-Sleep -Seconds 2
        foreach ($name in (Select-Parts)) { Start-Part $name }
        foreach ($name in (Select-Parts)) { Wait-Part $name }
        if ($script:failed) { exit 1 }
    }
    'status' { Show-Status }
    'logs' {
        $names = @(Select-Parts)
        $name = if ($Target -eq 'all') { 'engine' } else { $names[0] }
        $log = Join-Path $logs "$name.log"
        if (-not (Test-Path $log)) { Write-Host "No log yet for $name (it is only written when started without -Windows)."; exit 0 }
        if ($Follow) { Get-Content $log -Tail 40 -Wait } else { Get-Content $log -Tail 60 }
    }
    'clean' {
        if (-not (Test-Url $engineUrl)) { Write-Host 'The engine is not running: .\scripts\dev.ps1 start engine' -ForegroundColor Red; exit 1 }
        Push-Location (Join-Path $root 'platform-ui')
        try { & npm run clean:tests -- --yes } finally { Pop-Location }
    }
}
