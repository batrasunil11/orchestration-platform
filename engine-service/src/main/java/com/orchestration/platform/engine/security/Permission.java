package com.orchestration.platform.engine.security;

import java.util.EnumSet;
import java.util.Locale;
import java.util.Set;

/**
 * What a role may change. Working cases (inbox, start, pick up) is governed by queue membership, not by
 * these; they are about authoring and administration.
 */
public enum Permission {
    /** Save, test and deploy rules tables */
    EDIT_RULES,
    /** Save and deploy processes */
    EDIT_PROCESSES,
    /** Design and publish forms */
    EDIT_FORMS,
    /** Define data sources and connectors */
    EDIT_DATA,
    /** Dashboard settings of a process */
    EDIT_DASHBOARDS,
    /** Delete a model with all its versions */
    DELETE_MODELS,
    /** Create, rename and delete projects; load the demo content */
    MANAGE_PROJECTS;

    /** The roles a user can have; each is a superset of the one before */
    public enum Role {
        VIEWER(EnumSet.noneOf(Permission.class)),
        RULES(EnumSet.of(EDIT_RULES)),
        AUTHOR(EnumSet.of(EDIT_RULES, EDIT_PROCESSES, EDIT_FORMS, EDIT_DATA, EDIT_DASHBOARDS)),
        ADMIN(EnumSet.allOf(Permission.class));

        private final Set<Permission> permissions;

        Role(Set<Permission> permissions) {
            this.permissions = permissions;
        }

        public Set<Permission> permissions() {
            return permissions;
        }

        public String key() {
            return name().toLowerCase(Locale.ROOT);
        }

        /** The role for a value from the directory ("author"); unknown or empty values are VIEWER */
        public static Role of(String value) {
            if (value == null || value.isBlank()) {
                return VIEWER;
            }
            try {
                return valueOf(value.trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                return VIEWER;
            }
        }
    }
}
