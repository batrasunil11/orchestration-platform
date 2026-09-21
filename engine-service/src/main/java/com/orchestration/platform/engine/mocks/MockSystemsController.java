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
