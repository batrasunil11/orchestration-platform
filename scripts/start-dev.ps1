# Starts everything for a local demo, each in its own window:
#   engine (http://localhost:8080), UI (http://localhost:5173), and the two AI agents.
# Needs Java 21, Node 22 and Python 3.10+. First run downloads Maven and npm dependencies.

$root = Split-Path $PSScriptRoot -Parent

function Start-Window($title, $dir, $command) {
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$host.UI.RawUI.WindowTitle = '$title'; Set-Location '$dir'; $command"
}

Start-Window "engine-service" "$root\engine-service" ".\mvnw.cmd -q spring-boot:run"
Start-Window "platform-ui"    "$root\platform-ui"    "if (-not (Test-Path node_modules)) { npm install }; npm run dev"
Start-Window "agent: document review"   "$root\agents" "python document_review_agent.py"
Start-Window "agent: settlement repair" "$root\agents" "python settlement_repair_agent.py"

Write-Host "Engine: http://localhost:8080   UI: http://localhost:5173"
Write-Host "In the UI open Models and press 'Deploy all demo models', then Start a case."
