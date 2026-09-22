package com.orchestration.platform.engine.registry;

import java.time.Instant;

/** One saved version of a process, rules or case model. */
public record ModelVersion(
        String id,
        String key,
        ModelType type,
        String name,
        int version,
        String fileName,
        String deploymentId,
        String status,
        String author,
        Instant createdAt) {

    /** FORM versions hold a JSON Schema form definition in source_xml; they are published, not deployed to the engine. */
    public enum ModelType { BPMN, DMN, CMMN, FORM }
}
