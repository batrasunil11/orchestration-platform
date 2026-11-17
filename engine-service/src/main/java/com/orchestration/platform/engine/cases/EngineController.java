package com.orchestration.platform.engine.cases;

import com.orchestration.platform.engine.port.WorkflowEngine;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Which engine runs the cases and what it can do, so a screen can hide an action the engine lacks. */
@RestController
@RequestMapping("/api/engine")
public class EngineController {

    private final WorkflowEngine engine;

    public EngineController(WorkflowEngine engine) {
        this.engine = engine;
    }

    @GetMapping
    public WorkflowEngine.Info info() {
        return engine.info();
    }
}
