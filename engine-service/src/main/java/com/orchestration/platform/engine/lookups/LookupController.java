package com.orchestration.platform.engine.lookups;

import java.util.List;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Reference data for form controls: the list of lookups, and a search in one of them. */
@RestController
@RequestMapping("/api/lookups")
@EnableConfigurationProperties(LookupProperties.class)
public class LookupController {

    private final LookupService lookups;

    public LookupController(LookupService lookups) {
        this.lookups = lookups;
    }

    @GetMapping
    public List<LookupService.LookupInfo> list() {
        return lookups.list();
    }

    /**
     * @param q      text typed so far (label or value)
     * @param parent for a hierarchy: the entry whose children are wanted; without it (and without text) the roots
     * @param values specific values to resolve to entries (for showing labels of stored values)
     * @param all    every entry of a hierarchy at once (a tree view builds it client-side)
     */
    @GetMapping("/{name}")
    public ResponseEntity<List<LookupService.Entry>> search(@PathVariable String name,
                                                            @RequestParam(required = false) String q,
                                                            @RequestParam(required = false) String parent,
                                                            @RequestParam(required = false) List<String> values,
                                                            @RequestParam(defaultValue = "50") int limit,
                                                            @RequestParam(defaultValue = "false") boolean all) {
        return lookups.search(name, new LookupService.Query(q, parent, Math.max(1, Math.min(limit, 500)), values, all))
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }
}
