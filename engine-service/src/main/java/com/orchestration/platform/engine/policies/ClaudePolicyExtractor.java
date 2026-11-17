package com.orchestration.platform.engine.policies;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.http.StreamResponse;
import com.anthropic.errors.AnthropicServiceException;
import com.anthropic.models.messages.Base64PdfSource;
import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.DocumentBlockParam;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.RawMessageStreamEvent;
import com.anthropic.models.messages.TextBlockParam;
import com.anthropic.models.messages.ThinkingConfigAdaptive;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import tools.jackson.databind.ObjectMapper;

/**
 * Reads a policy PDF with Claude and answers its rules. The model sees the document itself (pages,
 * tables and all), is told the shape to answer in, and what comes back is checked before anyone sees
 * it: unreadable or inconsistent rules are sent back to the model once with what was wrong.
 *
 * <p>The model writes the rules as data ({@link PolicyRules}), never the DMN file: the platform builds
 * the file, so a slip of the model cannot produce a file the engine rejects in some odd way.
 *
 * <p>Configuration: the key is read from {@code ANTHROPIC_API_KEY} (or the profile the Anthropic SDK
 * finds); {@code platform.policies.model} names the model; {@code platform.policies.base-url} points
 * the client at a gateway in front of the API.
 */
public class ClaudePolicyExtractor implements PolicyExtractor {

    private static final long MAX_TOKENS = 64_000L;

    private static final String INSTRUCTIONS = """
            You turn a bank's policy document into decision tables that a rules engine will run. People \
            review what you produce against the document, clause by clause, before it is used, so being \
            faithful to the text matters more than being clever: every rule must come from a clause you \
            can name, and nothing may be added that the document does not say.

            Read the whole document, then answer with ONE JSON object and nothing else (no code fence, no \
            commentary). Its shape:

            {
              "title": the policy's title,
              "reference": its reference number if it has one, else null,
              "documentVersion": the version printed in the document, else null,
              "effectiveDate": "YYYY-MM-DD" if stated, else null,
              "summary": one sentence on what the tables decide,
              "inputs": [ { "name", "label", "type": "string" | "number" | "boolean", "description" } ],
              "decisions": [ {
                  "id", "name", "section", "hitPolicy": "FIRST" | "UNIQUE" | "COLLECT",
                  "inputs":  [ { "expression", "label", "type" } ],
                  "outputs": [ { "name", "label", "type" } ],
                  "rules":   [ { "clause", "when": [ ... ], "then": [ ... ], "note" } ]
              } ],
              "tests": [ { "name", "decision", "inputs": { ... }, "expected": { ... } } ]
            }

            How to model the policy:
            - "inputs" are the facts about a trade, loan or client that a caller supplies. Give each a \
            camelCase name, and say in "description" what it means and which clause defines it. Where the \
            document lists the allowed values, state them in the description as UPPER_SNAKE_CASE codes \
            and use exactly those codes in the rules.
            - One decision per table or rule set in the document. Where one rule set uses the result of \
            another, do not repeat the other's logic: make the other decision's result an input. That \
            link is what lets reviewers see the policy as a graph. Refer to a decision with one output \
            by its id (for example clientRegion), and to one output of a decision with several by \
            id.outputName (for example regulatoryRegime.regime). Decision ids are camelCase and unique.
            - "section" is the section number of the document the decision comes from.
            - Each rule has one "when" entry per input column and one "then" entry per output column, in \
            column order. Entries are FEEL: a "when" entry is a unary test ("\\"EMEA\\"", \
            "\\"A\\",\\"B\\"" for any of several, ">= 250000000", "[25..50)", "true"), or "-" when the \
            column does not matter for that rule; a "then" entry is a value ("\\"NCM_LONDON\\"", "true", \
            "50000000"). Write amounts as plain numbers with no separators.
            - "clause" is the clause the rule comes from, as the document numbers it (for example \
            "5.2(b)"). "note" is for anything a reviewer should know that the cells do not say (a \
            precedence stated elsewhere, an exception), else null.
            - Keep the document's order of rows. When the document says the first matching row applies, \
            or gives a default "all other" row, use hitPolicy FIRST and put the default last with "-" \
            in every "when" entry.
            - If the document is ambiguous or contradicts itself, model the most literal reading and say \
            so in the rule's "note"; do not silently choose.
            - "tests" are worked examples a reviewer can check by reading the document: for each decision \
            at least two, including values right at a threshold. "inputs" gives the facts (all that the \
            decision and the decisions it depends on need); "expected" gives output names and values.

            If the document contains no rules that can be expressed as tables, answer \
            {"decisions": [], "summary": why not}.""";

    private final AnthropicClient client;
    private final ObjectMapper mapper;
    private final String model;

    public ClaudePolicyExtractor(ObjectMapper mapper, String model, String baseUrl) {
        this.mapper = mapper;
        this.model = model;
        AnthropicOkHttpClient.Builder builder = AnthropicOkHttpClient.builder().fromEnv();
        if (baseUrl != null && !baseUrl.isBlank()) {
            builder.baseUrl(baseUrl);
        }
        this.client = builder.build();
    }

    @Override
    public String name() {
        return model;
    }

    @Override
    public PolicyRules extract(Path document, String fileName, String guidance) {
        String pdf;
        try {
            pdf = Base64.getEncoder().encodeToString(Files.readAllBytes(document));
        } catch (IOException e) {
            throw new ExtractionFailed("Could not read " + fileName, e);
        }
        String ask = "Turn this policy document into decision tables." + (guidance == null || guidance.isBlank() ? ""
                : "\n\nA reviewer of an earlier attempt asked for this to be done differently:\n" + guidance.trim());
        String answer = ask(pdf, fileName, ask);
        try {
            return checked(answer);
        } catch (ExtractionFailed first) {
            // one more go, with what was wrong: most slips (a missing column entry, a stray code fence) are fixed by saying so
            String again = ask(pdf, fileName, ask + "\n\nYour previous answer could not be used: " + first.getMessage()
                    + "\nAnswer again with the complete, corrected JSON object.");
            return checked(again);
        }
    }

    private String ask(String pdf, String fileName, String ask) {
        MessageCreateParams params = MessageCreateParams.builder()
                .model(model)
                .maxTokens(MAX_TOKENS)
                .system(INSTRUCTIONS)
                .thinking(ThinkingConfigAdaptive.builder().build())
                .outputConfig(OutputConfig.builder().effort(OutputConfig.Effort.HIGH).build())
                .addUserMessageOfContentBlockParams(List.of(
                        ContentBlockParam.ofDocument(DocumentBlockParam.builder()
                                .source(Base64PdfSource.builder().data(pdf).build())
                                .title(fileName)
                                .build()),
                        ContentBlockParam.ofText(TextBlockParam.builder().text(ask).build())))
                .build();
        StringBuilder text = new StringBuilder();
        String[] stopped = {null};
        // streamed, because reading a long document and writing every table out can take minutes
        try (StreamResponse<RawMessageStreamEvent> stream = client.messages().createStreaming(params)) {
            stream.stream().forEach(event -> {
                event.contentBlockDelta().flatMap(delta -> delta.delta().text()).ifPresent(delta -> text.append(delta.text()));
                event.messageDelta().flatMap(delta -> delta.delta().stopReason()).ifPresent(reason -> stopped[0] = reason.toString());
            });
        } catch (AnthropicServiceException e) {
            throw new ExtractionFailed("The language model could not be reached or refused the request (" + e.statusCode() + "): " + e.getMessage(), e);
        } catch (RuntimeException e) {
            throw new ExtractionFailed("The language model could not be reached: " + e.getMessage(), e);
        }
        if ("refusal".equals(stopped[0])) {
            throw new ExtractionFailed("The language model declined to read this document.");
        }
        if ("max_tokens".equals(stopped[0])) {
            throw new ExtractionFailed("The document produced more rules than fit in one answer. Split it by section and add the parts as separate policies.");
        }
        return text.toString();
    }

    private PolicyRules checked(String answer) {
        String json = answer.strip();
        int from = json.indexOf('{');
        int to = json.lastIndexOf('}');
        if (from < 0 || to <= from) {
            throw new ExtractionFailed("the answer was not a JSON object");
        }
        PolicyRules rules;
        try {
            rules = mapper.readValue(json.substring(from, to + 1), PolicyRules.class);
        } catch (RuntimeException e) {
            throw new ExtractionFailed("the JSON did not have the asked shape (" + e.getMessage() + ")");
        }
        List<String> problems = rules.problems();
        if (!problems.isEmpty()) {
            throw new ExtractionFailed(String.join(" ", problems) + (rules.summary() == null ? "" : " (" + rules.summary() + ")"));
        }
        return rules;
    }
}
