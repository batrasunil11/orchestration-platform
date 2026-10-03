package com.orchestration.platform.engine.lookups;

import com.orchestration.platform.engine.lookups.LookupService.Entry;
import java.util.List;
import java.util.Map;

/** Built-in reference data for the demos. Everything here is synthetic or public standard codes. */
final class StaticData {

    private StaticData() {
    }

    static final List<Entry> COUNTRIES = List.of(
            Entry.of("US", "United States"), Entry.of("GB", "United Kingdom"), Entry.of("DE", "Germany"), Entry.of("FR", "France"),
            Entry.of("CH", "Switzerland"), Entry.of("NL", "Netherlands"), Entry.of("LU", "Luxembourg"), Entry.of("IE", "Ireland"),
            Entry.of("IT", "Italy"), Entry.of("ES", "Spain"), Entry.of("SE", "Sweden"), Entry.of("DK", "Denmark"), Entry.of("NO", "Norway"),
            Entry.of("FI", "Finland"), Entry.of("AT", "Austria"), Entry.of("BE", "Belgium"), Entry.of("PT", "Portugal"), Entry.of("PL", "Poland"),
            Entry.of("CZ", "Czechia"), Entry.of("HU", "Hungary"), Entry.of("GR", "Greece"), Entry.of("TR", "Türkiye"), Entry.of("AE", "United Arab Emirates"),
            Entry.of("SA", "Saudi Arabia"), Entry.of("QA", "Qatar"), Entry.of("IL", "Israel"), Entry.of("ZA", "South Africa"), Entry.of("NG", "Nigeria"),
            Entry.of("KE", "Kenya"), Entry.of("EG", "Egypt"), Entry.of("IN", "India"), Entry.of("SG", "Singapore"), Entry.of("HK", "Hong Kong"),
            Entry.of("JP", "Japan"), Entry.of("KR", "South Korea"), Entry.of("CN", "China"), Entry.of("TW", "Taiwan"), Entry.of("AU", "Australia"),
            Entry.of("NZ", "New Zealand"), Entry.of("CA", "Canada"), Entry.of("MX", "Mexico"), Entry.of("BR", "Brazil"), Entry.of("AR", "Argentina"),
            Entry.of("CL", "Chile"), Entry.of("CO", "Colombia"), Entry.of("KY", "Cayman Islands"), Entry.of("BM", "Bermuda"), Entry.of("JE", "Jersey"),
            Entry.of("GG", "Guernsey"), Entry.of("VG", "British Virgin Islands"), Entry.of("MU", "Mauritius"), Entry.of("PA", "Panama"),
            Entry.of("IR", "Iran"), Entry.of("KP", "North Korea"), Entry.of("SY", "Syria"), Entry.of("CU", "Cuba"), Entry.of("RU", "Russia"),
            Entry.of("UA", "Ukraine"), Entry.of("BY", "Belarus"), Entry.of("VE", "Venezuela"), Entry.of("MM", "Myanmar"));

    static final List<Entry> CURRENCIES = List.of(
            Entry.of("USD", "US dollar"), Entry.of("EUR", "Euro"), Entry.of("GBP", "Pound sterling"), Entry.of("CHF", "Swiss franc"),
            Entry.of("JPY", "Japanese yen"), Entry.of("CAD", "Canadian dollar"), Entry.of("AUD", "Australian dollar"), Entry.of("NZD", "New Zealand dollar"),
            Entry.of("SEK", "Swedish krona"), Entry.of("NOK", "Norwegian krone"), Entry.of("DKK", "Danish krone"), Entry.of("PLN", "Polish złoty"),
            Entry.of("CZK", "Czech koruna"), Entry.of("HUF", "Hungarian forint"), Entry.of("TRY", "Turkish lira"), Entry.of("ZAR", "South African rand"),
            Entry.of("AED", "UAE dirham"), Entry.of("SAR", "Saudi riyal"), Entry.of("INR", "Indian rupee"), Entry.of("SGD", "Singapore dollar"),
            Entry.of("HKD", "Hong Kong dollar"), Entry.of("CNY", "Chinese yuan"), Entry.of("CNH", "Chinese yuan (offshore)"), Entry.of("KRW", "South Korean won"),
            Entry.of("TWD", "New Taiwan dollar"), Entry.of("MXN", "Mexican peso"), Entry.of("BRL", "Brazilian real"), Entry.of("ILS", "Israeli new shekel"),
            Entry.of("XAU", "Gold (troy ounce)"), Entry.of("XAG", "Silver (troy ounce)"));

    static final List<Entry> ENTITY_TYPES = List.of(
            Entry.of("CORPORATE", "Corporate"), Entry.of("BANK", "Bank"), Entry.of("BROKER_DEALER", "Broker-dealer"), Entry.of("ASSET_MANAGER", "Asset manager"),
            Entry.of("FUND", "Investment fund"), Entry.of("HEDGE_FUND", "Hedge fund"), Entry.of("PENSION_FUND", "Pension fund"), Entry.of("INSURER", "Insurance company"),
            Entry.of("SOVEREIGN", "Sovereign / central bank"), Entry.of("SUPRANATIONAL", "Supranational"), Entry.of("SPV", "Special purpose vehicle"),
            Entry.of("TRUST", "Trust"), Entry.of("PARTNERSHIP", "Partnership"), Entry.of("FAMILY_OFFICE", "Family office"), Entry.of("INDIVIDUAL", "Individual"));

    static final List<Entry> COUNTERPARTIES = List.of(
            cp("CP-1001", "Northwind Capital Partners LP", "US", "HEDGE_FUND", "549300NWCP0000000001"),
            cp("CP-1002", "Alpenbank AG", "CH", "BANK", "529900ALPB0000000002"),
            cp("CP-1003", "Thames Asset Management Ltd", "GB", "ASSET_MANAGER", "213800THAM0000000003"),
            cp("CP-1004", "Rheinland Pensionskasse", "DE", "PENSION_FUND", "391200RHPK0000000004"),
            cp("CP-1005", "Lion City Securities Pte", "SG", "BROKER_DEALER", "254900LCSP0000000005"),
            cp("CP-1006", "Meridian Global Macro Fund", "KY", "HEDGE_FUND", "549300MGMF0000000006"),
            cp("CP-1007", "Atlantic Re Holdings", "BM", "INSURER", "254900ATRH0000000007"),
            cp("CP-1008", "Boreal Sovereign Wealth Authority", "NO", "SOVEREIGN", "549300BSWA0000000008"),
            cp("CP-1009", "Delta Structured Products SPV 7", "IE", "SPV", "635400DSP70000000009"),
            cp("CP-1010", "Pacifica Family Office", "AU", "FAMILY_OFFICE", "549300PFO00000000010"),
            cp("CP-1011", "Sanctionov Trading House", "RU", "CORPORATE", "253400STH00000000011"),
            cp("CP-1012", "Keystone Infrastructure Fund III", "LU", "FUND", "222100KIF30000000012"));

    private static Entry cp(String id, String name, String country, String type, String lei) {
        return Entry.of(id, name, null, Map.of("country", country, "entityType", type, "lei", lei));
    }

    static final List<Entry> INSTRUMENTS = List.of(
            inst("US0378331005", "Apple Inc. common stock", "EQUITY", "USD"),
            inst("US5949181045", "Microsoft Corp. common stock", "EQUITY", "USD"),
            inst("DE0007164600", "SAP SE ordinary shares", "EQUITY", "EUR"),
            inst("GB0002634946", "BAE Systems plc", "EQUITY", "GBP"),
            inst("CH0012032048", "Roche Holding AG", "EQUITY", "CHF"),
            inst("US912828YK06", "US Treasury 1.75% 15-Nov-2029", "GOVT_BOND", "USD"),
            inst("DE0001102580", "Bund 0% 15-Aug-2031", "GOVT_BOND", "EUR"),
            inst("GB00BMBL1F74", "UK Gilt 0.25% 31-Jul-2031", "GOVT_BOND", "GBP"),
            inst("XS2345678901", "Alpenbank 3.5% 2030 senior unsecured", "CORP_BOND", "EUR"),
            inst("US023135BX96", "Amazon.com 4.65% 2029", "CORP_BOND", "USD"),
            inst("IE00B4L5Y983", "iShares Core MSCI World UCITS ETF", "ETF", "USD"),
            inst("LU0274208692", "Xtrackers MSCI World Swap UCITS ETF", "ETF", "EUR"),
            inst("US78378X1072", "SPDR S&P 500 ETF Trust", "ETF", "USD"),
            inst("XS1234567890", "Keystone Infra 5.25% 2035 project bond", "CORP_BOND", "USD"));

    private static Entry inst(String isin, String name, String assetClass, String currency) {
        return Entry.of(isin, name, null, Map.of("assetClass", assetClass, "currency", currency));
    }

    /** Desks (roots) and their books */
    static final List<Entry> BOOKS = List.of(
            Entry.of("DESK-EQ", "Equities desk"), Entry.of("DESK-FI", "Fixed income desk"), Entry.of("DESK-FX", "FX & rates desk"), Entry.of("DESK-TRSY", "Treasury"),
            Entry.of("EQ-CASH-US", "US cash equities", "DESK-EQ"), Entry.of("EQ-CASH-EU", "European cash equities", "DESK-EQ"), Entry.of("EQ-DERIV", "Equity derivatives", "DESK-EQ"),
            Entry.of("EQ-PB", "Prime brokerage", "DESK-EQ"),
            Entry.of("FI-GOVT", "Government bonds", "DESK-FI"), Entry.of("FI-CREDIT-IG", "Investment grade credit", "DESK-FI"), Entry.of("FI-CREDIT-HY", "High yield credit", "DESK-FI"),
            Entry.of("FI-EM", "Emerging markets debt", "DESK-FI"),
            Entry.of("FX-SPOT", "FX spot", "DESK-FX"), Entry.of("FX-FWD", "FX forwards and swaps", "DESK-FX"), Entry.of("RATES-IRS", "Interest rate swaps", "DESK-FX"),
            Entry.of("TRSY-LIQ", "Liquidity portfolio", "DESK-TRSY"), Entry.of("TRSY-FUND", "Funding book", "DESK-TRSY"));

    /** Group (root), holding companies, subsidiaries */
    static final List<Entry> LEGAL_ENTITIES = List.of(
            Entry.of("LE-GROUP", "Orchestration Financial Group plc"),
            Entry.of("LE-EU-HOLD", "OFG Europe Holdings B.V.", "LE-GROUP"), Entry.of("LE-US-HOLD", "OFG Americas Holdings Inc.", "LE-GROUP"), Entry.of("LE-APAC-HOLD", "OFG Asia Pacific Pte Ltd", "LE-GROUP"),
            Entry.of("LE-UK-BANK", "OFG Bank UK Ltd", "LE-EU-HOLD"), Entry.of("LE-DE-BANK", "OFG Bank Europe SE", "LE-EU-HOLD"), Entry.of("LE-LU-FUNDS", "OFG Fund Services S.A.", "LE-EU-HOLD"),
            Entry.of("LE-US-BD", "OFG Securities LLC", "LE-US-HOLD"), Entry.of("LE-US-AM", "OFG Asset Management Inc.", "LE-US-HOLD"),
            Entry.of("LE-SG-BANK", "OFG Bank Singapore Ltd", "LE-APAC-HOLD"), Entry.of("LE-HK-SEC", "OFG Securities (HK) Ltd", "LE-APAC-HOLD"), Entry.of("LE-JP-SEC", "OFG Securities Japan K.K.", "LE-APAC-HOLD"));

    static final List<Entry> DOCUMENT_TYPES = List.of(
            Entry.of("CERT_INCORPORATION", "Certificate of incorporation"), Entry.of("ARTICLES", "Articles of association"), Entry.of("REGISTER_DIRECTORS", "Register of directors"),
            Entry.of("REGISTER_SHAREHOLDERS", "Register of shareholders"), Entry.of("UBO_DECLARATION", "Beneficial ownership declaration"), Entry.of("FINANCIAL_STATEMENTS", "Audited financial statements"),
            Entry.of("PROOF_ADDRESS", "Proof of registered address"), Entry.of("BOARD_RESOLUTION", "Board resolution"), Entry.of("W8BEN_E", "W-8BEN-E"), Entry.of("W9", "W-9"),
            Entry.of("CRS_SELF_CERT", "CRS self-certification"), Entry.of("PASSPORT", "Passport of authorised signatory"), Entry.of("SOURCE_OF_WEALTH", "Source of wealth statement"));
}
