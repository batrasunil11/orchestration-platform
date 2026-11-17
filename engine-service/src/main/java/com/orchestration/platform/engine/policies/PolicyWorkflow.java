package com.orchestration.platform.engine.policies;

import com.orchestration.platform.engine.port.JobHandler;
import com.orchestration.platform.engine.port.TaskGuard;
import com.orchestration.platform.engine.port.WorkflowEngine;
import com.orchestration.platform.engine.security.ForbiddenException;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The platform's side of the {@code policyToRules} process: the two steps Java does (reading the
 * document, deploying the approved rules) and the rules about its two human steps. The process itself
 * is a diagram on the engine (resources/policies/policy-to-rules.bpmn); nothing here knows which engine.
 */
@Configuration
@ConditionalOnProperty(name = "platform.engine", havingValue = "camunda")
public class PolicyWorkflow {

    public static final String MAKER_TASK = "makerReview";
    public static final String CHECKER_TASK = "checkerReview";

    /** Step "Read the document": the language model (or the samples) turns the PDF into a rules file */
    @Bean
    JobHandler extractPolicyRules(PolicyService policies) {
        return new JobHandler() {
            @Override
            public String type() {
                return "policy.extract-rules";
            }

            @Override
            public Duration timeout() {
                // a long document is read and written out in full; give the model time before the engine retries
                return Duration.ofMinutes(15);
            }

            @Override
            public Map<String, Object> handle(Job job) {
                return Map.of("extracted", policies.extract(job.text("policyVersionId"), null));
            }
        };
    }

    /** Step "Deploy the rules": only what was approved, only on two people's say (checked again here) */
    @Bean
    JobHandler deployPolicyRules(PolicyService policies) {
        return new JobHandler() {
            @Override
            public String type() {
                return "policy.deploy-rules";
            }

            @Override
            public Map<String, Object> handle(Job job) {
                return policies.deploy(job.text("policyVersionId"), job.text("checker"), job.text("rulesHash"), job.text("reviewComment"));
            }
        };
    }

    /**
     * The four-eyes rule. The maker's task: submitting needs rules whose examples pass, and records who
     * the maker is and the fingerprint of what was submitted. The checker's task: never the maker, and
     * a return needs a reason. Both need a known user.
     */
    @Bean
    TaskGuard policyFourEyes(PolicyService policies, WorkflowEngine engine) {
        return new TaskGuard() {
            @Override
            public Map<String, Object> beforeComplete(WorkflowEngine.Task task, String user, Map<String, Object> values) {
                if (!isPolicyTask(task)) {
                    return values;
                }
                if (user == null || user.isBlank()) {
                    throw new ForbiddenException("A policy review is completed by a known person.");
                }
                String versionId = String.valueOf(engine.taskVariables(task.id()).get("policyVersionId"));
                PolicyStore.Version version = policies.require(versionId);
                Map<String, Object> answer = new LinkedHashMap<>(values);
                if (task.taskDefinitionKey().equals(MAKER_TASK)) {
                    String decision = String.valueOf(values.get("makerDecision"));
                    if (decision.equals("SUBMIT")) {
                        answer.put("rulesHash", policies.checkSubmittable(versionId));
                        answer.put("maker", user);
                    } else if (!decision.equals("WITHDRAW")) {
                        throw new IllegalArgumentException("Choose to submit the rules for approval or to withdraw this version.");
                    }
                } else {
                    String decision = String.valueOf(values.get("checkerDecision"));
                    if (user.equals(version.maker())) {
                        throw new ForbiddenException("You prepared these rules, so someone else has to check them.");
                    }
                    if (decision.equals("RETURN")) {
                        Object comment = values.get("reviewComment");
                        if (comment == null || comment.toString().isBlank()) {
                            throw new IllegalArgumentException("Say what the maker should change when returning the rules.");
                        }
                    } else if (!decision.equals("APPROVE")) {
                        throw new IllegalArgumentException("Choose to approve the rules or to return them to the maker.");
                    }
                    answer.put("checker", user);
                }
                return answer;
            }

            @Override
            public void afterComplete(WorkflowEngine.Task task, String user, Map<String, Object> values) {
                if (!isPolicyTask(task)) {
                    return;
                }
                // the case's variables still name the version; the task itself is gone
                String versionId = String.valueOf(engine.caseVariables(task.processInstanceId()).get("policyVersionId"));
                if (task.taskDefinitionKey().equals(MAKER_TASK)) {
                    if ("SUBMIT".equals(values.get("makerDecision"))) {
                        policies.submitted(versionId, user, String.valueOf(values.get("rulesHash")));
                    } else {
                        policies.withdrawn(versionId, user);
                    }
                } else {
                    Object comment = values.get("reviewComment");
                    policies.decided(versionId, "APPROVE".equals(values.get("checkerDecision")), user, comment == null ? null : comment.toString());
                }
            }
        };
    }

    private static boolean isPolicyTask(WorkflowEngine.Task task) {
        return task.processDefinitionId() != null && task.processDefinitionId().startsWith(PolicyService.PROCESS + ":")
                && (MAKER_TASK.equals(task.taskDefinitionKey()) || CHECKER_TASK.equals(task.taskDefinitionKey()));
    }
}
