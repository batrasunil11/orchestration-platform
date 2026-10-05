package com.orchestration.platform.engine.projects;

import com.orchestration.platform.engine.registry.ModelRegistry;
import java.util.List;
import org.flowable.dmn.api.DmnDeployment;
import org.flowable.dmn.api.DmnRepositoryService;
import org.flowable.engine.RepositoryService;
import org.flowable.engine.repository.Deployment;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Brings a database from before projects existed into the default project, once, at startup: registry
 * rows without a project are adopted, and every engine deployment without a tenant (processes and rules
 * tables, with their running cases, tasks, jobs and history) is moved into the {@code demo} tenant. Also
 * makes sure the demo project exists. Idempotent: a migrated database has nothing left to move.
 */
@Component
@Order(1)
public class ProjectMigration implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(ProjectMigration.class);

    private final ProjectStore projects;
    private final ModelRegistry registry;
    private final RepositoryService processes;
    private final DmnRepositoryService decisions;
    private final JdbcClient jdbc;

    public ProjectMigration(ProjectStore projects, ModelRegistry registry, RepositoryService processes, DmnRepositoryService decisions, JdbcClient jdbc) {
        this.projects = projects;
        this.registry = registry;
        this.processes = processes;
        this.decisions = decisions;
        this.jdbc = jdbc;
    }

    @Override
    public void run(ApplicationArguments args) {
        projects.ensure(ProjectContext.DEFAULT, "Demo project", "The use cases the platform ships with: credit approval, client onboarding, trade settlement, credit assessment.");
        int adopted = registry.adoptUnassigned(ProjectContext.DEFAULT);
        List<Deployment> untenanted = processes.createDeploymentQuery().deploymentWithoutTenantId().list();
        for (Deployment deployment : untenanted) {
            processes.changeDeploymentTenantId(deployment.getId(), ProjectContext.DEFAULT);
        }
        if (!untenanted.isEmpty()) {
            // The engine moves the running side (definitions, executions, tasks, jobs); history keeps its tenant,
            // and the Dashboard reads history, so finished and running cases alike are moved here
            for (String table : List.of("ACT_HI_PROCINST", "ACT_HI_TASKINST", "ACT_HI_ACTINST")) {
                jdbc.sql("UPDATE " + table + " SET TENANT_ID_ = ? WHERE TENANT_ID_ IS NULL OR TENANT_ID_ = ''").param(ProjectContext.DEFAULT).update();
            }
        }
        List<DmnDeployment> untenantedTables = decisions.createDeploymentQuery().deploymentWithoutTenantId().list();
        for (DmnDeployment deployment : untenantedTables) {
            decisions.setDeploymentTenantId(deployment.getId(), ProjectContext.DEFAULT);
        }
        if (adopted > 0 || !untenanted.isEmpty() || !untenantedTables.isEmpty()) {
            log.info("Projects: moved {} registry row(s), {} process deployment(s) and {} rules deployment(s) into the '{}' project",
                    adopted, untenanted.size(), untenantedTables.size(), ProjectContext.DEFAULT);
        }
    }
}
