-- Platform tables. The engine owns its own tables (ACT_*, FLW_*) and creates them itself.

CREATE TABLE IF NOT EXISTS platform_model_version (
    id            VARCHAR(64)  PRIMARY KEY,
    model_key     VARCHAR(255) NOT NULL,
    model_type    VARCHAR(16)  NOT NULL,   -- BPMN, DMN, CMMN
    name          VARCHAR(255),
    version       INT          NOT NULL,
    file_name     VARCHAR(255) NOT NULL,
    source_xml    TEXT         NOT NULL,   -- exactly what the author saved
    deployed_xml  TEXT,                    -- what the engine received (after translation)
    deployment_id VARCHAR(64),
    status        VARCHAR(16)  NOT NULL,   -- DEPLOYED for now; DRAFT / REVIEW / APPROVED later
    author        VARCHAR(255),
    created_at    TIMESTAMP    NOT NULL,
    project       VARCHAR(64)              -- the project (Flowable tenant) the model belongs to
);

-- Databases created before projects existed get the column; ProjectMigration fills it at startup.
ALTER TABLE platform_model_version ADD COLUMN IF NOT EXISTS project VARCHAR(64);

CREATE INDEX IF NOT EXISTS ix_platform_model_key ON platform_model_version (project, model_type, model_key, version);

-- Projects: each has its own processes, rules, forms and dashboards; the key is the Flowable tenant id of
-- everything deployed and every case started in it. Data sources and connectors are shared.
CREATE TABLE IF NOT EXISTS platform_project (
    project_key  VARCHAR(64)  PRIMARY KEY,
    name         VARCHAR(255) NOT NULL,
    description  VARCHAR(1000),
    created_by   VARCHAR(255),
    created_at   TIMESTAMP    NOT NULL
);

-- Data sources (lookups) defined from the UI; built-in and application.yml ones are not stored here.
CREATE TABLE IF NOT EXISTS platform_lookup (
    name        VARCHAR(128) PRIMARY KEY,
    definition  TEXT         NOT NULL,   -- JSON, see LookupDefinition
    updated_at  TIMESTAMP    NOT NULL
);

-- Files attached through forms: bytes on disk (platform.files.directory), one row of metadata each.
CREATE TABLE IF NOT EXISTS platform_file (
    id           VARCHAR(64)  PRIMARY KEY,
    name         VARCHAR(255) NOT NULL,
    size         BIGINT       NOT NULL,
    content_type VARCHAR(255) NOT NULL,
    uploaded_by  VARCHAR(255),
    uploaded_at  TIMESTAMP    NOT NULL
);

-- HTTP connectors defined from the UI (Data -> Connectors); configured ones (application.yml) are not stored here.
CREATE TABLE IF NOT EXISTS platform_connector (
    name        VARCHAR(128) PRIMARY KEY,
    definition  TEXT         NOT NULL,   -- JSON, see HttpConnectorDefinition
    updated_at  TIMESTAMP    NOT NULL
);

-- Policies: a policy document (a PDF) and the rules tables read from it. A policy has numbered document
-- versions; each version goes through its own maker-checker case and, once approved, is deployed as one
-- rules file. Exactly one version of a policy is DEPLOYED at a time; the one before it becomes SUPERSEDED.
CREATE TABLE IF NOT EXISTS platform_policy (
    project      VARCHAR(64)  NOT NULL,
    policy_key   VARCHAR(128) NOT NULL,   -- also the id of the rules file on the engine
    title        VARCHAR(255) NOT NULL,
    reference    VARCHAR(128),            -- the policy's own number, e.g. NCM-MKT-014
    owner        VARCHAR(255),
    created_by   VARCHAR(255),
    created_at   TIMESTAMP    NOT NULL,
    PRIMARY KEY (project, policy_key)
);

CREATE TABLE IF NOT EXISTS platform_policy_version (
    id               VARCHAR(64)  PRIMARY KEY,
    project          VARCHAR(64)  NOT NULL,
    policy_key       VARCHAR(128) NOT NULL,
    version          INT          NOT NULL,   -- 1, 2, 3: the order the documents were added in
    document_version VARCHAR(64),             -- the version printed in the document, e.g. 2.0
    effective_date   VARCHAR(32),
    change_note      VARCHAR(2000),           -- what the uploader said changed
    file_id          VARCHAR(64)  NOT NULL,   -- the PDF, in platform_file
    file_name        VARCHAR(255) NOT NULL,
    file_hash        VARCHAR(64)  NOT NULL,   -- SHA-256 of the PDF: which document exactly was reviewed
    status           VARCHAR(32)  NOT NULL,   -- EXTRACTING, MAKER_REVIEW, CHECKER_REVIEW, APPROVED, DEPLOYED, SUPERSEDED, WITHDRAWN
    uploaded_by      VARCHAR(255),
    uploaded_at      TIMESTAMP    NOT NULL,
    case_id          VARCHAR(64),             -- the maker-checker case on the engine
    extraction       TEXT,                    -- JSON: summary, facts, examples, who or what read the document
    rules_xml        TEXT,                    -- the rules file (DMN) as it stands
    rules_hash       VARCHAR(64),             -- SHA-256 of the rules file the maker submitted: what the checker approves
    maker            VARCHAR(255),
    submitted_at     TIMESTAMP,
    checker          VARCHAR(255),
    decided_at       TIMESTAMP,
    review_comment   VARCHAR(4000),
    deployment_id    VARCHAR(64),
    deployed         TEXT,                    -- JSON: the tables as the engine numbered them
    deployed_at      TIMESTAMP,
    error            VARCHAR(4000)
);

CREATE INDEX IF NOT EXISTS ix_platform_policy_version ON platform_policy_version (project, policy_key, version);
