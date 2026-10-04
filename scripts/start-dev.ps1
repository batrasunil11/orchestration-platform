# Starts everything for a local demo: engine (http://localhost:8080), UI (http://localhost:5173) and the two AI agents.
# Needs Java 21, Node 22 and Python 3.10+. First run downloads Maven and npm dependencies.
# Thin wrapper; use scripts\dev.ps1 to stop, restart one part, see the status or read the logs.
#   .\scripts\start-dev.ps1            each part in its own window
#   .\scripts\dev.ps1 start            the same, in the background with logs in .dev\logs
& "$PSScriptRoot\dev.ps1" start all -Windows
