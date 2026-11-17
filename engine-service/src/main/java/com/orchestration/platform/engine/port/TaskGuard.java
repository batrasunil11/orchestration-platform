package com.orchestration.platform.engine.port;

import java.util.Map;

/**
 * A rule about who may complete a task and what completing it means for the platform, checked by the
 * platform API whichever engine runs the task. Any Spring bean of this type takes part. This is where a
 * four-eyes rule lives: the engine routes the work, the guard refuses the wrong person.
 */
public interface TaskGuard {

    /**
     * Called before a task is completed. Throw to refuse (a {@code ForbiddenException} for the wrong
     * person, an {@code IllegalArgumentException} for an incomplete answer). The returned values are
     * what the engine receives: the guard may add to them, for example who decided.
     */
    default Map<String, Object> beforeComplete(WorkflowEngine.Task task, String user, Map<String, Object> values) {
        return values;
    }

    /** Called after the engine accepted the completion */
    default void afterComplete(WorkflowEngine.Task task, String user, Map<String, Object> values) {
    }
}
