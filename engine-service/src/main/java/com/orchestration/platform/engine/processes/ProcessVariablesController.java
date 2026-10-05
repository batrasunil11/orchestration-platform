package com.orchestration.platform.engine.processes;

import com.orchestration.platform.engine.projects.ProjectContext;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.flowable.engine.HistoryService;
import org.flowable.engine.history.HistoricProcessInstance;
import org.flowable.variable.api.history.HistoricVariableInstance;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The variables cases of a process have actually carried, from history: name, engine type, how many of
 * the latest cases had it and a sample value. The form designer shows these next to the variables it
 * derives from the models, so an author sees what an agent or a connector really writes.
 */
@RestController
@RequestMapping("/api/processes")
public class ProcessVariablesController {

    private final HistoryService historyService;

    public ProcessVariablesController(HistoryService historyService) {
        this.historyService = historyService;
    }

    /** One entry per variable name seen in the latest cases of the process. */
    public record ObservedVariable(String name, String type, int seenIn, int cases, Object sample, Date lastSeen) {}

    @GetMapping("/{key}/variables")
    public List<ObservedVariable> observed(@PathVariable String key, @RequestParam(defaultValue = "25") int cases) {
        List<HistoricProcessInstance> instances = historyService.createHistoricProcessInstanceQuery()
                .processDefinitionKey(key)
                .processInstanceTenantId(ProjectContext.current())
                .orderByProcessInstanceStartTime().desc()
                .listPage(0, Math.max(1, Math.min(cases, 200)));
        Map<String, Acc> byName = new LinkedHashMap<>();
        for (HistoricProcessInstance instance : instances) {
            List<HistoricVariableInstance> variables = historyService.createHistoricVariableInstanceQuery()
                    .processInstanceId(instance.getId())
                    .list();
            for (HistoricVariableInstance variable : variables) {
                Acc acc = byName.computeIfAbsent(variable.getVariableName(), Acc::new);
                acc.seenIn++;
                Date when = variable.getLastUpdatedTime() != null ? variable.getLastUpdatedTime() : variable.getCreateTime();
                if (acc.lastSeen == null || (when != null && when.after(acc.lastSeen))) {
                    acc.lastSeen = when;
                    acc.type = variable.getVariableTypeName();
                    acc.sample = sampleOf(variable.getValue());
                }
            }
        }
        List<ObservedVariable> out = new ArrayList<>();
        byName.values().forEach(acc -> out.add(new ObservedVariable(acc.name, acc.type, acc.seenIn, instances.size(), acc.sample, acc.lastSeen)));
        out.sort(Comparator.comparing(ObservedVariable::name, String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    /** Values are kept small: long strings are cut, structures are passed through as JSON does */
    private static Object sampleOf(Object value) {
        if (value instanceof String s && s.length() > 200) {
            return s.substring(0, 200) + "…";
        }
        if (value instanceof byte[]) {
            return null;
        }
        return value;
    }

    private static final class Acc {
        final String name;
        String type;
        int seenIn;
        Object sample;
        Date lastSeen;

        Acc(String name) {
            this.name = name;
        }
    }
}
