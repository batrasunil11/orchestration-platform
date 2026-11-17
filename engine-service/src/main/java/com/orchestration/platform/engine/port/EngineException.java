package com.orchestration.platform.engine.port;

/** What an engine adapter throws; {@link EngineErrors} turns each kind into its HTTP status with a message. */
public class EngineException extends RuntimeException {

    public EngineException(String message) {
        super(message);
    }

    public EngineException(String message, Throwable cause) {
        super(message, cause);
    }

    /** No such task, case or process (404) */
    public static class NotFound extends EngineException {
        public NotFound(String message) {
            super(message);
        }
    }

    /** The request is fine but the state is not: already picked up, not waiting for that message (409) */
    public static class Conflict extends EngineException {
        public Conflict(String message) {
            super(message);
        }
    }

    /** The engine in use has no such operation (501) */
    public static class Unsupported extends EngineException {
        public Unsupported(String message) {
            super(message);
        }
    }
}
