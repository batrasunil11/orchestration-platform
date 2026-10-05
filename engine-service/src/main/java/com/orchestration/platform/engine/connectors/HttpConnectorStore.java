package com.orchestration.platform.engine.connectors;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;

/** HTTP connector definitions saved from the UI, one row each, kept as JSON. */
@Repository
public class HttpConnectorStore {

    private final JdbcClient jdbc;
    private final ObjectMapper mapper;

    public HttpConnectorStore(JdbcClient jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public List<HttpConnectorDefinition> all() {
        return jdbc.sql("SELECT definition FROM platform_connector ORDER BY name")
                .query(String.class)
                .list()
                .stream()
                .map(json -> mapper.readValue(json, HttpConnectorDefinition.class).withSource("saved"))
                .toList();
    }

    public Optional<HttpConnectorDefinition> find(String name) {
        return jdbc.sql("SELECT definition FROM platform_connector WHERE name = ?")
                .params(name)
                .query(String.class)
                .optional()
                .map(json -> mapper.readValue(json, HttpConnectorDefinition.class).withSource("saved"));
    }

    public void save(HttpConnectorDefinition definition) {
        String json = mapper.writeValueAsString(definition.withSource("saved"));
        int updated = jdbc.sql("UPDATE platform_connector SET definition = ?, updated_at = ? WHERE name = ?")
                .params(json, Timestamp.from(Instant.now()), definition.name())
                .update();
        if (updated == 0) {
            jdbc.sql("INSERT INTO platform_connector (name, definition, updated_at) VALUES (?, ?, ?)")
                    .params(definition.name(), json, Timestamp.from(Instant.now()))
                    .update();
        }
    }

    public boolean delete(String name) {
        return jdbc.sql("DELETE FROM platform_connector WHERE name = ?").params(name).update() > 0;
    }
}
