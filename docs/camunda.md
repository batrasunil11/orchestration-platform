# Camunda 8 locally

Camunda 8 Run is the single-machine distribution of Camunda 8: the engine, Operate, Tasklist and an H2
database in one process. It is for development and evaluation only; production needs a Camunda licence.

## Install

1. Java 21 or later on the path (`java -version`).
2. Download `camunda8-run-8.10-windows-x86_64.zip` from
   <https://downloads.camunda.cloud/release/camunda/c8run/8.10/> (about 930 MB).
3. Unpack it under `.dev\camunda`, so that `.dev\camunda\c8run-8.10.x\c8run.exe` exists. `.dev` is not in git.

## Run

```
.\scripts\dev.ps1 start camunda      # port 8088, waits until the API answers
.\scripts\dev.ps1 status camunda
.\scripts\dev.ps1 stop camunda
```

Camunda is started only when named: `dev.ps1 start` without a target starts the platform itself. It runs on
8088 because the platform's engine-service owns 8080, and without Camunda's bundled connectors runtime.

| What | Where |
|---|---|
| Orchestration Cluster REST API | <http://localhost:8088/v2/> (no authentication locally) |
| Operate (running and finished instances, incidents) | <http://localhost:8088/operate> |
| Tasklist | <http://localhost:8088/tasklist> |
| Admin (users, groups, authorizations) | <http://localhost:8088/admin> |
| gRPC | `localhost:26500` |
| Login for the screens | `demo` / `demo` |

Data lives in `.dev\camunda\c8run-8.10.x\camunda-data`; delete that folder (Camunda stopped) for a clean engine.

## Check

```
curl http://localhost:8088/v2/topology
curl -X POST http://localhost:8088/v2/deployments -F "resources=@usecases/credit-approval-routing/dmn/approval-authority.dmn"
curl -X POST http://localhost:8088/v2/decision-definitions/evaluation -H "Content-Type: application/json" ^
  -d "{\"decisionDefinitionId\":\"approvalAuthority\",\"variables\":{\"exposureAmount\":20000000,\"internalRating\":\"A\"}}"
```

The last call answers `approverLevel: MANAGING_DIRECTOR`: the platform's rules tables are FEEL, which Camunda
evaluates as written.

## How the platform reaches an engine

The screens, `@orchestration/client` and the end-user applications call only the platform API:

| Path | What |
|---|---|
| `/api/engine` | which engine is in use and which case actions it has (`suspend`, `move`, ...) |
| `/api/tasks` | inbox queries, a task's data and candidates, pick up, put back, complete, reassign |
| `/api/cases` | start, lists, one case with its data and steps, definitions, suspend, cancel, move, messages |

Behind it, `engine-service` has one interface, `engine/port/WorkflowEngine.java`, and one adapter per engine:

| Adapter | Package | Chosen by |
|---|---|---|
| Flowable (embedded) | `engine/flowable` | `platform.engine=flowable` (the default) |
| Camunda 8 (REST `/v2`) | `engine/camunda` | `platform.engine=camunda`, `platform.camunda.url` |

```
.\scripts\dev.ps1 restart engine -Engine camunda      # the platform on Camunda
.\scripts\dev.ps1 restart engine -Engine flowable     # back to the embedded engine
```

The port has four parts, all in `engine/port`:

| Interface | What it is for | Camunda adapter |
|---|---|---|
| `WorkflowEngine` | cases and tasks | `CamundaWorkflowEngine` |
| `ModelEngine` | deploying BPMN and DMN, evaluating a decision, running an undeployed rules file | `CamundaModelEngine` |
| `JobHandler` | a process step done by the platform's Java code (a Camunda job worker, polled by `CamundaJobRunner`) | any bean of the type |
| `TaskGuard` | who may complete a task and what it needs (four-eyes), checked by the platform API | any bean of the type |

`WorkflowEngineIT` and `CamundaWorkflowEngineIT` walk the same case through the port on each engine. To take
this to another code base, copy `engine/port`, the adapter package you need and `engine/cases`; the Camunda
adapter uses no Camunda library, only HTTP (`CamundaClient`).

How the platform's words map onto Camunda: a case is a process instance, a task a Camunda user task, a
form key the task's external form reference, a project a tag `project:<key>` on the instance (Camunda
tenants need multi-tenancy switched on). Searches on Camunda trail the engine by a moment, so the adapter
waits after a command until a search shows it.

Still Flowable-only: the model registry's deploy and test (`/api/models`), the five earlier use cases (they
are written in Flowable's BPMN dialect), their connectors and the Python agents. On Camunda the platform
runs the policy workflow: see `usecases/policy-to-rules/README.md`.
