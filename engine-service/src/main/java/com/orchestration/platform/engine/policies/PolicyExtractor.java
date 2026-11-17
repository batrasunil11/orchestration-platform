package com.orchestration.platform.engine.policies;

import java.nio.file.Path;

/**
 * Reads a policy document and answers the rules in it. One implementation asks a language model; the
 * other answers the checked-in rules of the sample documents, so the whole flow runs with no key and
 * no network. Which one is used: {@code platform.policies.extractor} = {@code claude}, {@code sample},
 * or {@code auto} (Claude when a key is configured, else the samples).
 */
public interface PolicyExtractor {

    /** What reads the documents, for the record kept with every extraction ("claude-opus-5-5", "sample") */
    String name();

    /**
     * @param document the PDF on disk
     * @param fileName its name as uploaded
     * @param guidance what a reviewer asked to be done differently on a re-read, or null
     */
    PolicyRules extract(Path document, String fileName, String guidance);

    /** The document could not be turned into rules; the message is shown to the maker as it is */
    class ExtractionFailed extends RuntimeException {
        public ExtractionFailed(String message) {
            super(message);
        }

        public ExtractionFailed(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
