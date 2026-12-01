export const PERSONAL_EMAIL_PROVIDERS = [
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "ymail.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "protonmail.com",
  "proton.me",
] as const;

export const NAME_PREFIXES = [
  "dr",
  "prof",
  "professor",
  "mr",
  "mrs",
  "ms",
  "miss",
  "sir",
] as const;

export const COMPANY_LEGAL_SUFFIXES = [
  "pte ltd",
  "co ltd",
  "pty ltd",
  "ltd",
  "inc",
  "llc",
  "llp",
  "corp",
  "corporation",
  "plc",
  "gmbh",
  "co",
  "lp",
  "sa",
  "bv",
] as const;

export const DEFAULT_BATCH_SIZE = 150;
export const MIN_BATCH_SIZE = 100;
export const MAX_BATCH_SIZE = 250;
export const CSV_INGEST_CHUNK_SIZE = 250;
