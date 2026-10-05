package com.orchestration.platform.engine.files;

import java.io.IOException;
import java.util.Map;
import org.springframework.core.io.PathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * Upload, download and delete files attached through forms. The upload reply is exactly what the form stores
 * in the case variable ({@code fileId, name, size, contentType, url}).
 */
@RestController
@RequestMapping("/api/files")
public class FileController {

    private final FileStore store;

    public FileController(FileStore store) {
        this.store = store;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> upload(@RequestParam("file") MultipartFile file,
                                                      @RequestHeader(value = "X-User", required = false) String user) throws IOException {
        FileProperties props = store.properties();
        if (file.isEmpty()) {
            return problem(HttpStatus.BAD_REQUEST, "The file is empty.");
        }
        if (file.getSize() > props.maxSizeMb() * 1024L * 1024L) {
            return problem(HttpStatus.PAYLOAD_TOO_LARGE, "The file is larger than " + props.maxSizeMb() + " MB.");
        }
        if (!props.accepts(file.getContentType())) {
            return problem(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Files of type " + file.getContentType() + " are not accepted.");
        }
        FileStore.StoredFile saved = store.save(file.getOriginalFilename(), file.getContentType(), file.getSize(), file.getInputStream(), user);
        return ResponseEntity.ok(describe(saved));
    }

    @GetMapping("/{id}/info")
    public ResponseEntity<Map<String, Object>> info(@PathVariable String id) {
        return store.find(id).map(f -> ResponseEntity.ok(describe(f))).orElse(ResponseEntity.notFound().build());
    }

    /** The bytes, shown inline for PDFs and images (viewers) and downloaded otherwise; {@code ?download} forces a download. */
    @GetMapping("/{id}")
    public ResponseEntity<Resource> download(@PathVariable String id, @RequestParam(required = false) String download) {
        return store.find(id).flatMap(f -> store.path(id).map(path -> {
            boolean inline = download == null && (f.contentType().startsWith("image/") || f.contentType().equals("application/pdf"));
            ContentDisposition disposition = (inline ? ContentDisposition.inline() : ContentDisposition.attachment()).filename(f.name()).build();
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                    .contentType(MediaType.parseMediaType(f.contentType()))
                    .contentLength(f.size())
                    .body((Resource) new PathResource(path));
        })).orElse(ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable String id) {
        return store.delete(id) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    static Map<String, Object> describe(FileStore.StoredFile f) {
        return Map.of("fileId", f.fileId(), "name", f.name(), "size", f.size(), "contentType", f.contentType(), "url", f.url(),
                "uploadedAt", f.uploadedAt().toString());
    }

    private static ResponseEntity<Map<String, Object>> problem(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(Map.of("message", message));
    }
}
