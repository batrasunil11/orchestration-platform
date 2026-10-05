package com.orchestration.platform.engine.mocks;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Stand-ins for the systems a credit assessment generator talks to: a document service that extracts text
 * from uploaded files, a market-data service with a sector outlook, a financial-data service with ratios, the
 * assessment framework's criteria, and the core credit system that books the final assessment. Everything is
 * synthetic and deterministic: the same client always gets the same numbers, so demos and tests repeat.
 */
@RestController
@RequestMapping("/mock")
public class MockCreditAssessmentController {

    /** The six criteria of the (invented) assessment framework, with their weights */
    private static final List<Map<String, Object>> CRITERIA = List.of(
            criterion("businessProfile", "Business profile", 0.15, "Market position, products, geographic reach and concentration."),
            criterion("industryOutlook", "Industry outlook", 0.15, "Sector growth, cyclicality, regulation and competitive pressure."),
            criterion("financialStrength", "Financial strength", 0.25, "Profitability, margins and the balance sheet."),
            criterion("cashFlowLeverage", "Cash flow and leverage", 0.25, "Debt service capacity, leverage and liquidity."),
            criterion("managementGovernance", "Management and governance", 0.10, "Track record, succession, controls and transparency."),
            criterion("facilityStructure", "Facility structure", 0.10, "Tenor, security, covenants and seniority of the proposed facility."));

    private static Map<String, Object> criterion(String id, String label, double weight, String description) {
        return Map.of("id", id, "label", label, "weight", weight, "description", description);
    }

    /** Ratios per client id; unknown clients get a middling set */
    private static final Map<String, Map<String, Object>> RATIOS = Map.of(
            "CL-100001", ratios(3.4, 4.1, 1.3, 0.12, 0.09),
            "CL-100002", ratios(1.1, 12.5, 1.8, 0.04, 0.22),
            "CL-100003", ratios(0.8, 18.0, 2.1, 0.07, 0.31),
            "CL-100004", ratios(0.2, 40.0, 3.2, 0.03, 0.44),
            "CL-100005", ratios(4.9, 2.1, 1.0, -0.02, 0.05),
            "CL-100006", ratios(6.2, 1.4, 0.9, -0.08, 0.02),
            "CL-100007", ratios(2.6, 5.3, 1.4, 0.10, 0.14),
            "CL-100008", ratios(2.9, 4.8, 1.2, 0.15, 0.11),
            "CL-100009", ratios(5.5, 1.9, 1.1, -0.05, 0.04),
            "CL-100010", ratios(1.9, 7.2, 1.6, 0.06, 0.12));

    private static Map<String, Object> ratios(double leverage, double interestCover, double currentRatio, double revenueGrowth, double ebitdaMargin) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("netDebtToEbitda", leverage);
        m.put("interestCover", interestCover);
        m.put("currentRatio", currentRatio);
        m.put("revenueGrowth", revenueGrowth);
        m.put("ebitdaMargin", ebitdaMargin);
        m.put("source", "Financial data service, FY2025 audited accounts");
        return m;
    }

    private static final Map<String, Map<String, Object>> OUTLOOK = Map.of(
            "FINANCIALS", outlook("STABLE", 65, "Capital ratios across the sector remain comfortable; net interest margins are normalising."),
            "ENERGY", outlook("POSITIVE", 72, "Transition investment keeps order books full; price volatility is the main risk."),
            "SHIPPING", outlook("NEGATIVE", 38, "Overcapacity and softer freight rates weigh on earnings; charter coverage is key."),
            "INFRASTRUCTURE", outlook("STABLE", 68, "Long-dated contracted cash flows; refinancing walls in 2027 need watching."),
            "RETAIL", outlook("NEGATIVE", 45, "Consumer spending is soft and rents are sticky; discounters gain share."),
            "REAL_ESTATE", outlook("NEGATIVE", 41, "Valuations are still adjusting to higher rates; office exposure is the weak spot."));

    private static Map<String, Object> outlook(String outlook, int score, String summary) {
        return Map.of("outlook", outlook, "score", score, "summary", summary, "asOf", "2026-09-30");
    }

    /** The criteria the assessment is organised by (an HTTP connector maps the whole reply into a list) */
    @GetMapping("/credit/criteria")
    public List<Map<String, Object>> criteria() {
        return CRITERIA;
    }

    /** "Extracts" text from uploaded documents: a few synthetic passages per document, with page numbers */
    @PostMapping("/docs/extract")
    public Map<String, Object> extract(@RequestBody Map<String, Object> request) {
        Object files = request.get("files");
        String client = String.valueOf(request.getOrDefault("legalName", "the borrower"));
        List<Map<String, Object>> documents = new ArrayList<>();
        int n = 0;
        if (files instanceof List<?> list) {
            for (Object f : list) {
                String name = f instanceof Map<?, ?> m ? String.valueOf(m.get("name") == null ? "document" : m.get("name")) : String.valueOf(f);
                n++;
                documents.add(Map.of("name", name, "pages", 40 + 7 * n, "passages", passages(client, name, n)));
            }
        }
        if (documents.isEmpty()) {
            documents.add(Map.of("name", "No documents provided", "pages", 0, "passages", List.of()));
        }
        return Map.of("documents", documents, "extractedAt", "2026-10-05T09:00:00Z");
    }

    private static List<Map<String, Object>> passages(String client, String name, int n) {
        String lower = name.toLowerCase(Locale.ROOT);
        boolean accounts = lower.contains("account") || lower.contains("financial") || lower.contains("annual");
        List<Map<String, Object>> out = new ArrayList<>();
        out.add(passage(name, 3 + n, client + " is a leading provider in its home market with a diversified client base; the top ten clients account for 31% of revenue."));
        out.add(passage(name, 12 + n, accounts ? "Revenue grew 7% to 412m; EBITDA margin improved to 14.2% on operating leverage." : "The group operates in four countries and intends to enter two more by 2027."));
        out.add(passage(name, 27 + n, accounts ? "Net debt stood at 2.6x EBITDA at year end; the revolving facility was undrawn." : "Management has been in place since 2019; the board has three independent members."));
        out.add(passage(name, 31 + n, "Covenants were met with headroom of at least 25% on every test date."));
        return out;
    }

    private static Map<String, Object> passage(String document, int page, String text) {
        return Map.of("document", document, "page", page, "text", text);
    }

    @GetMapping("/market/outlook")
    public Map<String, Object> outlook(@RequestParam(defaultValue = "") String sector) {
        Map<String, Object> o = OUTLOOK.get(sector.toUpperCase(Locale.ROOT));
        return o != null ? o : outlook("STABLE", 55, "No sector view available; general economic outlook is stable.");
    }

    @GetMapping("/financials/ratios")
    public Map<String, Object> ratios(@RequestParam(defaultValue = "") String clientId) {
        Map<String, Object> r = RATIOS.get(clientId);
        return r != null ? r : ratios(2.5, 5.0, 1.4, 0.05, 0.12);
    }

    /** Books the final assessment in the core credit system and returns its reference */
    @PostMapping("/credit/book")
    public Map<String, Object> book(@RequestBody Map<String, Object> request) {
        String band = String.valueOf(request.getOrDefault("overallBand", "ADEQUATE"));
        return Map.of("assessmentId", "ASMT-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT),
                "bookedBand", band, "validUntil", "2027-09-30", "status", "BOOKED");
    }
}
