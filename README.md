# Orchestration Platform

An open-source process and decision orchestration platform: business analysts change workflows and rules
without code, developers plug in systems and AI agents, and everything runs on standard BPMN, DMN and CMMN.

| Part | What it is |
|---|---|
| `engine-service` | Spring Boot 4 + Flowable 8 (process, rules and case engines) with REST APIs |
| `platform-ui` | React + MUI front end: process editor, rules editor, work queue |
| `usecases` | Demo use cases (models, rules, sample data). All data is synthetic. |
| `docs` | Plans and findings |

## Run it locally

Needs Java 21 and Node 22. No database or Docker needed yet: the engine uses a local H2 file.

```bash
# 1. Engine (http://localhost:8080)
cd engine-service
./mvnw spring-boot:run

# 2. UI (http://localhost:5173)
cd platform-ui
npm install
npm run dev
```

In the UI: open **Rules** and press Deploy, open **Process** and press Deploy, then use **Work queue**
to submit credit requests and watch them land in the right approver queue.

## Status

Phase 0 (technical spike) is done. See [docs/phase-0-findings.md](docs/phase-0-findings.md).
The REST API is unsecured for now; login (Keycloak / OIDC) arrives in Phase 1.
