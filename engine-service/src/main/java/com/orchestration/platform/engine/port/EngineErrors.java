package com.orchestration.platform.engine.port;

import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** One answer shape for engine failures, whichever engine is behind the port: a status and {@code {message}}. */
@RestControllerAdvice
public class EngineErrors {

    @ExceptionHandler(EngineException.NotFound.class)
    public ResponseEntity<Map<String, Object>> notFound(EngineException e) {
        return answer(HttpStatus.NOT_FOUND, e);
    }

    @ExceptionHandler(EngineException.Conflict.class)
    public ResponseEntity<Map<String, Object>> conflict(EngineException e) {
        return answer(HttpStatus.CONFLICT, e);
    }

    @ExceptionHandler(EngineException.Unsupported.class)
    public ResponseEntity<Map<String, Object>> unsupported(EngineException e) {
        return answer(HttpStatus.NOT_IMPLEMENTED, e);
    }

    @ExceptionHandler(EngineException.class)
    public ResponseEntity<Map<String, Object>> failed(EngineException e) {
        return answer(HttpStatus.BAD_GATEWAY, e);
    }

    /** A request that cannot be acted on as it is (a decision without its reason, a file that is not a rules file) */
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, Object>> invalid(IllegalArgumentException e) {
        return ResponseEntity.badRequest().body(Map.of("message", e.getMessage() == null ? "The request could not be read." : e.getMessage()));
    }

    private static ResponseEntity<Map<String, Object>> answer(HttpStatus status, EngineException e) {
        return ResponseEntity.status(status).body(Map.of("message", e.getMessage() == null ? status.getReasonPhrase() : e.getMessage()));
    }
}
