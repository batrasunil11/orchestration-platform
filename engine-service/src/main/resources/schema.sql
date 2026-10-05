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
