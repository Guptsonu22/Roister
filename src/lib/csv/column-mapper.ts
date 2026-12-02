export interface MappedLeadFields {
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  jobTitle: string | null;
  companyName: string | null;
  companyWebsite: string | null;
  companyDomain: string | null;
  companyDescription: string | null;
  industry: string | null;
  employeeCount: number | null;
  employeeCountRaw: string | null;
  location: string | null;
  sanitizedRawJson: Record<string, string>;
}

/**
 * Strips UTF-8 BOM and normalizes CSV column keys for alias matching.
 */
export function normalizeHeaderKey(header: string): string {
  return header
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function cleanHeaderNames(headers: string[]): string[] {
  return headers
    .map((h) => h.replace(/^\uFEFF/, "").trim())
    .filter((h) => h.length > 0);
}

/**
 * Removes null bytes that PostgreSQL JSONB/TEXT rejects and trims whitespace.
 */
export function sanitizeCell(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const cleaned = String(value).replace(/\u0000/g, "").trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function extractDomainFromUrlOrHost(
  websiteOrDomain: string | null
): string | null {
  if (!websiteOrDomain) return null;
  let candidate = websiteOrDomain.trim().toLowerCase();
  if (!candidate) return null;

  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    return host.includes(".") ? host : null;
  } catch {
    const stripped = websiteOrDomain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split(/[/?#]/)[0]
      ?.split(":")[0];
    return stripped && stripped.includes(".") ? stripped : null;
  }
}

export function parseExactEmployeeCount(
  value: string | null
): number | null {
  if (!value) return null;
  const normalized = value.replace(/,/g, "").trim();
  if (!/^\d+$/.test(normalized)) {
    return null;
  }
  const num = Number.parseInt(normalized, 10);
  if (!Number.isFinite(num) || num < 0 || num > 10_000_000) {
    return null;
  }
  return num;
}

const FIELD_ALIASES = {
  email: [
    "email",
    "email_address",
    "work_email",
    "e_mail",
    "contact_email",
    "lead_email",
    "primary_email",
    "business_email",
  ],
  firstName: ["first_name", "firstname", "given_name"],
  lastName: ["last_name", "lastname", "surname", "family_name"],
  fullName: ["full_name", "fullname", "name", "contact_name"],
  jobTitle: ["title", "job_title", "jobtitle", "role", "position"],
  companyName: [
    "company_name",
    "organization",
    "company",
    "company_name_for_emails",
    "account_name",
  ],
  companyWebsite: [
    "company_website",
    "website",
    "company_url",
    "website_url",
    "url",
  ],
  companyDomain: ["company_domain", "domain"],
  companyDescription: [
    "company_description",
    "description",
    "company_seo_description",
    "about",
  ],
  industry: ["company_industry", "industry", "company_industry_tags"],
  employeeSizeNumeric: [
    "company_size",
    "employees",
    "employee_count",
    "headcount",
  ],
  employeeRange: [
    "company_employee_count",
    "company_size_range",
    "employee_range",
  ],
  location: ["company_location", "location"],
  city: ["company_city", "city"],
  state: ["company_state", "state"],
  country: ["company_country", "country"],
} as const;

export function hasMappedEmailColumn(headers: string[]): boolean {
  const emailAliases = new Set<string>(FIELD_ALIASES.email);
  return headers.some((h) => emailAliases.has(normalizeHeaderKey(h)));
}

function pickFirst(
  normalizedRow: Map<string, string>,
  aliases: readonly string[]
): string | null {
  for (const alias of aliases) {
    const val = normalizedRow.get(alias);
    if (val) return val;
  }
  return null;
}

export function mapCsvRowToLeadFields(
  rawRow: Record<string, unknown>
): MappedLeadFields {
  const normalizedMap = new Map<string, string>();
  const sanitizedRawJson: Record<string, string> = {};

  for (const [rawKey, rawVal] of Object.entries(rawRow)) {
    const cleanKey = rawKey.replace(/^\uFEFF/, "").trim();
    if (!cleanKey) continue;

    const cleanVal = sanitizeCell(rawVal);
    if (cleanVal !== null) {
      sanitizedRawJson[cleanKey] = cleanVal;
      const normalizedKey = normalizeHeaderKey(cleanKey);
      if (normalizedKey && !normalizedMap.has(normalizedKey)) {
        normalizedMap.set(normalizedKey, cleanVal);
      }
    }
  }

  const email = pickFirst(normalizedMap, FIELD_ALIASES.email);
  const firstName = pickFirst(normalizedMap, FIELD_ALIASES.firstName);
  const lastName = pickFirst(normalizedMap, FIELD_ALIASES.lastName);
  const fullName =
    pickFirst(normalizedMap, FIELD_ALIASES.fullName) ??
    ([firstName, lastName].filter(Boolean).join(" ") || null);

  const jobTitle = pickFirst(normalizedMap, FIELD_ALIASES.jobTitle);
  const companyName = pickFirst(normalizedMap, FIELD_ALIASES.companyName);
  const companyWebsite = pickFirst(normalizedMap, FIELD_ALIASES.companyWebsite);
  const explicitDomain = pickFirst(normalizedMap, FIELD_ALIASES.companyDomain);
  const companyDomain =
    extractDomainFromUrlOrHost(explicitDomain) ??
    extractDomainFromUrlOrHost(companyWebsite);

  const companyDescription = pickFirst(
    normalizedMap,
    FIELD_ALIASES.companyDescription
  );
  const industry = pickFirst(normalizedMap, FIELD_ALIASES.industry);

  const numericSizeRaw = pickFirst(
    normalizedMap,
    FIELD_ALIASES.employeeSizeNumeric
  );
  const rangeSizeRaw = pickFirst(normalizedMap, FIELD_ALIASES.employeeRange);

  const employeeCount =
    parseExactEmployeeCount(numericSizeRaw) ??
    parseExactEmployeeCount(rangeSizeRaw);

  const employeeCountRaw = rangeSizeRaw ?? numericSizeRaw ?? null;

  const directLocation = pickFirst(normalizedMap, FIELD_ALIASES.location);
  const composedLocation = [
    pickFirst(normalizedMap, FIELD_ALIASES.city),
    pickFirst(normalizedMap, FIELD_ALIASES.state),
    pickFirst(normalizedMap, FIELD_ALIASES.country),
  ]
    .filter(Boolean)
    .join(", ");

  const location = directLocation ?? (composedLocation || null);

  return {
    email,
    firstName,
    lastName,
    fullName,
    jobTitle,
    companyName,
    companyWebsite,
    companyDomain,
    companyDescription,
    industry,
    employeeCount,
    employeeCountRaw,
    location,
    sanitizedRawJson,
  };
}
