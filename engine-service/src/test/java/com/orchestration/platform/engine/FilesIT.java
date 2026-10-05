package com.orchestration.platform.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.orchestration.platform.engine.files.FileController;
import com.orchestration.platform.engine.files.FileStore;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.Resource;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;

/** Files attached through forms: upload, describe, download inline or as attachment, refuse what is not allowed, delete. */
@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:files-it;DB_CLOSE_DELAY=-1",
        "flowable.async-executor-activate=false",
        "platform.files.directory=target/test-files",
        "platform.files.maxSizeMb=1",
        "platform.files.allowedTypes=application/pdf,image/*,text/plain"
})
class FilesIT {

    @Autowired FileController files;
    @Autowired FileStore store;

    @Test
    void aFileIsStoredDescribedServedAndDeleted() throws IOException {
        byte[] bytes = "hello".getBytes(StandardCharsets.UTF_8);
        ResponseEntity<Map<String, Object>> uploaded = files.upload(new MockMultipartFile("file", "../accounts 2025.pdf", "application/pdf", bytes), "dana");
        assertThat(uploaded.getStatusCode().value()).isEqualTo(200);
        Map<String, Object> record = uploaded.getBody();
        String id = (String) record.get("fileId");
        assertThat(record).containsEntry("name", "accounts 2025.pdf").containsEntry("size", 5L).containsEntry("contentType", "application/pdf");
        assertThat(record.get("url")).isEqualTo("/api/files/" + id);

        assertThat(store.find(id)).isPresent();
        assertThat(store.find(id).get().uploadedBy()).isEqualTo("dana");

        ResponseEntity<Resource> inline = files.download(id, null);
        assertThat(inline.getHeaders().getFirst("Content-Disposition")).startsWith("inline");
        assertThat(inline.getBody().getContentAsByteArray()).isEqualTo(bytes);
        ResponseEntity<Resource> attachment = files.download(id, "");
        assertThat(attachment.getHeaders().getFirst("Content-Disposition")).startsWith("attachment");

        assertThat(files.delete(id).getStatusCode().value()).isEqualTo(204);
        assertThat(files.download(id, null).getStatusCode().value()).isEqualTo(404);
        assertThat(files.delete(id).getStatusCode().value()).isEqualTo(404);
    }

    @Test
    void whatIsNotAllowedIsRefusedWithAReason() throws IOException {
        ResponseEntity<Map<String, Object>> wrongType = files.upload(new MockMultipartFile("file", "macro.xlsm", "application/vnd.ms-excel.sheet.macroEnabled.12", new byte[] {1}), null);
        assertThat(wrongType.getStatusCode().value()).isEqualTo(415);
        assertThat(String.valueOf(wrongType.getBody().get("message"))).contains("not accepted");

        ResponseEntity<Map<String, Object>> tooBig = files.upload(new MockMultipartFile("file", "big.txt", "text/plain", new byte[1024 * 1024 + 1]), null);
        assertThat(tooBig.getStatusCode().value()).isEqualTo(413);

        ResponseEntity<Map<String, Object>> empty = files.upload(new MockMultipartFile("file", "empty.txt", "text/plain", new byte[0]), null);
        assertThat(empty.getStatusCode().value()).isEqualTo(400);
    }
}
