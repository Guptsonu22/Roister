import { describe, expect, it } from "vitest";
import {
  QUALIFIED_CSV_HEADERS,
  escapeCsvCell,
  formatCsvRow,
  formatQualifiedLeadCsvLine,
} from "@/lib/csv/export";

describe("Qualified Leads CSV Export Utilities", () => {
  it("defines the expected 15 export columns", () => {
    expect(QUALIFIED_CSV_HEADERS).toHaveLength(15);
    expect(QUALIFIED_CSV_HEADERS[0]).toBe("First Name");
    expect(QUALIFIED_CSV_HEADERS[3]).toBe("Email");
    expect(QUALIFIED_CSV_HEADERS[5]).toBe("Company Name");
    expect(QUALIFIED_CSV_HEADERS[14]).toBe("Qualification Status");
  });

  it("handles nullish, numeric, RFC-4180 quoting, and formula injection in escapeCsvCell", () => {
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
    expect(escapeCsvCell(150)).toBe("150");
    expect(escapeCsvCell("Acme Corp")).toBe("Acme Corp");
    expect(escapeCsvCell('Acme, "Global"')).toBe('"Acme, ""Global"""');
    expect(escapeCsvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
    expect(escapeCsvCell("Clean\u0000Text")).toBe("CleanText");

    // Formula injection neutralization
    expect(escapeCsvCell("=CMD()")).toBe("'=CMD()");
    expect(escapeCsvCell("+1234")).toBe("'+1234");
    expect(escapeCsvCell("-100")).toBe("'-100");
    expect(escapeCsvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(escapeCsvCell("\r\n=1")).toBe('"\'\r\n=1"');
  });

  it("formats rows with comma delimiters and CRLF endings", () => {
    expect(formatCsvRow(["Jane", "Doe, PhD", 42])).toBe('Jane,"Doe, PhD",42\r\n');
    expect(formatCsvRow([...QUALIFIED_CSV_HEADERS])).toContain(
      "First Name,Last Name,Full Name,Email,Job Title,Company Name"
    );
    expect(formatCsvRow([...QUALIFIED_CSV_HEADERS]).endsWith("\r\n")).toBe(true);
  });

  it("prefers cleaned names, cleaned company name, and normalized domain in formatQualifiedLeadCsvLine", () => {
    const line = formatQualifiedLeadCsvLine({
      email: "jane@acme.io",
      cleanedFirstName: "Jane",
      cleanedLastName: "Smith",
      firstName: "Dr. Jane",
      lastName: "Smith",
      fullName: "Dr. Jane Smith",
      jobTitle: "VP, Demand Generation",
      cleanedCompanyName: "Acme",
      companyName: "Acme Inc.",
      normalizedCompanyDomain: "acme.com",
      companyDomain: "https://www.acme.com",
      industry: "B2B SaaS",
      employeeCount: 120,
      employeeCountRaw: "101-200",
      location: "Austin, TX",
      companyFitReason: "Matches 51-200 B2B SaaS ICP.",
      titleFitReason: "VP Demand Gen is a primary buyer.",
    });

    expect(line).toBe(
      'Jane,Smith,Jane Smith,jane@acme.io,"VP, Demand Generation",Acme,acme.com,B2B SaaS,120,"Austin, TX",fit,Matches 51-200 B2B SaaS ICP.,fit,VP Demand Gen is a primary buyer.,Qualified\r\n'
    );
  });

  it("falls back to raw values when cleaned fields are null", () => {
    const line = formatQualifiedLeadCsvLine({
      email: "john@example.com",
      cleanedFirstName: null,
      cleanedLastName: null,
      firstName: "John",
      lastName: null,
      fullName: "John Doe",
      jobTitle: "CTO",
      cleanedCompanyName: null,
      companyName: "Example",
      normalizedCompanyDomain: null,
      companyDomain: "example.com",
      industry: null,
      employeeCount: null,
      employeeCountRaw: "51-100",
      location: null,
      companyFitReason: null,
      titleFitReason: null,
    });

    expect(line).toBe(
      "John,,John,john@example.com,CTO,Example,example.com,,51-100,,fit,,fit,,Qualified\r\n"
    );
  });
});
