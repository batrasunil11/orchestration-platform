package com.orchestration.platform.engine.mocks;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Stand-ins for the external systems the demo integrates with. Results are deterministic and driven by
 * obvious keywords so a demo can steer them: a legal name containing "Sanction" gets a sanctions hit,
 * an owner called "Minister ..." is a PEP, a name containing "Fraud" has serious adverse media.
 * Everything here is synthetic.
 */
@RestController
@RequestMapping("/mock")
public class MockSystemsController {

    private static final Set<String> SANCTIONED_COUNTRIES = Set.of("IR", "KP", "SY", "CU");
    private static final List<String> WATCHLIST_OWNERS = List.of("viktor sanctionov", "embargo holdings");
    private static final List<String> PEP_TITLES = List.of("minister", "senator", "governor", "deputy", "general");

    @PostMapping("/sanctions/screen")
    public Map<String, Object> screenSanctions(@RequestBody Map<String, Object> request) {
        String name = lower(request.get("legalName"));
        String owner = lower(request.get("principalOwner"));
        String country = String.valueOf(request.get("countryOfIncorporation")).toUpperCase(Locale.ROOT);
        List<String> matches = new ArrayList<>();
        if (name.contains("sanction") || name.contains("embargo")) {
            matches.add("Entity name matches consolidated list entry (score 92)");
        }
        if (SANCTIONED_COUNTRIES.contains(country)) {
            matches.add("Incorporated in comprehensively sanctioned jurisdiction " + country);
        }
        if (WATCHLIST_OWNERS.stream().anyMatch(owner::contains)) {
            matches.add("Principal owner matches designated person (score 88)");
        }
        return Map.of("hit", !matches.isEmpty(), "matches", matches);
    }

    @PostMapping("/pep/check")
    public Map<String, Object> checkPep(@RequestBody Map<String, Object> request) {
        String owner = lower(request.get("principalOwner"));
        boolean hit = PEP_TITLES.stream().anyMatch(owner::contains) || lower(request.get("legalName")).contains("pep");
        return Map.of("hit", hit, "details", hit ? "Principal owner holds or recently held public office" : "No PEP association found");
    }

    @PostMapping("/adverse-media/search")
    public Map<String, Object> searchAdverseMedia(@RequestBody Map<String, Object> request) {
        String name = lower(request.get("legalName"));
        if (containsAny(name, "fraud", "laundering", "bribery")) {
            return Map.of("score", 85, "headlines", List.of(
                    "Regulator opens investigation into " + request.get("legalName"),
                    "Former executives charged in multi-year scheme"));
        }
        if (containsAny(name, "dispute", "lawsuit", "fine", "penalty")) {
            return Map.of("score", 45, "headlines", List.of(request.get("legalName") + " settles commercial dispute with supplier"));
        }
        // Stable low background score for everyone else
        return Map.of("score", Math.abs(name.hashCode()) % 20, "headlines", List.of());
    }

    @PostMapping("/crm/clients")
    public Map<String, Object> createClient(@RequestBody Map<String, Object> request) {
        int id = 100000 + Math.abs(String.valueOf(request.get("legalName")).hashCode()) % 900000;
        return Map.of("clientId", "CL-" + id, "status", "ACTIVE");
    }

    @PostMapping("/limits")
    public Map<String, Object> setupLimits(@RequestBody Map<String, Object> request) {
        double volume = request.get("expectedAnnualVolume") instanceof Number n ? n.doubleValue() : 0;
        double factor = switch (String.valueOf(request.get("riskRating"))) {
            case "LOW" -> 0.25;
            case "MEDIUM" -> 0.10;
            default -> 0.05;
        };
        long approved = Math.round(Math.min(volume * factor, 250_000_000d));
        return Map.of("limitId", "LIM-" + Math.abs(String.valueOf(request.get("clientId")).hashCode() % 100000), "approvedLimit", approved);
    }

    // ---- settlement -----------------------------------------------------------------------------

    private static final List<String> TIER_1 = List.of("global bank", "meridian securities", "atlas capital markets");
    private static final List<String> TIER_2 = List.of("zenith capital", "harbor asset management", "northstar funds");

    /**
     * Trade matching. Steerable: a counterparty containing "Zenith" has no settlement instructions on file,
     * "Unknown" or "Newco" is not a known counterparty, a notional that is not a round thousand is an
     * amount mismatch, and a fixed share of remaining trades is simply unconfirmed. A repaired SSI matches.
     */
    @PostMapping("/matching/match")
    public Map<String, Object> matchTrade(@RequestBody Map<String, Object> request) {
        String counterparty = lower(request.get("counterparty"));
        String tier = TIER_1.stream().anyMatch(counterparty::contains) ? "TIER_1"
                : TIER_2.stream().anyMatch(counterparty::contains) ? "TIER_2" : "TIER_3";
        double notional = request.get("notional") instanceof Number n ? n.doubleValue() : 0;

        if (Boolean.TRUE.equals(request.get("ssiRepaired"))) {
            return Map.of("matchStatus", "MATCHED", "matchDetails", "Matched after settlement instructions were enriched", "counterpartyTier", tier);
        }
        if (counterparty.contains("zenith")) {
            return Map.of("matchStatus", "MISSING_SSI", "matchDetails", "No standing settlement instructions on file for " + request.get("currency"), "counterpartyTier", tier);
        }
        if (counterparty.contains("unknown") || counterparty.contains("newco")) {
            return Map.of("matchStatus", "UNKNOWN_COUNTERPARTY", "matchDetails", "Counterparty not found in the static data master", "counterpartyTier", tier);
        }
        if (notional % 1000 != 0) {
            return Map.of("matchStatus", "AMOUNT_MISMATCH", "matchDetails",
                    String.format("Our notional %,.0f vs counterparty confirmation %,.0f", notional, Math.floor(notional / 1000) * 1000), "counterpartyTier", tier);
        }
        if (Math.abs(String.valueOf(request.get("tradeId")).hashCode()) % 10 < 3) {
            return Map.of("matchStatus", "UNMATCHED", "matchDetails", "No counterparty confirmation received yet", "counterpartyTier", tier);
        }
        return Map.of("matchStatus", "MATCHED", "matchDetails", "Confirmation matched on all economic fields", "counterpartyTier", tier);
    }

    /** Standing settlement instruction lookup: found for everyone except counterparties containing "orphan". */
    @PostMapping("/ssi/lookup")
    public Map<String, Object> lookupSsi(@RequestBody Map<String, Object> request) {
        String counterparty = lower(request.get("counterparty"));
        if (counterparty.contains("orphan")) {
            return Map.of("found", false, "instructions", "");
        }
        return Map.of("found", true, "instructions",
                request.get("currency") + " via custodian account " + (100000 + Math.abs(counterparty.hashCode()) % 900000) + " (ALERT reference data)");
    }

    private static String lower(Object value) {
        return value == null ? "" : value.toString().toLowerCase(Locale.ROOT);
    }

    private static boolean containsAny(String text, String... words) {
        for (String word : words) {
            if (text.contains(word)) {
                return true;
            }
        }
        return false;
    }
}
