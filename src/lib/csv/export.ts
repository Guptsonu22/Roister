export interface ExportableQualifiedLead {
  email: string | null;
  cleanedFirstName: string | null;
  cleanedLastName: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  jobTitle: string | null;
  cleanedCompanyName: string | null;
  companyName: string | null;
  normalizedCompanyDomain: string | null;
  companyDomain: string | null;
  industry: string | null;
  employeeCount: number | null;
  employeeCountRaw: string | null;
  location: string | null;
  companyFitReason: string | null;
  titleFitReason: string | null;
}

export const QUALIFIED_CSV_HEADERS = [
  "First Name",
  "Last Name",
  "Full Name",
  "Email",
  "Job Title",
  "Company Name",
  "Company Domain",
  "Industry",
  "Employee Count",
  "Location",
  "Company Fit",
  "Company Fit Reason",
  "Title Fit",
  "Title Fit Reason",
  "Qualification Status",
] as const;

/**
 * Escapes an individual CSV cell according to RFC-4180 and neutralizes
 * spreadsheet formula injection characters (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);

  let str = String(value).replace(/\u0000/g, "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCsvRow(values: Array<string | number | null | undefined>): string {
  return `${values.map(escapeCsvCell).join(",")}\r\n`;
}

export function formatQualifiedLeadCsvLine(
  lead: ExportableQualifiedLead
): string {
  const firstName = lead.cleanedFirstName ?? lead.firstName ?? "";
  const lastName = lead.cleanedLastName ?? lead.lastName ?? "";
  const fullName =
    [firstName, lastName].filter(Boolean).join(" ").trim() ||
    lead.fullName ||
    "";
  const companyName = lead.cleanedCompanyName ?? lead.companyName ?? "";
  const domain = lead.normalizedCompanyDomain ?? lead.companyDomain ?? "";
  const employees =
    lead.employeeCount !== null && lead.employeeCount !== undefined
      ? lead.employeeCount
      : (lead.employeeCountRaw ?? "");

  return formatCsvRow([
    firstName,
    lastName,
    fullName,
    lead.email ?? "",
    lead.jobTitle ?? "",
    companyName,
    domain,
    lead.industry ?? "",
    employees,
    lead.location ?? "",
    "fit",
    lead.companyFitReason ?? "",
    "fit",
    lead.titleFitReason ?? "",
    "Qualified",
  ]);
}
