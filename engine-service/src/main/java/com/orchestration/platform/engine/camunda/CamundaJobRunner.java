package com.orchestration.platform.engine.camunda;

import com.orchestration.platform.engine.port.JobHandler;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * Runs the platform's {@link JobHandler}s as Camunda job workers, inside this service: one thread per
 * handler asks Camunda for jobs of its type (a long poll, so an idle worker costs one open request),
 * runs the handler and reports the outcome. A failure is retried by Camunda with a pause; when the
 * retries are used up it shows as an incident in Operate.
 */
@Component
@ConditionalOnProperty(name = "platform.engine", havingValue = "camunda")
public class CamundaJobRunner implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(CamundaJobRunner.class);
    private static final int LONG_POLL_MILLIS = 20_000;
    private static final int RETRY_PAUSE_MILLIS = 15_000;

    private final CamundaClient camunda;
    private final List<JobHandler> handlers;
    private final List<Thread> threads = new ArrayList<>();
    private volatile boolean running;

    public CamundaJobRunner(CamundaClient camunda, List<JobHandler> handlers) {
        this.camunda = camunda;
        this.handlers = handlers;
    }

    @Override
    public void start() {
        running = true;
        for (JobHandler handler : handlers) {
            Thread thread = Thread.ofVirtual().name("job-" + handler.type()).start(() -> poll(handler));
            threads.add(thread);
        }
        log.info("Camunda job workers started: {}", handlers.stream().map(JobHandler::type).toList());
    }

    @Override
    public void stop() {
        running = false;
        threads.forEach(Thread::interrupt);
        threads.clear();
    }

    @Override
    public boolean isRunning() {
        return running;
    }

    private void poll(JobHandler handler) {
        Map<String, Object> ask = new LinkedHashMap<>();
        ask.put("type", handler.type());
        ask.put("worker", "platform-engine-service");
        ask.put("timeout", handler.timeout().toMillis());
        ask.put("maxJobsToActivate", 1);
        ask.put("requestTimeout", LONG_POLL_MILLIS);
        while (running) {
            try {
                for (JsonNode job : camunda.post("/jobs/activation", ask).path("jobs")) {
                    run(handler, job);
                }
            } catch (RuntimeException e) {
                if (!running) {
                    return;
                }
                // Camunda is down or restarting: keep asking, quietly
                log.debug("No jobs for {}: {}", handler.type(), e.getMessage());
                pause(5_000);
            }
        }
    }

    private void run(JobHandler handler, JsonNode job) {
        String key = job.path("jobKey").asString();
        Map<String, Object> variables = camunda.mapper().convertValue(job.path("variables"), Map.class);
        Map<String, String> headers = new LinkedHashMap<>();
        job.path("customHeaders").properties().forEach(header -> headers.put(header.getKey(), header.getValue().asString("")));
        try {
            Map<String, Object> result = handler.handle(new JobHandler.Job(key, handler.type(), job.path("processInstanceKey").asString(),
                    job.path("elementId").asString(), variables == null ? Map.of() : variables, headers));
            camunda.post("/jobs/" + key + "/completion", Map.of("variables", result == null ? Map.of() : result));
        } catch (RuntimeException e) {
            log.warn("Job {} of type {} failed: {}", key, handler.type(), e.toString());
            int left = Math.max(0, job.path("retries").asInt(1) - 1);
            String message = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            try {
                camunda.post("/jobs/" + key + "/failure", Map.of("retries", left, "retryBackOff", RETRY_PAUSE_MILLIS,
                        "errorMessage", message.length() > 2000 ? message.substring(0, 2000) : message));
            } catch (RuntimeException reportFailed) {
                log.warn("Could not report the failure of job {}: {}", key, reportFailed.getMessage());
            }
        }
    }

    private static void pause(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
