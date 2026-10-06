#!/usr/bin/env bash
# Starts engine, UI and both agents in the background (logs in ./logs). Ctrl-C stops them all.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$root/logs"

(cd "$root/engine-service" && ./mvnw -q spring-boot:run > "$root/logs/engine.log" 2>&1) &
(cd "$root/platform-ui" && { [ -d node_modules ] || npm install; } && npm run dev > "$root/logs/ui.log" 2>&1) &
(cd "$root/agents" && python document_review_agent.py > "$root/logs/agent-doc.log" 2>&1) &
(cd "$root/agents" && python settlement_repair_agent.py > "$root/logs/agent-settle.log" 2>&1) &

echo "Engine: http://localhost:8080   UI: http://localhost:5173   (logs in $root/logs)"
echo "In the UI open Models > Demo content > 'Load the demo models into this project' (as Aisha), then Start a case."
trap 'kill 0' INT TERM
wait
