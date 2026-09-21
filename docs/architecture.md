# Architecture

## Components

```
 Browser (React + MUI)                     engine-service (Spring Boot 4, Java 21)
 ┌──────────────────────────┐   REST      ┌───────────────────────────────────────────┐
 │ Inbox + forms (RJSF)     │ ─────────▶  │ /api/models   platform API                │
 │ Start a case             │             │   validate · translate · test · deploy    │
 │ Process editor (bpmn-js) │             │   model registry (versions, source files) │
 │ Rules editor (dmn-js)    │             ├───────────────────────────────────────────┤
 │ Dashboard (MUI X Charts) │             │ Flowable 8 engines: BPMN · DMN · CMMN     │
 │ Model registry           │             │   /process-api /dmn-api /external-job-api │
 └──────────────────────────┘             ├───────────────────────────────────────────┤
                                          │ Connectors (JavaDelegate → REST)          │
 agents/ (Python)                         │ Mock systems (/mock/**)                   │
 ┌──────────────────────────┐  poll/complete └─────────────────┬─────────────────────┘
 │ document review          │ ◀────────────────────────────────┘        │ JDBC
 │ settlement repair        │                                           ▼
 │ (Claude / Ollama / none) │                              PostgreSQL (H2 file locally)
 └──────────────────────────┘                              engine tables + platform_model_version
```

## How a change by an analyst reaches production

1. The analyst edits a decision table in the browser (dmn-js, FEEL syntax).
2. **Run tests** posts the table and its saved test cases to `/api/models/decisions/test`. The platform
   deploys it into a throwaway tenant, evaluates every case, deletes the tenant and returns pass/fail.
3. **Deploy** posts to `/api/models/decisions`. `DecisionTableTranslator` rewrites the FEEL cells the
   Flowable engine cannot evaluate (lists, ranges, `not(...)`) into JUEL, rejects anything it cannot
   read with the rule and column named, deploys the translated file, and records the analyst's original
   file plus the deployed file as a new version in the registry.
4. New process instances pick up the new table version at once; running instances keep the version they
   started with (the engine's normal behaviour).

Processes take the same path minus translation. A draft → review → approve → deploy lifecycle with roles
is the next step for the registry (status is always `DEPLOYED` today).

## Data

| Store | Owner | Contents |
|---|---|---|
| Engine tables (`ACT_*`, `FLW_*`) | Flowable | definitions, instances, tasks, variables, history, jobs |
| `platform_model_version` | platform | every deployed version with the author's original file |
| Domain systems | the bank | clients, trades, limits. The demo uses mock systems behind connectors. |

Process variables hold case data needed for routing and forms (ids, amounts, results of checks). Records
of truth stay in the domain systems; connectors read and write them. PostgreSQL profile: `--spring.profiles.active=postgres`
with `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`. Oracle and SQL Server are supported by Flowable
with a driver swap.

## Integration patterns

| Pattern | Used for | How |
|---|---|---|
| Connector (Java delegate → REST) | request/response systems: screening, CRM, matching | `flowable:delegateExpression="${crmConnector}"`; URL per connector in `connectors.*` properties |
| External worker | anything slow, remote, or in another language: the AI agents | `flowable:type="external-worker" flowable:topic="..."`; worker polls `/external-job-api` |
| Timer boundary events | SLAs, escalation, agent timeouts | non-interrupting timers create escalation tasks; interrupting ones cancel the AI step and fall back |
| Events (planned) | trade feed | Flowable event registry with Kafka; today the UI replays a sample feed over REST |

## AI agents

Agents are external workers. The process reaches an agent step and waits; the agent returns variables
(`docConfidence`, `docReviewSummary`, `repairSuggestion`, ...). A rules table or a person acts on them.
Two guardrails are built in: an agent's confidence can never exceed a deterministic check, and every
agent step has a timer that routes to a human if the agent is slow or down. The LLM provider is chosen
by environment variable (Claude API, local Ollama, or none), so an internal gateway is a one-line change.

## Swapping pieces for a bank environment

| Piece | Demo | Production |
|---|---|---|
| Database | H2 file | PostgreSQL / Oracle (profile + driver) |
| Users and groups | personas in the UI | Keycloak or corporate SSO via OIDC; token groups → candidate groups |
| Look and feel | `platform-ui/src/theme/theme.ts` | the bank's MUI design-system theme (one file) |
| Connector targets | `/mock/**` in the same app | real endpoints via `connectors.*Url` properties |
| LLM | none / Claude / Ollama | internal LLM gateway; same environment variables |
| Trade feed | replay button | Kafka topic → Flowable event registry |
| Engine | Flowable 8 open source | same engine; Flowable Enterprise adds support, Design, Work, Control |

## Portability of the models

Models use standard BPMN 2.0 and DMN 1.3. Flowable-specific parts are attributes in the `flowable:`
namespace: candidate groups, form keys, due dates, delegate expressions, DMN task fields, and the
external-worker task type. Alfresco Process Services (Activiti) uses the same concepts under the
`activiti:` namespace, except the external-worker task, which would become a service task calling the
agent over REST.
