package com.orchestration.platform.engine.mocks;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Stand-ins for the APIs a form would pull master data from, so the demo data sources have something
 * real to call: a CRM (clients, and the accounts of one client), a reference-data service whose reply
 * wraps the list in an envelope, and an HR directory. The shapes are deliberately different from each
 * other, like real systems; the Data sources screen maps each to value / label. Everything is synthetic.
 */
@RestController
@RequestMapping("/mock")
public class MockDataController {

    /** A CRM client: the credit-relevant fields (rating, sector, exposure) travel with the record into a form */
    private record Client(String clientId, String name, String segment, String relationshipManager, String country,
                          String sector, String internalRating, long currentExposure) {
    }

    private record Account(String accountId, String accountName, String currency, String type, String clientId) {
    }

    private static final List<Client> CLIENTS = List.of(
            new Client("CL-100001", "Northwind Capital Partners LP", "HEDGE_FUND", "dana", "US", "FINANCIALS", "BBB", 12_000_000),
            new Client("CL-100002", "Alpenbank AG", "BANK", "chen", "CH", "FINANCIALS", "A", 45_000_000),
            new Client("CL-100003", "Thames Asset Management Ltd", "ASSET_MANAGER", "dana", "GB", "FINANCIALS", "AA", 8_000_000),
            new Client("CL-100004", "Rheinland Pensionskasse", "PENSION_FUND", "aisha", "DE", "FINANCIALS", "AAA", 0),
            new Client("CL-100005", "Lion City Securities Pte", "BROKER_DEALER", "chen", "SG", "FINANCIALS", "BB", 3_500_000),
            new Client("CL-100006", "Meridian Global Macro Fund", "HEDGE_FUND", "aisha", "KY", "FINANCIALS", "B", 22_000_000),
            new Client("CL-100007", "Keystone Infrastructure Fund III", "FUND", "dana", "LU", "INFRASTRUCTURE", "BBB", 60_000_000),
            new Client("CL-100008", "Boreal Energy Holdings ASA", "CORPORATE", "dana", "NO", "ENERGY", "BBB", 15_000_000),
            new Client("CL-100009", "Delta Shipping Lines SA", "CORPORATE", "chen", "GR", "SHIPPING", "BB", 9_000_000),
            new Client("CL-100010", "Pacifica Retail Group Pty", "CORPORATE", "aisha", "AU", "RETAIL", "A", 4_000_000));

    private static final List<Account> ACCOUNTS = List.of(
            new Account("ACC-1001-USD", "Northwind main USD", "USD", "CASH", "CL-100001"),
            new Account("ACC-1001-EUR", "Northwind EUR settlement", "EUR", "CASH", "CL-100001"),
            new Account("ACC-1001-SEC", "Northwind securities", "USD", "CUSTODY", "CL-100001"),
            new Account("ACC-1002-CHF", "Alpenbank CHF nostro", "CHF", "NOSTRO", "CL-100002"),
            new Account("ACC-1002-EUR", "Alpenbank EUR nostro", "EUR", "NOSTRO", "CL-100002"),
            new Account("ACC-1003-GBP", "Thames GBP client money", "GBP", "CLIENT_MONEY", "CL-100003"),
            new Account("ACC-1003-SEC", "Thames custody", "GBP", "CUSTODY", "CL-100003"),
            new Account("ACC-1004-EUR", "Rheinland pension assets", "EUR", "CUSTODY", "CL-100004"),
            new Account("ACC-1005-SGD", "Lion City SGD", "SGD", "CASH", "CL-100005"),
            new Account("ACC-1005-USD", "Lion City USD", "USD", "CASH", "CL-100005"),
            new Account("ACC-1006-USD", "Meridian prime USD", "USD", "MARGIN", "CL-100006"),
            new Account("ACC-1007-EUR", "Keystone fund EUR", "EUR", "CASH", "CL-100007"));

    private static final List<Map<String, Object>> ISSUERS = List.of(
            issuer("ISS-APPLE", "Apple Inc.", "US", "AA+"), issuer("ISS-MSFT", "Microsoft Corp.", "US", "AAA"), issuer("ISS-SAP", "SAP SE", "DE", "A+"),
            issuer("ISS-BAE", "BAE Systems plc", "GB", "BBB+"), issuer("ISS-ROCHE", "Roche Holding AG", "CH", "AA"), issuer("ISS-UST", "United States Treasury", "US", "AA+"),
            issuer("ISS-BUND", "Federal Republic of Germany", "DE", "AAA"), issuer("ISS-UKT", "United Kingdom Treasury", "GB", "AA"), issuer("ISS-ALPEN", "Alpenbank AG", "CH", "A"),
            issuer("ISS-AMZN", "Amazon.com Inc.", "US", "AA"), issuer("ISS-KEYS", "Keystone Infrastructure Finance", "LU", "BBB"));

    private static Map<String, Object> issuer(String id, String name, String country, String rating) {
        return Map.of("issuerId", id, "legalName", name, "country", country, "rating", rating);
    }

    private static final List<Map<String, Object>> PEOPLE = List.of(
            person("dana", "Dana Whitfield", "RELATIONSHIP_MANAGER", "London"), person("chen", "Chen Wei", "RELATIONSHIP_MANAGER", "Singapore"),
            person("aisha", "Aisha Rahman", "MANAGING_DIRECTOR", "London"), person("marco", "Marco Bellini", "KYC_ANALYST", "Frankfurt"),
            person("priya", "Priya Nair", "KYC_SENIOR", "London"), person("tom", "Tom Okafor", "CREDIT_OFFICER", "New York"),
            person("lea", "Léa Fontaine", "RELATIONSHIP_MANAGER", "Paris"));

    private static Map<String, Object> person(String userId, String displayName, String role, String location) {
        return Map.of("userId", userId, "displayName", displayName, "role", role, "location", location);
    }

    /** CRM: clients, searched by name or id. A plain JSON array; each record carries sector, internalRating and currentExposure. */
    @GetMapping("/crm/clients")
    public List<Client> clients(@RequestParam(required = false, defaultValue = "") String q) {
        String text = q.toLowerCase(Locale.ROOT);
        return CLIENTS.stream().filter(c -> text.isEmpty() || c.name().toLowerCase(Locale.ROOT).contains(text) || c.clientId().toLowerCase(Locale.ROOT).contains(text)).toList();
    }

    /** CRM: the accounts of one client (a dependent drop-down). A plain JSON array. */
    @GetMapping("/crm/clients/{clientId}/accounts")
    public List<Account> accounts(@PathVariable String clientId, @RequestParam(required = false) String currency) {
        return ACCOUNTS.stream()
                .filter(a -> a.clientId().equals(clientId))
                .filter(a -> currency == null || currency.isBlank() || a.currency().equalsIgnoreCase(currency))
                .toList();
    }

    /** Reference data: issuers, with the list wrapped in an envelope ({@code data.items}) and paging details. */
    @GetMapping("/refdata/issuers")
    public Map<String, Object> issuers(@RequestParam(required = false, defaultValue = "") String q) {
        String text = q.toLowerCase(Locale.ROOT);
        List<Map<String, Object>> items = ISSUERS.stream().filter(i -> text.isEmpty() || String.valueOf(i.get("legalName")).toLowerCase(Locale.ROOT).contains(text)).toList();
        return Map.of("data", Map.of("items", items, "total", items.size(), "page", 1), "status", "OK");
    }

    /** HR directory: people, optionally of one role. */
    @GetMapping("/hr/people")
    public List<Map<String, Object>> people(@RequestParam(required = false, defaultValue = "") String role, @RequestParam(required = false, defaultValue = "") String q) {
        String text = q.toLowerCase(Locale.ROOT);
        return PEOPLE.stream()
                .filter(p -> role.isBlank() || role.equalsIgnoreCase(String.valueOf(p.get("role"))))
                .filter(p -> text.isEmpty() || String.valueOf(p.get("displayName")).toLowerCase(Locale.ROOT).contains(text))
                .toList();
    }
}
