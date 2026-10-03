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
    created_at    TIMESTAMP    NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_platform_model_key ON platform_model_version (model_type, model_key, version);

-- Data sources (lookups) defined from the UI; built-in and application.yml ones are not stored here.
CREATE TABLE IF NOT EXISTS platform_lookup (
    name        VARCHAR(128) PRIMARY KEY,
    definition  TEXT         NOT NULL,   -- JSON, see LookupDefinition
    updated_at  TIMESTAMP    NOT NULL
);
