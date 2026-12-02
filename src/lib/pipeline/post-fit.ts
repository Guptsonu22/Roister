import { PERSONAL_EMAIL_PROVIDERS } from "@/lib/constants";
import { extractDomainFromUrlOrHost } from "@/lib/csv/column-mapper";

const PERSONAL_PROVIDER_SET = new Set<string>(PERSONAL_EMAIL_PROVIDERS);

// Known multi-part public suffixes so domains like acme.co.uk extract "acme" rather than "co"
const MULTI_PART_PUBLIC_SUFFIXES = new Set<string>([
  "co.uk",
  "org.uk",
  "me.uk",
  "ac.uk",
  "gov.uk",
  "net.uk",
  "com.au",
  "net.au",
  "org.au",
  "edu.au",
  "co.in",
  "net.in",
  "org.in",
  "firm.in",
  "co.jp",
  "ne.jp",
  "or.jp",
  "ac.jp",
  "com.br",
  "net.br",
  "org.br",
  "com.mx",
  "co.nz",
  "net.nz",
  "org.nz",
  "co.za",
  "co.il",
  "org.il",
  "com.sg",
  "com.hk",
  "com.tw",
  "com.ar",
  "com.tr",
  "co.kr",
  "com.cn",
  "com.my",
  "com.ph",
  "co.id",
  "co.th",
  "com.ua",
  "com.vn",
  "com.pk",
  "com.ng",
  "com.eg",
  "co.ke",
  "co.at",
  "com.pl",
  "com.pe",
  "com.co",
]);

const NAME_PREFIX_REGEX =
  /^(?:professor|prof|doctor|dr|mrs|miss|mr|ms|sir)(?:[.,](?=\s|$)|(?=\s))/i;

const EMOJI_AND_SYMBOL_REGEX =
  /[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{So}\u{FE0E}\u{FE0F}\u{200D}•·|!@#$%^&*()_+=\[\]{};:"<>/?~`\\]/gu;

const NON_BRAND_PAREN_TAGS = new Set<string>([
  "us",
  "usa",
  "uk",
  "u.s.",
  "u.k.",
  "eu",
  "apac",
  "emea",
  "latam",
  "global",
  "international",
  "canada",
  "india",
  "germany",
  "france",
  "australia",
  "singapore",
  "private",
  "public",
  "hq",
]);

// Legal suffixes ordered longest/multi-word first, allowing periods & commas
const COMPANY_SUFFIX_PATTERNS: RegExp[] = [
  /(?:,|\s)+\b(?:gmbh\s*&\s*co\.?\s*kg)\.?$/i,
  /(?:,|\s)+\b(?:s\.?\s*a\.?\s*de\s*c\.?\s*v\.?)\.?$/i,
  /(?:,|\s)+\b(?:pte\.?\s+ltd\.?|pvt\.?\s+ltd\.?|co\.?,?\s+ltd\.?|pty\.?\s+ltd\.?|co\.?,?\s+inc\.?)\.?$/i,
  /(?:,|\s)+\b(?:incorporated|corporation|limited|company|l\.?l\.?c\.?|l\.?l\.?p\.?|p\.?l\.?c\.?|p\.?c\.?|l\.?p\.?|gmbh|corp\.?|inc\.?|ltd\.?|pte\.?|pvt\.?|s\.?a\.?|b\.?v\.?|n\.?v\.?|a\.?g\.?|s\.?r\.?l\.?|sas|co\.?)\.?$/i,
];

const PROMO_CUE_REGEX =
  /\b(powered\s+by|ai-powered|ai\s+driven|formerly|official|we\s+help|your\s+#?1|the\s+#?1|built\s+for|designed\s+for|all-in-one)\b|^(?:leading|modern|next-gen|cloud-based)\b/i;

export interface DomainParts {
  full: string;
  registrable: string;
  label: string;
  suffix: string;
}

export function extractEmailDomain(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.lastIndexOf("@");
  if (atIdx === -1) return null;
  const domain = trimmed.slice(atIdx + 1).replace(/\.+$/, "");
  return domain.includes(".") ? domain : null;
}

export function normalizeCompanyDomain(
  domainOrWebsite: string | null | undefined
): string | null {
  return extractDomainFromUrlOrHost(domainOrWebsite ?? null);
}

export function splitDomainParts(domain: string): DomainParts {
  const clean = domain.trim().toLowerCase().replace(/^www\./, "");
  const parts = clean.split(".").filter(Boolean);
  if (parts.length < 2) {
    return { full: clean, registrable: clean, label: clean, suffix: "" };
  }

  const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
  if (parts.length >= 3 && MULTI_PART_PUBLIC_SUFFIXES.has(lastTwo)) {
    const label = parts[parts.length - 3];
    return {
      full: clean,
      registrable: `${label}.${lastTwo}`,
      label,
      suffix: lastTwo,
    };
  }

  const label = parts[parts.length - 2];
  const suffix = parts[parts.length - 1];
  return {
    full: clean,
    registrable: `${label}.${suffix}`,
    label,
    suffix,
  };
}

export function checkPersonalEmail(
  emailDomain: string,
  companyDomain: string | null
): { passed: boolean; exceptionApplied: boolean; reason: string | null } {
  const emailParts = splitDomainParts(emailDomain);
  const companyParts = companyDomain ? splitDomainParts(companyDomain) : null;

  const isPublicMailbox =
    PERSONAL_PROVIDER_SET.has(emailDomain) ||
    PERSONAL_PROVIDER_SET.has(emailParts.registrable);

  if (!isPublicMailbox) {
    return { passed: true, exceptionApplied: false, reason: null };
  }

  // Exception: Allow a personal-provider domain when it is also the company's own domain
  if (
    companyParts &&
    (emailDomain === companyParts.full ||
      emailParts.registrable === companyParts.registrable)
  ) {
    return { passed: true, exceptionApplied: true, reason: null };
  }

  return {
    passed: false,
    exceptionApplied: false,
    reason: `Personal email provider "${emailDomain}" excluded (company domain: ${
      companyDomain ?? "none"
    }).`,
  };
}

export function checkEmailDomainMatch(
  emailOrDomain: string,
  companyDomain: string | null
): { matched: boolean; reason: string | null } {
  if (!companyDomain) {
    return {
      matched: false,
      reason: `Cannot verify email domain "${emailOrDomain}": missing company domain/website.`,
    };
  }

  const rawDomain = emailOrDomain.includes("@")
    ? emailOrDomain.slice(emailOrDomain.lastIndexOf("@") + 1)
    : emailOrDomain;
  const cleanEmail = rawDomain.trim().toLowerCase().replace(/^www\./, "");
  const cleanCompany = companyDomain.trim().toLowerCase().replace(/^www\./, "");

  if (cleanEmail === cleanCompany) {
    return { matched: true, reason: null };
  }

  if (
    cleanEmail.endsWith(`.${cleanCompany}`) ||
    cleanCompany.endsWith(`.${cleanEmail}`)
  ) {
    return { matched: true, reason: null };
  }

  const emailParts = splitDomainParts(cleanEmail);
  const companyParts = splitDomainParts(cleanCompany);

  if (emailParts.registrable === companyParts.registrable) {
    return { matched: true, reason: null };
  }

  // Allow different TLDs for the same company (e.g. pat@acme.io + acme.com)
  if (
    emailParts.label.length >= 2 &&
    emailParts.label === companyParts.label
  ) {
    return { matched: true, reason: null };
  }

  // Allow exact hyphen-normalized domain label match for longer names (e.g. smart-con.com vs smartcon.io)
  const emailDehyphen = emailParts.label.replace(/-/g, "");
  const companyDehyphen = companyParts.label.replace(/-/g, "");
  if (
    emailDehyphen.length >= 4 &&
    emailDehyphen === companyDehyphen
  ) {
    return { matched: true, reason: null };
  }

  return {
    matched: false,
    reason: `Email domain "${cleanEmail}" does not match company domain "${cleanCompany}".`,
  };
}

/**
 * Cleans a person name per the assignment specification:
 * - Removes prefixes: Dr, Prof, Professor, Mr, Mrs, Ms, Miss, Sir (period optional)
 * - Removes emojis and unwanted symbols
 * - If a prefix or symbol was removed and more than one word remains, keeps only the first word
 *   (e.g. "Dr. Mary Ann" -> "Mary", while "Jane Smith" stays "Jane Smith")
 */
export function cleanPersonName(rawName: string | null | undefined): string | null {
  if (!rawName) return null;
  const original = rawName.trim();
  if (!original) return null;

  let removedPrefixOrSymbol = false;

  const withoutSymbols = original.replace(EMOJI_AND_SYMBOL_REGEX, () => {
    removedPrefixOrSymbol = true;
    return " ";
  });

  let working = withoutSymbols.replace(/\s+/g, " ").trim();

  // Iteratively strip stacked prefixes (e.g., "Prof. Dr. John")
  while (true) {
    const match = working.match(NAME_PREFIX_REGEX);
    if (!match) break;
    removedPrefixOrSymbol = true;
    working = working.slice(match[0].length).replace(/^[\s.,-]+/, "").trim();
  }

  // Trim stray leading/trailing punctuation
  working = working.replace(/^[\s.,-]+|[\s.,-]+$/g, "").trim();
  if (!working) return null;

  const words = working.split(/\s+/).filter(Boolean);
  if (removedPrefixOrSymbol && words.length > 1) {
    return words[0] ?? null;
  }

  return words.join(" ");
}

export function cleanLeadPersonNames(input: {
  firstName: string | null | undefined;
  lastName: string | null | undefined;
  fullName: string | null | undefined;
}): {
  cleanedFirstName: string | null;
  cleanedLastName: string | null;
} {
  if (input.firstName?.trim()) {
    const cleanedFirstName = cleanPersonName(input.firstName);
    const cleanedLastName = cleanPersonName(input.lastName);
    return { cleanedFirstName, cleanedLastName };
  }

  const cleanedSingle = cleanPersonName(input.fullName);
  return {
    cleanedFirstName: cleanedSingle,
    cleanedLastName: cleanPersonName(input.lastName),
  };
}

function stripCompanyLegalSuffixes(input: string): string {
  let working = input.trim();
  let changed = true;

  while (changed) {
    changed = false;
    for (const pattern of COMPANY_SUFFIX_PATTERNS) {
      const next = working.replace(pattern, "").trim();
      if (next !== working && next.length > 0) {
        working = next.replace(/[,\s]+$/, "").trim();
        changed = true;
        break;
      }
    }
  }

  return working.replace(/[,\s]+$/, "").trim();
}

/**
 * Cleans company names per the assignment specification:
 * - Removes emojis and decorative symbols
 * - Handles parenthetical brand names like "TFWW, Inc (TForce Worldwide)" -> "TForce Worldwide"
 * - Removes promotional headlines like "Forceget Supply Chain Logistics - Powered by AI" -> "Forceget Supply Chain Logistics"
 * - Removes legal suffixes like Ltd, Pte Ltd, Co Ltd, Inc, LLC, LLP (with commas/periods)
 */
export function cleanCompanyName(
  rawCompany: string | null | undefined
): string | null {
  if (!rawCompany) return null;
  let working = rawCompany
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\u{FE0E}\u{FE0F}\u{200D}★☆✓✔✕✖✗•·]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!working) return null;

  // Handle parenthetical DBA / brand patterns such as "TFWW, Inc (TForce Worldwide)" vs "Golden Star Technology Inc (GST)"
  const parenMatch = working.match(
    /^(.*?)\s*\(([^()]{2,90})\)\s*((?:,?\s*(?:inc|llc|ltd|llp|corp|co)\.?)*)$/i
  );
  if (parenMatch) {
    const outerLeft = (parenMatch[1] ?? "").trim();
    const innerText = (parenMatch[2] ?? "").trim();
    const outerLeftClean = stripCompanyLegalSuffixes(outerLeft);
    const outerAlnumLen = outerLeftClean.replace(/[^a-zA-Z0-9]/g, "").length;
    const innerAlnumLen = innerText.replace(/[^a-zA-Z0-9]/g, "").length;
    const innerLower = innerText.toLowerCase();

    const isTagOrRegion =
      NON_BRAND_PAREN_TAGS.has(innerLower) ||
      /^(?:formerly|now|aka|part\s+of|subsidiary|division)\b/i.test(innerLower);

    if (isTagOrRegion) {
      working = `${outerLeft} ${parenMatch[3] ?? ""}`.trim();
    } else if (
      outerAlnumLen > 0 &&
      outerAlnumLen <= 8 &&
      innerAlnumLen >= outerAlnumLen + 4
    ) {
      working = innerText;
    } else if (
      innerAlnumLen > 0 &&
      innerAlnumLen <= 6 &&
      outerAlnumLen >= innerAlnumLen + 4 &&
      /^[A-Z0-9&.\-\s]+$/.test(innerText)
    ) {
      working = `${outerLeft} ${parenMatch[3] ?? ""}`.trim();
    }
  }

  // Remove promotional headlines separated by pipes, em-dashes, or promotional hyphenated taglines
  working = working.replace(/\s+(?:\||—|–)\s+.+$/, "").trim();

  const dashSplit = working.match(/^(.+?)\s+-\s+(.+)$/);
  if (dashSplit) {
    const left = dashSplit[1].trim();
    const right = dashSplit[2].trim();
    if (PROMO_CUE_REGEX.test(right) && left.length >= 4) {
      working = left;
    }
  }

  working = stripCompanyLegalSuffixes(working);
  return working.length > 0 ? working : null;
}

export interface PostFitEvaluationInput {
  email: string | null;
  emailNormalized: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  companyName: string | null;
  companyDomain: string | null;
  companyWebsite: string | null;
  companyFit: "PENDING" | "FIT" | "NO_FIT" | "ERROR";
  titleFit: "PENDING" | "SKIPPED" | "FIT" | "NO_FIT" | "ERROR";
}

export interface PostFitEvaluationResult {
  postFitStatus:
    | "PASSED"
    | "DROPPED_PERSONAL_EMAIL"
    | "DROPPED_DOMAIN_MISMATCH";
  postFitReason: string;
  emailDomain: string | null;
  normalizedCompanyDomain: string | null;
  cleanedFirstName: string | null;
  cleanedLastName: string | null;
  cleanedCompanyName: string | null;
  qualified: boolean;
  finalStatus: "QUALIFIED" | "DROPPED_POST_FIT";
}

export function evaluateLeadPostFit(
  lead: PostFitEvaluationInput
): PostFitEvaluationResult {
  const emailDomain = extractEmailDomain(lead.emailNormalized ?? lead.email);
  const normalizedCompanyDomain =
    normalizeCompanyDomain(lead.companyDomain) ??
    normalizeCompanyDomain(lead.companyWebsite);

  const { cleanedFirstName, cleanedLastName } = cleanLeadPersonNames({
    firstName: lead.firstName,
    lastName: lead.lastName,
    fullName: lead.fullName,
  });
  const cleanedCompanyName = cleanCompanyName(lead.companyName);

  if (!emailDomain) {
    return {
      postFitStatus: "DROPPED_DOMAIN_MISMATCH",
      postFitReason: "Unable to extract email domain.",
      emailDomain: null,
      normalizedCompanyDomain,
      cleanedFirstName,
      cleanedLastName,
      cleanedCompanyName,
      qualified: false,
      finalStatus: "DROPPED_POST_FIT",
    };
  }

  const personalCheck = checkPersonalEmail(
    emailDomain,
    normalizedCompanyDomain
  );
  if (!personalCheck.passed) {
    return {
      postFitStatus: "DROPPED_PERSONAL_EMAIL",
      postFitReason:
        personalCheck.reason ?? "Personal email provider is not allowed.",
      emailDomain,
      normalizedCompanyDomain,
      cleanedFirstName,
      cleanedLastName,
      cleanedCompanyName,
      qualified: false,
      finalStatus: "DROPPED_POST_FIT",
    };
  }

  const domainCheck = checkEmailDomainMatch(
    emailDomain,
    normalizedCompanyDomain
  );
  if (!domainCheck.matched) {
    return {
      postFitStatus: "DROPPED_DOMAIN_MISMATCH",
      postFitReason:
        domainCheck.reason ?? "Email domain does not match company domain.",
      emailDomain,
      normalizedCompanyDomain,
      cleanedFirstName,
      cleanedLastName,
      cleanedCompanyName,
      qualified: false,
      finalStatus: "DROPPED_POST_FIT",
    };
  }

  const allFitPassed =
    lead.companyFit === "FIT" && lead.titleFit === "FIT";

  return {
    postFitStatus: "PASSED",
    postFitReason: personalCheck.exceptionApplied
      ? "Passed with company-domain personal provider exception and domain verification."
      : "Passed personal email, company domain matching, and cleaning checks.",
    emailDomain,
    normalizedCompanyDomain,
    cleanedFirstName,
    cleanedLastName,
    cleanedCompanyName,
    qualified: allFitPassed,
    finalStatus: allFitPassed ? "QUALIFIED" : "DROPPED_POST_FIT",
  };
}
