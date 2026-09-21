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

    public enum ModelType { BPMN, DMN, CMMN }
}
