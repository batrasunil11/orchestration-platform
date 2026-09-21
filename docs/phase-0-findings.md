# Phase 0 findings

Goal of the spike: prove that Flowable 8 open source, the bpmn.io editors and a React MUI front end
work together before building anything on top.

## What was proven

| Check | Result |
|---|---|
| Flowable 8.0.0 boots on Spring Boot 4.0.8 / Java 21 | Yes. Process, rules (DMN) and case (CMMN) engines all report 8.0.0. |
| A rules table drives routing in a process | Yes. Three credit requests landed in the Director, Managing Director and Credit Committee queues as the table dictates. |
| bpmn-js keeps Flowable-specific attributes when editing | Yes, with our own small extension file (`platform-ui/src/modeler/flowable-moddle.json`). Covered by an automated test. |
| A rules table re-saved by the dmn-js editor still deploys and runs | Yes. |
| UI reaches the engine | Yes, through the dev-server proxy (no CORS setup needed). |

## Finding 1: the rules editor and Flowable speak different dialects

The dmn-js editor writes conditions in FEEL, the DMN standard language. Flowable's rules engine
evaluates conditions as JUEL expressions.

| Analyst writes (FEEL) | Works on Flowable as is? |
|---|---|
| `>= 50000000`, `< 10000000` | Yes |
| empty cell or `-` (any value) | Yes |
| `"BB","B","CCC"` (one of a list) | **No** |
| `[10000000..50000000)` (a range) | **No** |

Failures are silent through the REST API: the call returns an empty result and the error only appears
in the engine log. That is dangerous for routing rules, so it must be closed off.

**Decision:** build a small translator in `engine-service`. Analysts keep writing the friendly FEEL form;
on deploy the platform converts each cell to Flowable's form, for example:

- `"BB","B","CCC"` becomes `${internalRating == "BB" || internalRating == "B" || internalRating == "CCC"}`
- `[10000000..50000000)` becomes `${exposureAmount >= 10000000 && exposureAmount < 50000000}`

The translated form was tested and returns correct results for all cases. The analyst's original file is
what gets stored and versioned; the translated file is only what the engine receives. Deploy must also
reject any cell the translator does not understand, so nothing fails silently.

Until the translator exists, `usecases/credit-approval-routing/dmn/approval-authority.dmn` holds the
translated form.

## Finding 2: Flowable needs its own editor extension

bpmn-js only knows standard BPMN plus the Camunda dialect. We now own a minimal Flowable extension file
rather than depending on the small, stale community package. Phase 1 adds a properties panel on top of it
(assignee, candidate groups, form, rules-table reference) so analysts never see XML.

## Finding 3: environment

- No Docker on the development machine, so the spike uses an H2 file database. A `postgres` profile is
  already in `application.yml` for when PostgreSQL is available.
- No Maven install needed: the repo carries the Maven wrapper.

## Not yet verified

The UI compiles, serves and talks to the engine, but the editors have not been checked by eye in a browser.

## Next: Phase 1

1. FEEL-to-Flowable translator with strict validation, plus tests.
2. Properties panel for the Flowable attributes.
3. Login with Keycloak (OIDC) and group-based task queues.
4. Task forms from JSON Schema with `@rjsf/mui`.
5. Model registry: versions, draft, review, approve, deploy.
