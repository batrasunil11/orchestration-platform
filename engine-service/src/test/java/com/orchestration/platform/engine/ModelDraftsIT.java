package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.orchestration.platform.engine.models.ModelController;
import com.orchestration.platform.engine.processes.ProcessModelService;
import com.orchestration.platform.engine.registry.ModelRegistry;
import com.orchestration.platform.engine.registry.ModelVersion;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/** Drafts and uploads: save, reopen, replace by deployment, delete; start forms read from deployed files. */
@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:model-drafts-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false"
})
class ModelDraftsIT {

    private static final Path USE_CASES = Path.of("../usecases");

    @Autowired ModelController controller;
    @Autowired ModelRegistry registry;

    @Test
    void aDraftIsSavedFromTheFileAloneReopenedAndReplacedWhenDeployed() throws IOException {
        String bpmn = read("credit-approval-routing/bpmn/credit-approval.bpmn20.xml");

        ModelVersion draft = controller.saveDraft(new ModelController.ModelUpload(null, bpmn, "analyst"));
        assertThat(draft.type()).isEqualTo(ModelVersion.ModelType.BPMN);
        assertThat(draft.key()).isEqualTo("creditApproval");
        assertThat(draft.name()).isEqualTo("Credit Approval Routing");
        assertThat(draft.status()).isEqualTo("DRAFT");
        assertThat(draft.version()).isZero();
        assertThat(draft.fileName()).isEqualTo("creditApproval.bpmn20.xml");

        // Saving again replaces the same draft rather than adding one
        ModelVersion again = controller.saveDraft(new ModelController.ModelUpload("my-file.bpmn20.xml", bpmn.replace("Credit Approval Routing", "Credit Approval v2"), "analyst"));
        assertThat(again.id()).isEqualTo(draft.id());
        assertThat(again.name()).isEqualTo("Credit Approval v2");
        assertThat(registry.list().stream().filter(m -> m.key().equals("creditApproval"))).hasSize(1);

        ModelRegistry.WorkingCopy copy = controller.workingCopy(ModelVersion.ModelType.BPMN, "creditApproval");
        assertThat(copy.status()).isEqualTo("DRAFT");
        assertThat(copy.xml()).contains("Credit Approval v2");

        // Deploying promotes the draft: version 1 exists, the draft is gone
        controller.deployDecision(new ModelController.ModelUpload("approval-authority.dmn", read("credit-approval-routing/dmn/approval-authority.dmn"), "analyst"));
        ModelVersion deployed = controller.deployProcess(new ModelController.ModelUpload("credit-approval.bpmn20.xml", bpmn, "analyst"));
        assertThat(deployed.version()).isEqualTo(1);
        assertThat(registry.findDraft(ModelVersion.ModelType.BPMN, "creditApproval")).isEmpty();
        copy = controller.workingCopy(ModelVersion.ModelType.BPMN, "creditApproval");
        assertThat(copy.status()).isEqualTo("DEPLOYED");
        assertThat(copy.version()).isEqualTo(1);

        // The Start tab learns about deployed processes from their start events
        assertThat(controller.startForms())
                .extracting(ProcessModelService.StartForm::processKey, ProcessModelService.StartForm::formKey)
                .contains(org.assertj.core.groups.Tuple.tuple("creditApproval", "credit-request"));
    }

    @Test
    void dmnUploadsAreRecognisedAndDraftsCanBeDeleted() throws IOException {
        ModelVersion draft = controller.saveDraft(new ModelController.ModelUpload(null, read("client-onboarding/dmn/country-risk.dmn"), "analyst"));
        assertThat(draft.type()).isEqualTo(ModelVersion.ModelType.DMN);
        assertThat(draft.key()).isEqualTo("countryRisk");
        assertThat(draft.fileName()).isEqualTo("countryRisk.dmn");

        assertThat(controller.deleteDraft(draft.id()).getStatusCode().value()).isEqualTo(204);
        assertThat(registry.findDraft(ModelVersion.ModelType.DMN, "countryRisk")).isEmpty();
        assertThat(controller.deleteDraft(draft.id()).getStatusCode().value()).isEqualTo(404);

        assertThatThrownBy(() -> controller.saveDraft(new ModelController.ModelUpload(null, "<html><body>nope</body></html>", "x")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Not a BPMN, DMN or form file");
    }

    private static String read(String relative) throws IOException {
        return Files.readString(USE_CASES.resolve(relative), StandardCharsets.UTF_8);
    }
}
