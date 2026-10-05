package com.orchestration.platform.engine.files;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where uploaded files are kept and what is accepted. Bytes go to a folder on disk (one file per id), the
 * metadata to the {@code platform_file} table; an object store can replace the folder later without touching the API.
 *
 * @param directory   folder for the bytes (created on first use)
 * @param maxSizeMb   largest accepted upload
 * @param allowedTypes content types accepted; empty means anything. Wildcards like {@code image/*} are fine.
 */
@ConfigurationProperties(prefix = "platform.files")
public record FileProperties(String directory, Integer maxSizeMb, List<String> allowedTypes) {

    public FileProperties {
        if (directory == null || directory.isBlank()) {
            directory = "./data/files";
        }
        if (maxSizeMb == null || maxSizeMb <= 0) {
            maxSizeMb = 25;
        }
        if (allowedTypes == null) {
            allowedTypes = List.of();
        }
    }

    public boolean accepts(String contentType) {
        if (allowedTypes.isEmpty()) {
            return true;
        }
        String type = contentType == null ? "" : contentType.toLowerCase();
        return allowedTypes.stream().anyMatch(allowed -> {
            String a = allowed.toLowerCase();
            return a.endsWith("/*") ? type.startsWith(a.substring(0, a.length() - 1)) : type.equals(a);
        });
    }
}
