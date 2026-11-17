# Reading list: taking the Camunda and policy work into another code base

Give an AI assistant (or a new colleague) these files, in this order. Each row says what it answers.

| # | Read | For |
|---|---|---|
| 1 | [docs/camunda-integration-guide.md](camunda-integration-guide.md) | How the platform calls Camunda 8: the architecture, every `/v2` endpoint used, the platform-to-Camunda vocabulary, the pitfalls, the Flowable-to-Camunda BPMN table, and the steps to repeat it. Start here. |
| 2 | [docs/camunda.md](camunda.md) | Running Camunda 8 locally, switching the platform between engines, the four parts of the engine port. |
| 3 | [usecases/policy-to-rules/README.md](../usecases/policy-to-rules/README.md) | The policy workflow: PDF to rules tables, maker-checker, deployment, document versions, which file does what. |
| 4 | [packages/dmn-tree/README.md](../packages/dmn-tree/README.md) | The decision tree graph for any DMN file: usage, props, theming, how each hit policy is drawn. |

## The code those documents point at

| Topic | Files (under `engine-service/src/main/java/com/orchestration/platform/engine/` unless a path is given) |
|---|---|
| The contract with an engine | `port/WorkflowEngine.java`, `port/ModelEngine.java`, `port/JobHandler.java`, `port/TaskGuard.java` |
| Camunda adapter | `camunda/CamundaClient.java` (all HTTP), `camunda/CamundaWorkflowEngine.java`, `camunda/CamundaModelEngine.java`, `camunda/CamundaJobRunner.java` |
| The neutral REST API | `cases/TaskController.java`, `cases/CaseController.java`, `cases/EngineController.java` |
| The contract as a test | `engine-service/src/test/java/.../CamundaWorkflowEngineIT.java` (make this pass first in the new code base) |
| Policy workflow | `policies/PolicyService.java`, `policies/PolicyWorkflow.java`, `policies/PolicyRules.java`, `policies/ClaudePolicyExtractor.java`, `engine-service/src/main/resources/policies/policy-to-rules.bpmn` |
| Policy screens | `platform-ui/src/policies/PoliciesPage.tsx`, `platform-ui/src/policies/PolicyGraph.tsx` |
| Decision tree | `packages/dmn-tree/src/dmn.ts` (parser), `tree.ts` (table to tree), `layout.ts`, `DmnDecisionTree.tsx` |
| Client library | `packages/client/src/tasks.ts`, `cases.ts`, `policies.ts` |

## A prompt that works

> Read `docs/reading-list-for-integration.md` and the four documents it lists. Then integrate Camunda 8 into
> this code base the way `docs/camunda-integration-guide.md` describes: copy the port and the Camunda adapter,
> map our existing engine-agnostic API onto `WorkflowEngine`, and make `CamundaWorkflowEngineIT` pass against
> our cluster before changing any screen.
