package com.orchestration.platform.engine.files;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Files people attach to forms: the bytes on disk under one id, the name, size and type in the database.
 * What a case variable holds is the {@link StoredFile} record (never the bytes), so later steps, connectors
 * and read-only displays refer to the file by its id and download it from {@code /api/files/{id}}.
 */
@Repository
@EnableConfigurationProperties(FileProperties.class)
public class FileStore {

    /** What a form field or case variable carries for an uploaded file. */
    public record StoredFile(String fileId, String name, long size, String contentType, String uploadedBy, Instant uploadedAt) {
        public String url() {
            return "/api/files/" + fileId;
        }
    }

    private final JdbcClient jdbc;
    private final FileProperties properties;

    public FileStore(JdbcClient jdbc, FileProperties properties) {
        this.jdbc = jdbc;
        this.properties = properties;
    }

    public FileProperties properties() {
        return properties;
    }

    public StoredFile save(String name, String contentType, long size, InputStream bytes, String uploadedBy) {
        String id = UUID.randomUUID().toString().replace("-", "");
        Path dir = Path.of(properties.directory());
        try {
            Files.createDirectories(dir);
            Files.copy(bytes, dir.resolve(id), StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not store the file", e);
        }
        StoredFile file = new StoredFile(id, safeName(name), size, contentType == null ? "application/octet-stream" : contentType, uploadedBy, Instant.now());
        jdbc.sql("INSERT INTO platform_file (id, name, size, content_type, uploaded_by, uploaded_at) VALUES (?, ?, ?, ?, ?, ?)")
                .params(file.fileId(), file.name(), file.size(), file.contentType(), file.uploadedBy(), Timestamp.from(file.uploadedAt()))
                .update();
        return file;
    }

    public Optional<StoredFile> find(String id) {
        return jdbc.sql("SELECT id, name, size, content_type, uploaded_by, uploaded_at FROM platform_file WHERE id = ?")
                .param(id)
                .query((rs, i) -> new StoredFile(rs.getString("id"), rs.getString("name"), rs.getLong("size"), rs.getString("content_type"),
                        rs.getString("uploaded_by"), rs.getTimestamp("uploaded_at").toInstant()))
                .optional();
    }

    public Optional<Path> path(String id) {
        Path p = Path.of(properties.directory()).resolve(id);
        return Files.exists(p) ? Optional.of(p) : Optional.empty();
    }

    public boolean delete(String id) {
        int removed = jdbc.sql("DELETE FROM platform_file WHERE id = ?").param(id).update();
        try {
            Files.deleteIfExists(Path.of(properties.directory()).resolve(id));
        } catch (IOException e) {
            throw new UncheckedIOException("Could not delete the file", e);
        }
        return removed > 0;
    }

    /** The name as given, without any path a browser or tool may have left in it */
    static String safeName(String name) {
        String n = name == null ? "file" : name.replace('\\', '/');
        n = n.substring(n.lastIndexOf('/') + 1).trim();
        return n.isEmpty() ? "file" : n;
    }
}
