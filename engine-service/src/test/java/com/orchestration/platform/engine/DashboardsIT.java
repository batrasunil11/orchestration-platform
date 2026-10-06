package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.orchestration.platform.engine.dashboards.DashboardController;
import com.orchestration.platform.engine.registry.ModelVersion;
import com.orchestration.platform.engine.security.ForbiddenException;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/** Dashboard settings are published per process like forms, and only by authors. */
@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:dashboards-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
class DashboardsIT {

    @Autowired DashboardController dashboards;

    @Test
    void settingsArePublishedPerProcessAndReadBackWithTheirVersion() {
        String json = """
                {"kind":"dashboard","processKey":"creditAssessment","title":"Credit assessments","subject":["legalName","caseReference"],
                 "columns":[{"field":"sector","label":"Sector"},{"field":"requestedExposure","label":"Exposure","type":"amount"}],
                 "statuses":[{"id":"drafting","label":"Drafting","colour":"info","when":{"steps":["draftSections"]}}],
                 "filters":[{"field":"sector","label":"Sector"}],"defaultTemplate":"operations"}
                """;
        ModelVersion v1 = dashboards.publish(json, "rm");
        assertThat(v1.type()).isEqualTo(ModelVersion.ModelType.DASHBOARD);
        assertThat(v1.key()).isEqualTo("creditAssessment");
        assertThat(v1.name()).isEqualTo("Credit assessments");
        assertThat(v1.version()).isEqualTo(1);
        assertThat(v1.author()).isEqualTo("rm");

        Map<String, Object> read = dashboards.get("creditAssessment").getBody();
        assertThat(read).containsEntry("processKey", "creditAssessment");
        assertThat((List<?>) read.get("statuses")).hasSize(1);
        assertThat(dashboards.get("nope").getStatusCode().value()).isEqualTo(204);

        ModelVersion v2 = dashboards.publish(json.replace("Credit assessments", "Credit assessments v2"), "rm");
        assertThat(v2.version()).isEqualTo(2);
        assertThat(dashboards.list()).extracting(d -> d.get("title")).containsExactly("Credit assessments v2");
        assertThat(dashboards.list().get(0)).containsEntry("version", 2);

        // not settings, not allowed
        assertThatThrownBy(() -> dashboards.publish("{\"key\":\"x\",\"schema\":{}}", "rm")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> dashboards.publish(json, "credit-analyst")).isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> dashboards.publish(json, "analyst")).isInstanceOf(ForbiddenException.class);
    }
}
