# Policy to rules

A policy document (a PDF) becomes rules tables on Camunda, on two people's say. Runs on Camunda only
(`platform.engine=camunda`, see [docs/camunda.md](../../docs/camunda.md)).

## What happens

1. Someone adds a policy with its PDF under **Policies** (or a new document version of an existing policy).
   The uploader is the maker.
2. The document is read into rules: one table per rule set of the policy, linked where one uses another's
   answer, each rule citing its clause, plus worked examples. The platform writes the DMN file from that.
3. The maker compares the tables with the document (shown side by side), corrects them in the rules editor,
   runs the examples and submits. Submitting needs every example to pass.
4. A second person (group `POLICY_CHECKER`) approves or returns with a reason. The maker cannot approve
   their own rules; the server refuses it, whatever the screen offers.
5. On approval the workflow deploys exactly the rules file that was submitted (its fingerprint is checked)
   and the policy's earlier version becomes superseded.

The case is the process `policyToRules` on Camunda (visible in Operate); its two human steps also show in
the Inbox with their forms.

## Versions

| What | Where it shows |
|---|---|
| Document version 1, 2, 3 of a policy, each with its PDF, SHA-256, who added it and what changed | Policies, the version chips and **Version record** |
| What changed in the rules against the version in force | **Tables**: new rules green, changed amber, removed struck through |
| Maker, checker, when, the review comment, the deployment | **Version record** |
| The engine's own version of each table, tagged with the policy version (`NCM-MKT-014 v2`) | Camunda Operate and **Version record** |

One version of a policy is in review at a time. The version in force stays in force until the next is deployed.

## The pieces

| Piece | File |
|---|---|
| Process | `engine-service/src/main/resources/policies/policy-to-rules.bpmn` |
| Review forms | `engine-service/src/main/resources/policies/policy-*-review.form.json` |
| Steps done in Java (read the document, deploy) and the four-eyes rule | `engine-service/.../policies/PolicyWorkflow.java` |
| Catalogue, versions, checks before submit and deploy | `engine-service/.../policies/PolicyService.java` |
| Reading a PDF with Claude | `engine-service/.../policies/ClaudePolicyExtractor.java` |
| Rules as data, and the DMN file written from them | `engine-service/.../policies/PolicyRules.java` |
| Screens | `platform-ui/src/policies/` |
| Decision tree of any DMN file | `packages/dmn-tree` (`@orchestration/dmn-tree`, also used by the Rules editor) |

## Who reads the documents

| Setting | Reader |
|---|---|
| `ANTHROPIC_API_KEY` set (or `platform.policies.extractor=claude`) | Claude (`platform.policies.model`, default `claude-opus-5-5`); `platform.policies.base-url` points it at a gateway |
| No key (or `platform.policies.extractor=sample`) | The checked-in rules of the sample documents below, matched by file name; any other PDF is refused with a message |

## Sample policies

Fictitious documents written for testing, in `policies/` (`node usecases/policy-to-rules/policies/build-pdfs.mjs`
rebuilds the PDFs from the HTML). Each yields four linked tables.

| Document | Tables |
|---|---|
| `booking-point-policy-v1.pdf` | client region → regulatory regime → booking entity → approval before booking |
| `booking-point-policy-v2.pdf` | the same policy with three changes (AE in EMEA, a lower threshold, wider desk-head approval) |
| `leveraged-lending-policy-v1.pdf` | leverage classification + repayment capacity → risk rating → approval authority and hold limit |

The rules expected from each, with their examples, are in
`engine-service/src/main/resources/policies/samples/*.rules.json`.

## Checks

```
.\scripts\dev.ps1 start camunda
.\scripts\dev.ps1 restart engine -Engine camunda
cd engine-service; .\mvnw.cmd test -Dtest=SamplePoliciesOnCamundaIT     # every example of every sample, evaluated by Camunda
cd platform-ui; npm run check:policies                                   # the whole flow in a browser, both policies, versions 1 and 2
```
