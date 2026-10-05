package com.orchestration.platform.engine.security;

import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** A caller without the permission for what they asked; answered as 403 with the message. */
public class ForbiddenException extends RuntimeException {

    public ForbiddenException(String message) {
        super(message);
    }

    @RestControllerAdvice
    public static class Handler {
        @ExceptionHandler(ForbiddenException.class)
        public ResponseEntity<Map<String, Object>> forbidden(ForbiddenException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
        }
    }
}
