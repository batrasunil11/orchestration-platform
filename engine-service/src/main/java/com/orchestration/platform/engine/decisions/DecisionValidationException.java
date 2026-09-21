package com.orchestration.platform.engine.decisions;

import java.util.List;

/** A rules table has cells the platform cannot translate; nothing was deployed. */
public class DecisionValidationException extends RuntimeException {

    private final transient List<DecisionTableTranslator.CellError> errors;

    public DecisionValidationException(List<DecisionTableTranslator.CellError> errors) {
        super(errors.size() + " cell(s) could not be read");
        this.errors = errors;
    }

    public List<DecisionTableTranslator.CellError> getErrors() {
        return errors;
    }
}
