package com.orchestration.platform.engine.decisions;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Translates one decision-table input cell from FEEL unary tests (what the dmn-js editor and the DMN
 * standard use) into a form the Flowable rules engine evaluates.
 *
 * <p>Flowable natively understands empty cells, {@code -}, a single literal and a single comparison against
 * a number. Everything else in the supported subset (lists, ranges, {@code not(...)}, variable references)
 * is rewritten as a JUEL expression. Cells already written as {@code ${...}} pass through unchanged.
 *
 * <p>Supported grammar (a subset of FEEL simple unary tests):
 * <pre>
 *   unaryTests  := '-' | tests | 'not' '(' tests ')'
 *   tests       := test (',' test)*
 *   test        := endpoint | ('<' | '<=' | '>' | '>=') endpoint | interval
 *   interval    := ('[' | '(' | ']') endpoint '..' endpoint (']' | ')' | '[')
 *   endpoint    := number | "string" | true | false | identifier
 * </pre>
 */
public final class FeelUnaryTests {

    private static final Pattern SIMPLE_IDENTIFIER = Pattern.compile("[A-Za-z_][A-Za-z0-9_]*");

    private FeelUnaryTests() {
    }

    public record Result(String text, boolean translated) {
    }

    /**
     * @param inputExpression the column's input expression, usually a variable name
     * @param cell            the raw cell text
     * @throws IllegalArgumentException when the cell is outside the supported grammar
     */
    public static Result translate(String inputExpression, String cell) {
        if (cell == null) {
            return new Result(null, false);
        }
        String trimmed = cell.trim();
        if (trimmed.isEmpty() || trimmed.equals("-") || trimmed.startsWith("${") || trimmed.startsWith("#{")) {
            return new Result(cell, false);
        }

        Parser parser = new Parser(trimmed);
        boolean negated = parser.tryConsumeWord("not");
        if (negated) {
            parser.expect('(');
        }
        List<Test> tests = new ArrayList<>();
        do {
            tests.add(parser.parseTest());
        } while (parser.tryConsume(','));
        if (negated) {
            parser.expect(')');
        }
        parser.expectEnd();

        if (!negated && tests.size() == 1 && tests.get(0).nativelySupported()) {
            return new Result(cell, false);
        }

        String subject = SIMPLE_IDENTIFIER.matcher(inputExpression.trim()).matches()
                ? inputExpression.trim()
                : "(" + inputExpression.trim() + ")";
        String juel = tests.stream().map(t -> t.toJuel(subject)).collect(Collectors.joining(" || "));
        if (negated) {
            juel = "!(" + juel + ")";
        }
        return new Result("${" + juel + "}", true);
    }

    // ---- parsed forms -------------------------------------------------------------------------------

    private sealed interface Test permits Equals, Comparison, Interval {
        boolean nativelySupported();

        String toJuel(String subject);
    }

    private record Endpoint(String text, boolean literal, boolean numeric) {
    }

    private record Equals(Endpoint value) implements Test {
        public boolean nativelySupported() {
            return value.literal();
        }

        public String toJuel(String subject) {
            return subject + " == " + value.text();
        }
    }

    private record Comparison(String operator, Endpoint value) implements Test {
        public boolean nativelySupported() {
            return value.literal() && value.numeric();
        }

        public String toJuel(String subject) {
            return subject + " " + operator + " " + value.text();
        }
    }

    private record Interval(boolean startInclusive, Endpoint start, Endpoint end, boolean endInclusive) implements Test {
        public boolean nativelySupported() {
            return false;
        }

        public String toJuel(String subject) {
            return "(" + subject + (startInclusive ? " >= " : " > ") + start.text()
                    + " && " + subject + (endInclusive ? " <= " : " < ") + end.text() + ")";
        }
    }

    // ---- parser -------------------------------------------------------------------------------------

    private static final class Parser {
        private final String text;
        private int pos;

        Parser(String text) {
            this.text = text;
        }

        Test parseTest() {
            skipSpaces();
            char c = peek();
            if (c == '[' || c == '(' || c == ']') {
                return parseInterval();
            }
            if (c == '<' || c == '>') {
                String op = String.valueOf(next());
                if (peek() == '=') {
                    next();
                    op += "=";
                }
                return new Comparison(op, parseEndpoint());
            }
            return new Equals(parseEndpoint());
        }

        private Interval parseInterval() {
            char open = next();
            Endpoint start = parseEndpoint();
            skipSpaces();
            if (!text.startsWith("..", pos)) {
                throw error("expected '..' in range");
            }
            pos += 2;
            Endpoint end = parseEndpoint();
            skipSpaces();
            char close = next();
            if (close != ']' && close != ')' && close != '[') {
                throw error("range must end with ']' or ')'");
            }
            return new Interval(open == '[', start, end, close == ']');
        }

        private Endpoint parseEndpoint() {
            skipSpaces();
            if (pos >= text.length()) {
                throw error("expected a value");
            }
            char c = peek();
            if (c == '"') {
                return new Endpoint(parseString(), true, false);
            }
            if (Character.isDigit(c) || (c == '-' && pos + 1 < text.length() && Character.isDigit(text.charAt(pos + 1)))) {
                return new Endpoint(parseNumber(), true, true);
            }
            if (Character.isLetter(c) || c == '_') {
                String word = parseWord();
                if (word.equals("true") || word.equals("false")) {
                    return new Endpoint(word, true, false);
                }
                if (word.equals("null")) {
                    return new Endpoint("null", false, false);
                }
                skipSpaces();
                if (peek() == '(') {
                    throw error("function '" + word + "(...)' is not supported");
                }
                return new Endpoint(word, false, false);
            }
            throw error("unexpected '" + c + "'");
        }

        private String parseString() {
            int start = pos;
            next(); // opening quote
            while (pos < text.length()) {
                char c = next();
                if (c == '\\') {
                    next();
                } else if (c == '"') {
                    return text.substring(start, pos);
                }
            }
            throw error("unterminated string");
        }

        private String parseNumber() {
            int start = pos;
            if (peek() == '-') {
                next();
            }
            while (pos < text.length() && (Character.isDigit(peek()) || peek() == '.')) {
                // stop before a '..' range separator
                if (peek() == '.' && pos + 1 < text.length() && text.charAt(pos + 1) == '.') {
                    break;
                }
                next();
            }
            return text.substring(start, pos);
        }

        private String parseWord() {
            int start = pos;
            while (pos < text.length() && (Character.isLetterOrDigit(peek()) || peek() == '_' || peek() == '.')) {
                if (peek() == '.' && pos + 1 < text.length() && text.charAt(pos + 1) == '.') {
                    break;
                }
                next();
            }
            return text.substring(start, pos);
        }

        boolean tryConsumeWord(String word) {
            skipSpaces();
            if (text.startsWith(word, pos)) {
                int after = pos + word.length();
                if (after >= text.length() || !Character.isLetterOrDigit(text.charAt(after))) {
                    pos = after;
                    return true;
                }
            }
            return false;
        }

        boolean tryConsume(char c) {
            skipSpaces();
            if (pos < text.length() && text.charAt(pos) == c) {
                pos++;
                return true;
            }
            return false;
        }

        void expect(char c) {
            if (!tryConsume(c)) {
                throw error("expected '" + c + "'");
            }
        }

        void expectEnd() {
            skipSpaces();
            if (pos < text.length()) {
                throw error("unexpected '" + text.substring(pos) + "'");
            }
        }

        private void skipSpaces() {
            while (pos < text.length() && Character.isWhitespace(text.charAt(pos))) {
                pos++;
            }
        }

        private char peek() {
            return pos < text.length() ? text.charAt(pos) : '\0';
        }

        private char next() {
            if (pos >= text.length()) {
                throw error("unexpected end of cell");
            }
            return text.charAt(pos++);
        }

        private IllegalArgumentException error(String reason) {
            return new IllegalArgumentException("Cannot read '" + text + "': " + reason + " (position " + (pos + 1) + ")");
        }
    }
}
