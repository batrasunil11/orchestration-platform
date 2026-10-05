package com.orchestration.platform.engine.projects;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * The project the current request works in: the {@code X-Project} header, or {@value #DEFAULT} when the
 * caller sends none (older scripts, agents). A project is a Flowable tenant: models deployed in it, cases
 * started in it and their tasks all carry the project key as tenant id, so one engine serves many
 * projects and each only sees its own.
 */
@Component
public class ProjectContext extends OncePerRequestFilter {

    public static final String HEADER = "X-Project";
    public static final String DEFAULT = "demo";

    private static final ThreadLocal<String> CURRENT = new ThreadLocal<>();

    /** The project of the current request; the default outside a request (tests, startup, jobs). */
    public static String current() {
        String project = CURRENT.get();
        return project == null || project.isBlank() ? DEFAULT : project;
    }

    /** Runs the work as if the request named the project (migrations, tests). */
    public static void runAs(String project, Runnable work) {
        String before = CURRENT.get();
        CURRENT.set(project);
        try {
            work.run();
        } finally {
            if (before == null) {
                CURRENT.remove();
            } else {
                CURRENT.set(before);
            }
        }
    }

    /** Project keys are short identifiers: letters, digits and dashes, as a Flowable tenant id and a URL segment */
    public static boolean isValidKey(String key) {
        return key != null && key.matches("[a-z0-9][a-z0-9-]{0,62}");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
        String project = request.getHeader(HEADER);
        if (project != null && !project.isBlank() && !isValidKey(project)) {
            response.sendError(HttpServletResponse.SC_BAD_REQUEST, "Not a project key: " + project);
            return;
        }
        CURRENT.set(project);
        try {
            chain.doFilter(request, response);
        } finally {
            CURRENT.remove();
        }
    }
}
