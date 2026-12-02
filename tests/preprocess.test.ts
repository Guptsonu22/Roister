import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import {
  cleanHeaderNames,
  extractDomainFromUrlOrHost,
  hasMappedEmailColumn,
  mapCsvRowToLeadFields,
  parseExactEmployeeCount,
} from "@/lib/csv/column-mapper";
import {
  evaluateLeadPreprocessing,
  isValidEmailAddress,
  normalizeEmail,
} from "@/lib/pipeline/preprocess";

describe("Email Preprocessing Rules", () => {
  it("drops blank and whitespace-only emails", () => {
    const seen = new Set<string>();
    expect(evaluateLeadPreprocessing("", seen).preprocessingStatus).toBe(
      "DROPPED_BLANK_EMAIL"
    );
    expect(evaluateLeadPreprocessing("   ", seen).preprocessingStatus).toBe(
      "DROPPED_BLANK_EMAIL"
    );
    expect(evaluateLeadPreprocessing(null, seen).preprocessingStatus).toBe(
      "DROPPED_BLANK_EMAIL"
    );
  });

  it("drops malformed email addresses including missing TLD", () => {
    const seen = new Set<string>();
    for (const bad of [
      "not-an-email",
      "a@b",
      "b@b",
      "c@b",
      "jane@.com",
      "jane@acme.",
      "jane doe@acme.com",
      "jane..doe@acme.com",
    ]) {
      expect(isValidEmailAddress(bad)).toBe(false);
      const outcome = evaluateLeadPreprocessing(bad, seen);
      expect(outcome.preprocessingStatus).toBe("DROPPED_MALFORMED_EMAIL");
      expect(outcome.finalStatus).toBe("DROPPED_PREPROCESSING");
      expect(outcome.dropReason).toContain("Malformed email");
    }
  });

  it("detects duplicate emails case-insensitively and preserves first valid lead", () => {
    const seen = new Set<string>();
    const first = evaluateLeadPreprocessing("Jane@Acme.com", seen);
    const second = evaluateLeadPreprocessing("  jane@acme.com ", seen);
    const third = evaluateLeadPreprocessing("JANE@ACME.COM", seen);

    expect(first.preprocessingStatus).toBe("VALID");
    expect(first.emailNormalized).toBe("jane@acme.com");
    expect(second.preprocessingStatus).toBe("DROPPED_DUPLICATE_EMAIL");
    expect(third.preprocessingStatus).toBe("DROPPED_DUPLICATE_EMAIL");
    expect(normalizeEmail("  Test@Example.IO ")).toBe("test@example.io");
  });
});

describe("Column Mapper & Domain/Employee Helpers", () => {
  it("strips UTF-8 BOM from CSV headers and maps sample CSV columns", () => {
    const cleaned = cleanHeaderNames(["\uFEFFFirst Name", "Email", "Title"]);
    expect(cleaned).toEqual(["First Name", "Email", "Title"]);

    const mapped = mapCsvRowToLeadFields({
      "\uFEFFFirst Name": "Yev",
      "Last Name": "Berman",
      Title: "Director of Sales Engineering",
      Email: "yev@terasky.com",
      "Company Name": "TeraSky",
      "Company Employee Count": "201-500",
      "Company Size": "139",
      "Company Website": "http://www.terasky.com",
      "Company Industry": "it services and it consulting",
      "Company Location": "New York, New York, United States",
    });

    expect(mapped.firstName).toBe("Yev");
    expect(mapped.email).toBe("yev@terasky.com");
    expect(mapped.companyDomain).toBe("terasky.com");
    expect(mapped.employeeCount).toBe(139);
    expect(mapped.employeeCountRaw).toBe("201-500");
    expect(extractDomainFromUrlOrHost("https://www.acme.io/about")).toBe(
      "acme.io"
    );
    expect(parseExactEmployeeCount("1,250")).toBe(1250);
    expect(parseExactEmployeeCount("201-500")).toBeNull();
  });

  it("correctly preprocesses representative lead CSV fixtures with drops and deduplication", () => {
    const raw = [
      "First Name,Last Name,Email,Title,Company Name,Company Website,Industry,Company Headcount",
      "Jane,Doe,jane@acme.com,VP Sales,Acme Inc,https://acme.com,B2B SaaS,120",
      "Blank,User,,CTO,Northwind LLC,https://northwind.io,Software,80",
      "Malformed,User,not-an-email,CMO,Example Ltd.,https://example.com,Consulting,60",
      "Duplicate,Case,JANE@ACME.COM,Director of Sales,Acme Inc,https://acme.com,B2B SaaS,120",
      "Alex,Rivera,alex@northwind.io,VP Engineering,Northwind LLC,https://northwind.io,Software,80",
    ].join("\n");

    const records = parse(raw, {
      bom: true,
      columns: true,
      skip_empty_lines: true,
      relax_column_count: true,
    }) as Array<Record<string, unknown>>;

    const seen = new Set<string>();
    const counts = {
      total: 0,
      blank: 0,
      malformed: 0,
      duplicate: 0,
      valid: 0,
    };

    for (const row of records) {
      counts.total++;
      const mapped = mapCsvRowToLeadFields(row);
      const outcome = evaluateLeadPreprocessing(mapped.email, seen);
      if (outcome.preprocessingStatus === "DROPPED_BLANK_EMAIL") counts.blank++;
      else if (outcome.preprocessingStatus === "DROPPED_MALFORMED_EMAIL")
        counts.malformed++;
      else if (outcome.preprocessingStatus === "DROPPED_DUPLICATE_EMAIL")
        counts.duplicate++;
      else if (outcome.preprocessingStatus === "VALID") counts.valid++;
    }

    expect(counts.total).toBe(5);
    expect(counts.blank).toBe(1);
    expect(counts.malformed).toBe(1);
    expect(counts.duplicate).toBe(1);
    expect(counts.valid).toBe(2);
  });

  it("detects email column headers and rejects missing-email schemas cleanly", () => {
    expect(hasMappedEmailColumn(["First Name", "Email", "Company Name"])).toBe(true);
    expect(hasMappedEmailColumn(["First Name", "Work Email"])).toBe(true);
    expect(hasMappedEmailColumn(["Lead Email", "Title"])).toBe(true);
    expect(hasMappedEmailColumn(["E-mail", "Company"])).toBe(true);
    expect(hasMappedEmailColumn(["First Name", "Last Name", "Company Name"])).toBe(
      false
    );
  });
});
