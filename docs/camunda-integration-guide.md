# Camunda 8 integration guide

How this platform talks to Camunda 8, written so that a person or an AI assistant can repeat the
integration in another code base. Everything here is implemented and tested in this
repository; file paths are relative to `engine-service/src/main/java/com/orchestration/platform/engine/`.
Local set-up of Camunda itself is in [camunda.md](camunda.md).

## The idea in five points

1. **The UI never calls Camunda.** Screens and apps call the platform's own API (`/api/tasks`,
   `/api/cases`, `/api/engine`, `/api/policies`). The backend calls Camunda.
2. **One interface, one adapter per engine.** The backend codes against `port/WorkflowEngine` and
   `port/ModelEngine`. `camunda/` implements them for Camunda 8; `flowable/` for the embedded engine.
   `platform.engine=camunda|flowable` picks one.
3. **Camunda is called over plain HTTP**, its Orchestration Cluster REST API under `/v2`. There is no
   Camunda Java client, Spring starter or gRPC in the code: one class, `camunda/CamundaClient`, does all HTTP.
4. **Work done by our own code is a job worker.** A BPMN service task names a job type; a thread in the
   backend long-polls Camunda for jobs of that type, runs a Java handler and reports the result.
5. **Rules the engine cannot express live in the platform.** Four-eyes (maker is not checker) is a
   `port/TaskGuard` checked in `/api/tasks/{id}/complete` before Camunda is told the task is done.

```
Browser / end-user app
   │  /api/tasks  /api/cases  /api/engine  /api/policies        (engine-neutral JSON)
   ▼
engine-service
   cases/TaskController, CaseController ──► port/WorkflowEngine ──► camunda/CamundaWorkflowEngine ─┐
   policies/PolicyService               ──► port/ModelEngine    ──► camunda/CamundaModelEngine    ├─► camunda/CamundaClient ──HTTP──► Camunda 8  /v2
   policies/PolicyWorkflow (JobHandler beans) ◄── camunda/CamundaJobRunner (long poll) ────────────┘
```

## Files to copy

| Copy | What it is | Depends on |
|---|---|---|
| `port/` | `WorkflowEngine`, `ModelEngine`, `JobHandler`, `TaskGuard`, `EngineException`, `EngineErrors` | Spring Web only |
| `camunda/CamundaClient.java` | HTTP to `/v2`: get, post, patch, put, delete, paged search, multipart deploy, `settle` | JDK `HttpClient`, Jackson |
| `camunda/CamundaWorkflowEngine.java` | cases and tasks on Camunda | `CamundaClient` |
| `camunda/CamundaModelEngine.java` | deploy, evaluate, evaluate an undeployed DMN | `CamundaClient` |
| `camunda/CamundaJobRunner.java` | runs every `JobHandler` bean as a job worker | `CamundaClient` |
| `cases/TaskController.java`, `CaseController.java`, `EngineController.java` | the neutral REST API | `port/`, and `ProjectContext` for the project header |
| `src/test/.../CamundaWorkflowEngineIT.java` | the contract: one case walked through every operation | a running Camunda |

Jackson here is version 3 (`tools.jackson`, `asString()`); on Jackson 2 change the imports to
`com.fasterxml.jackson` and `asString` to `asText`. Nothing else is version-specific.

## Configuration

| Property | Meaning | Local value |
|---|---|---|
| `platform.engine` | `camunda` or `flowable` (default) | env `PLATFORM_ENGINE=camunda` |
| `platform.camunda.url` | base URL of the cluster, without `/v2` | `http://localhost:8088` |
| `platform.camunda.token` | bearer token (OIDC) when the API is protected | empty |
| `platform.camunda.username` / `password` | basic auth, when that is what the cluster uses | empty |

A local Camunda 8 Run has an open API. A bank cluster uses OIDC: obtain a token with the client-credentials
flow and pass it as `platform.camunda.token`; add refresh in `CamundaClient` (one place: where the
`Authorization` header is built).

## Vocabulary: platform word to Camunda word

| Platform | Camunda 8 | Note |
|---|---|---|
| case, case id | process instance, `processInstanceKey` | keys are numbers sent as strings |
| task, task id | user task, `userTaskKey` | only Camunda user tasks (`<zeebe:userTask/>`), not job-worker user tasks |
| process key | `processDefinitionId` (the BPMN process id) | Camunda's naming is the reverse of Flowable's |
| process version id | `<processDefinitionId>:<version>:<processDefinitionKey>` | built by the adapter so the UI can read the key before the first colon |
| form key | `externalFormReference` of the task, else `formKey` | our forms are not Camunda forms; the task only names one |
| candidate group, assignee | `candidateGroups`, `assignee` | set in BPMN with `zeebe:assignmentDefinition` |
| project | tag `project:<key>` on the instance | tags are inherited by its user tasks; real tenants need multi-tenancy enabled |
| case variable | variable whose `scopeKey` equals the `processInstanceKey` | deeper scopes are step-local |
| who started it | variable `initiator` | Camunda does not record a starter |
| cancel reason | variable `cancelReason`, set just before cancelling | Camunda keeps no reason |

## Every call the adapter makes

All paths are under `{platform.camunda.url}/v2`. Search bodies are `{"filter": {...}, "sort": [{"field","order"}], "page": {"from","limit"}}`
and answer `{"items": [...]}`.

### Tasks (`CamundaWorkflowEngine`)

| Operation | Call |
|---|---|
| open tasks of a queue | `POST /user-tasks/search` filter `{state:"CREATED", candidateGroup, assignee:{"$exists":false}, tags:["project:x"]}`, sort `creationDate DESC` |
| tasks of a person | same, filter `{state:"CREATED", assignee}` |
| one task | `GET /user-tasks/{key}` |
| data for the task's form | `POST /user-tasks/{key}/effective-variables/search` |
| pick up | `POST /user-tasks/{key}/assignment` `{"assignee","allowOverride":false}` |
| put back | `DELETE /user-tasks/{key}/assignee` |
| complete | `POST /user-tasks/{key}/completion` `{"variables":{...}}` |
| due date, priority | `PATCH /user-tasks/{key}` `{"changeset":{"dueDate","priority"}}` |
| finished tasks | `POST /user-tasks/search` filter `{state:"COMPLETED"}`, sort `completionDate DESC` |

### Cases (`CamundaWorkflowEngine`)

| Operation | Call |
|---|---|
| start | `POST /process-instances` `{"processDefinitionId","variables","tags":["project:x"]}` |
| list | `POST /process-instances/search` filter `{processDefinitionId, tags, state:{"$in":[...]}}`; states `ACTIVE`, `SUSPENDED`, `COMPLETED`, `TERMINATED` |
| one case | `GET /process-instances/{key}` |
| variables of many cases | one `POST /variables/search` filter `{processInstanceKey:{"$in":[...]}}`, keep those with `scopeKey == processInstanceKey` |
| steps of a case | `POST /element-instances/search` filter `{processInstanceKey}`; drop the element of type `PROCESS` |
| steps in progress | `POST /element-instances/search` filter `{state:"ACTIVE", processDefinitionId}` |
| deployed processes | `POST /process-definitions/search`, sort `version DESC`, keep the first per process id |
| BPMN of a version | `GET /process-definitions/{key}/xml` |
| suspend / resume | `POST /process-instances/{key}/suspension` / `/resumption` |
| cancel | `PUT /element-instances/{key}/variables` (the reason), then `POST /process-instances/{key}/cancellation` |
| delete from history | `POST /process-instances/{key}/deletion` (asynchronous) |
| move to another step | `POST /process-instances/{key}/modification` `{"moveInstructions":[{"sourceElementInstruction":{"sourceType":"byId","sourceElementId"},"targetElementId"}]}` |
| messages it waits for | `POST /message-subscriptions/search` filter `{processInstanceKey, messageSubscriptionState:"CREATED"}` |
| send a message | `POST /messages/correlation` `{"name","correlationKey","variables"}`, the key taken from the subscription |

### Models and rules (`CamundaModelEngine`)

| Operation | Call |
|---|---|
| deploy BPMN, DMN | `POST /deployments`, multipart, one part named `resources` per file; all or nothing |
| evaluate a decision | `POST /decision-definitions/evaluation` `{"decisionDefinitionId","variables"}`; answer has `output` (JSON text) and `evaluatedDecisions[].matchedRules[].ruleIndex` |
| test an undeployed DMN | deploy a copy with every id prefixed `draft_<random>_`, evaluate, then `POST /resources/{decisionRequirementsKey}/deletion` |

### Job workers (`CamundaJobRunner`)

| Step | Call |
|---|---|
| ask for work (long poll) | `POST /jobs/activation` `{"type","worker","timeout":<ms>,"maxJobsToActivate":1,"requestTimeout":20000}` |
| done | `POST /jobs/{jobKey}/completion` `{"variables":{...}}` |
| failed | `POST /jobs/{jobKey}/failure` `{"retries":<left>,"retryBackOff":15000,"errorMessage"}`; at 0 retries Camunda raises an incident, visible in Operate |

A handler is any Spring bean implementing `port/JobHandler`:

```java
@Bean
JobHandler deployPolicyRules(PolicyService policies) {
    return new JobHandler() {
        public String type() { return "policy.deploy-rules"; }          // = zeebe:taskDefinition type
        public Map<String, Object> handle(Job job) {                     // returned values become case variables
            return policies.deploy(job.text("policyVersionId"), job.text("checker"), job.text("rulesHash"), job.text("reviewComment"));
        }
    };
}
```

## Things that will bite

Each of these cost a failed run here; the adapter already handles them.

1. **Searches lag the engine.** Reads come from secondary storage, about a second behind. After every
   command the adapter calls `CamundaClient.settle(...)`: it polls until a read shows the change (6 s cap).
   Without it, a screen that reloads after a click shows the old state.
2. **A step can run before your own bookkeeping.** When a user task completes, the next service task's job
   may be activated before your code after the completion call has run. Take what the job needs from the
   job's variables (set in the completion), not from a status your code writes afterwards.
3. **Times come with the server's offset** (`2030-01-15T04:00:00.000-05:00`). The adapter converts to UTC.
4. **`isLatestVersion` on the process-definition search** forbids `from` paging and most sort fields.
   Search all, sort by version, keep the first per id.
5. **Variable values are JSON text**, and long ones are cut (`isTruncated`); fetch the full value with
   `GET /variables/{variableKey}`.
6. **A DMN table reads another table's answer by that decision's id**: `clientRegion` for a single output,
   `regulatoryRegime.regime` for one of several. Renaming a decision id means renaming those references.
7. **Decision ids are global on a cluster.** Two policies must not share a table id; the platform checks
   this before a version can be submitted.
8. **The DMN file's own id identifies the rules file** (the decision requirements graph). Deploying a file
   with the same id creates new versions of its tables; the platform uses the policy key as that id and
   refuses an edit that changes it.
9. **History deletion is a background batch**; the case is still readable for some seconds.
10. **Camunda's port.** Camunda 8 Run defaults to 8080; this platform's backend uses 8080, so Camunda runs on 8088.
11. **Errors are problem documents**: status plus `detail`. `CamundaClient` maps 404, 409 and 400 to
    `EngineException.NotFound`, `.Conflict` and `IllegalArgumentException`; `EngineErrors` turns them into
    the platform's `{"message"}` answers.

## BPMN for Camunda (what differs from Flowable)

Namespace `xmlns:zeebe="http://camunda.org/schema/zeebe/1.0"`; expressions are FEEL and start with `=`.

| Need | Flowable | Camunda 8 |
|---|---|---|
| human task | `<userTask flowable:candidateGroups="G" flowable:formKey="f"/>` | `<userTask><extensionElements><zeebe:userTask/><zeebe:assignmentDefinition candidateGroups="G" assignee="=maker"/><zeebe:formDefinition externalReference="f"/></extensionElements></userTask>` |
| step done by our code | `flowable:delegateExpression` or external worker topic | `<serviceTask><extensionElements><zeebe:taskDefinition type="policy.deploy-rules" retries="1"/></extensionElements></serviceTask>` |
| rules step | `flowable:type="dmn"` with a decision key field | `<businessRuleTask><extensionElements><zeebe:calledDecision decisionId="bookingPoint" resultVariable="booking"/></extensionElements></businessRuleTask>` |
| condition | `${decision == 'APPROVE'}` (JUEL) | `=decision = "APPROVE"` (FEEL) |
| message wait | `<message name="m"/>` | plus `<zeebe:subscription correlationKey="=reference"/>` on the message |
| version label | none | `<zeebe:versionTag value="NCM-MKT-014 v2"/>` on a decision or process |

A complete working example: `engine-service/src/main/resources/policies/policy-to-rules.bpmn`.

## Steps to integrate in another code base

1. Run Camunda and confirm `GET {url}/v2/topology` answers.
2. Copy `port/` and `camunda/`; add the three controllers or map your existing agnostic API onto
   `WorkflowEngine` (the method names say what each must do; the record shapes are the JSON the UI gets).
3. Set `platform.engine=camunda` and `platform.camunda.url`. Add the token when the cluster is protected.
4. Copy `CamundaWorkflowEngineIT` and make it pass. It deploys a small process and walks start, queue,
   pick up, change, suspend, complete, message, move, cancel and delete; a green run means the adapter and
   the cluster agree.
5. Convert processes to the Camunda dialect (table above) and deploy them with `ModelEngine.deploy`.
6. Turn each piece of Java a process calls into a `JobHandler` bean with the job type the diagram names.
7. Put any who-may-do-this rule in a `TaskGuard` bean; do not rely on the screen hiding a button.
8. Keep Operate open while testing: an incident there carries the error message of the failed job.

## What is built on it here

The policy workflow (`policies/`, [usecases/policy-to-rules/README.md](../usecases/policy-to-rules/README.md)):
a policy PDF is read into one DMN file of linked tables, reviewed by a maker, approved by another person
and deployed by the `policyToRules` process, with document versions. It uses every part above: start a case,
user tasks with external forms, two job handlers, a task guard, draft evaluation and deployment.

## Not done here

| Gap | Where it would go |
|---|---|
| OIDC token refresh | `CamundaClient`, where the `Authorization` header is set |
| Projects as real Camunda tenants | `CamundaWorkflowEngine`: replace the tag with `tenantId` once multi-tenancy is on |
| The model registry's deploy and test screens on Camunda | make `models/ModelController` use `ModelEngine` |
| The five earlier use cases, their connectors and the Python agents | convert the BPMN; connectors and agents become `JobHandler`s |
| A process editor that writes the Camunda dialect | `platform-ui/src/modeler` (a zeebe moddle next to the flowable one) |
| Incidents in the platform's own screens | `POST /incidents/search`, `POST /incidents/{key}/resolution`; today they are seen in Operate |
