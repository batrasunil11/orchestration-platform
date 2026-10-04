# Starts everything for a local demo: engine (http://localhost:8080), UI (http://localhost:5173) and the two AI agents.
# Needs Java 21, Node 22 and Python 3.10+. First run downloads Maven and npm dependencies.
# A thin wrapper around scripts\dev.ps1, which also stops, restarts, shows status and logs:
#   .\scripts\start-dev.ps1                   each part in its own window
#   .\scripts\start-dev.ps1 stop              anything you pass is handed to dev.ps1 (stop, restart engine, status, ...)
if ($args.Count -gt 0) { & "$PSScriptRoot\dev.ps1" @args } else { & "$PSScriptRoot\dev.ps1" start all -Windows }
