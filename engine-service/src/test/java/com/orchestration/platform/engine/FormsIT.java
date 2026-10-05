package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.orchestration.platform.engine.forms.FormController;
import com.orchestration.platform.engine.models.ModelController;
import com.orchestration.platform.engine.registry.ModelRegistry;
import com.orchestration.platform.engine.registry.ModelVersion;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/** Forms live in the registry: publish, list, draft, replace. */
@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:forms-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
class FormsIT {

    @Autowired FormController forms;
    @Autowired ModelController models;
    @Autowired ModelRegistry registry;

    @Test
    void formsArePublishedListedDraftedAndReplaced() throws IOException {
        String json = read("credit-approval-routing/forms/credit-request.form.json");

        ModelVersion v1 = forms.publish(json, "analyst", null);
        assertThat(v1.type()).isEqualTo(ModelVersion.ModelType.FORM);
        assertThat(v1.key()).isEqualTo("credit-request");
        assertThat(v1.name()).isEqualTo("New credit request");
        assertThat(v1.version()).isEqualTo(1);

        assertThat(forms.list()).anySatisfy(f -> {
            assertThat(f.get("key")).isEqualTo("credit-request");
            assertThat(f.get("version")).isEqualTo(1);
            assertThat(f.get("processKey")).isEqualTo("creditApproval");
            assertThat(((Map<?, ?>) f.get("schema")).containsKey("properties")).isTrue();
        });
        assertThat(forms.get("credit-request").getBody()).containsEntry("title", "New credit request");
        assertThat(forms.get("nope").getStatusCode().value()).isEqualTo(404);

        // A draft through the shared draft endpoint, then publishing again replaces it
        ModelVersion draft = models.saveDraft(new ModelController.ModelUpload(null, json.replace("New credit request", "Credit request v2"), "analyst"), null);
        assertThat(draft.type()).isEqualTo(ModelVersion.ModelType.FORM);
        assertThat(draft.status()).isEqualTo("DRAFT");
        assertThat(draft.fileName()).isEqualTo("credit-request.form.json");
        assertThat(models.workingCopy(ModelVersion.ModelType.FORM, "credit-request").status()).isEqualTo("DRAFT");

        ModelVersion v2 = forms.publish(json.replace("New credit request", "Credit request v2"), "analyst", null);
        assertThat(v2.version()).isEqualTo(2);
        assertThat(registry.findDraft(ModelVersion.ModelType.FORM, "credit-request")).isEmpty();
        assertThat(forms.get("credit-request").getBody()).containsEntry("title", "Credit request v2");

        assertThatThrownBy(() -> forms.publish("{\"title\": \"no key\"}", "x", null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("\"key\"");
        assertThatThrownBy(() -> forms.publish("{\"key\": \"x\", \"title\": \"no schema\"}", "x", null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("\"schema\"");
    }

    private static String read(String relative) throws IOException {
        return Files.readString(Path.of("../usecases").resolve(relative), StandardCharsets.UTF_8);
    }
}
