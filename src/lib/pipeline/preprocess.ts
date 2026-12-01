import type { LeadFinalStatus, PreprocessingStatus } from "@prisma/client";

export interface EmailPreprocessingOutcome {
  preprocessingStatus: PreprocessingStatus;
  finalStatus: LeadFinalStatus;
  emailNormalized: string | null;
  dropReason: string | null;
}

const DOMAIN_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

/**
 * Validates email addresses strictly enough to catch malformed addresses
 * such as "not-an-email", "a@b", "user@.com", or whitespace-containing strings.
 */
export function isValidEmailAddress(rawEmail: string): boolean {
  const email = rawEmail.trim();
  if (!email || email.length > 254) return false;
  if (/\s/.test(email)) return false;

  const atParts = email.split("@");
  if (atParts.length !== 2) return false;

  const [localPart, domainPart] = atParts;
  if (!localPart || localPart.length > 64) return false;
  if (
    localPart.startsWith(".") ||
    localPart.endsWith(".") ||
    localPart.includes("..")
  ) {
    return false;
  }

  if (!/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(localPart)) {
    return false;
  }

  if (!domainPart || domainPart.length > 253 || !domainPart.includes(".")) {
    return false;
  }

  const labels = domainPart.split(".");
  if (labels.length < 2) return false;

  for (const label of labels) {
    if (!DOMAIN_LABEL_REGEX.test(label)) {
      return false;
    }
  }

  const tld = labels[labels.length - 1];
  if (!tld || tld.length < 2 || /^\d+$/.test(tld)) {
    return false;
  }

  return true;
}

export function normalizeEmail(rawEmail: string): string {
  return rawEmail.trim().toLowerCase();
}

/**
 * Applies the Phase 3 preprocessing rules in exact order:
 * 1. Blank email -> DROPPED_BLANK_EMAIL
 * 2. Malformed email -> DROPPED_MALFORMED_EMAIL
 * 3. Case-insensitive duplicate email -> DROPPED_DUPLICATE_EMAIL
 * 4. Valid -> VALID
 */
export function evaluateLeadPreprocessing(
  rawEmail: string | null | undefined,
  seenEmailsNormalized: Set<string>
): EmailPreprocessingOutcome {
  const trimmed = rawEmail?.trim() ?? "";

  if (!trimmed) {
    return {
      preprocessingStatus: "DROPPED_BLANK_EMAIL",
      finalStatus: "DROPPED_PREPROCESSING",
      emailNormalized: null,
      dropReason: "Blank email address",
    };
  }

  if (!isValidEmailAddress(trimmed)) {
    return {
      preprocessingStatus: "DROPPED_MALFORMED_EMAIL",
      finalStatus: "DROPPED_PREPROCESSING",
      emailNormalized: null,
      dropReason: `Malformed email address: ${trimmed}`,
    };
  }

  const normalized = normalizeEmail(trimmed);

  if (seenEmailsNormalized.has(normalized)) {
    return {
      preprocessingStatus: "DROPPED_DUPLICATE_EMAIL",
      finalStatus: "DROPPED_PREPROCESSING",
      emailNormalized: normalized,
      dropReason: `Duplicate email address (case-insensitive): ${normalized}`,
    };
  }

  seenEmailsNormalized.add(normalized);

  return {
    preprocessingStatus: "VALID",
    finalStatus: "PENDING",
    emailNormalized: normalized,
    dropReason: null,
  };
}
