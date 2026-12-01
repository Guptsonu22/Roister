import crypto from "node:crypto";

export interface CompanyFitInputItem {
  id: string;
  companyName: string | null;
  companyDomain: string | null;
  companyWebsite: string | null;
  industry: string | null;
  employeeCount: number | null;
  employeeCountRaw: string | null;
  location: string | null;
  companyDescription: string | null;
  extraMetadata?: Record<string, string>;
}

export interface TitleFitInputItem {
  id: string;
  jobTitle: string | null;
  companyName: string | null;
  industry: string | null;
  seniority?: string | null;
  department?: string | null;
}

export function computeCompanyKey(item: {
  companyName: string | null;
  companyDomain: string | null;
  industry: string | null;
  employeeCount: number | null;
  employeeCountRaw: string | null;
  location: string | null;
  companyDescription: string | null;
}): string {
  const parts = [
    (item.companyName ?? "").trim().toLowerCase(),
    (item.companyDomain ?? "").trim().toLowerCase(),
    (item.industry ?? "").trim().toLowerCase(),
    String(item.employeeCount ?? ""),
    (item.employeeCountRaw ?? "").trim().toLowerCase(),
    (item.location ?? "").trim().toLowerCase(),
    (item.companyDescription ?? "").trim().toLowerCase().slice(0, 400),
  ].join("|");

  return crypto.createHash("sha256").update(parts).digest("hex").slice(0, 32);
}

export function buildIcpPromptGenerationMessages(input: {
  campaignName: string;
  segmentDescription: string | null;
  icpRawText: string;
}): { systemInstruction: string; userPrompt: string } {
  const systemInstruction = `You are a B2B Revenue Operations strategist.
Analyze the provided Ideal Customer Profile (ICP) document and campaign segment details, and output strictly valid JSON with:
1. "icpSummary": structured extraction of the ICP (organization, overview, targetIndustries, employeeSizeRange, targetGeographies, primaryDecisionMakers, secondaryDecisionMakers, positiveSignals, disqualifyingSignals).
2. "companyFitPrompt": clear, actionable classification instructions for evaluating whether a B2B company matches the ICP and campaign segment based on company description, industry, employee count/size, location, products/services, and disqualifying signals.
3. "titleFitPrompt": clear, actionable classification instructions for evaluating whether an individual lead's job title matches the target decision makers defined in the ICP and campaign segment.

Rules:
- Keep both prompts concise, deterministic, and unambiguous so an evaluation model can classify items as "fit" or "no_fit".
- Incorporate both the ICP PDF rules AND any campaign segment description overrides/refinements.
- Return ONLY JSON matching the exact schema.`;

  const userPrompt = `Campaign Name: ${input.campaignName}
Campaign Segment Details: ${
    input.segmentDescription?.trim() || "None specified beyond the ICP PDF."
  }

Extracted ICP PDF Content:
"""
${input.icpRawText.slice(0, 20000)}
"""

Return a JSON object with keys:
{
  "icpSummary": {
    "organization": "string",
    "overview": "string",
    "targetIndustries": ["string"],
    "employeeSizeRange": "string",
    "targetGeographies": ["string"],
    "primaryDecisionMakers": ["string"],
    "secondaryDecisionMakers": ["string"],
    "positiveSignals": ["string"],
    "disqualifyingSignals": ["string"]
  },
  "companyFitPrompt": "string",
  "titleFitPrompt": "string"
}`;

  return { systemInstruction, userPrompt };
}

export function buildCompanyFitBatchMessages(input: {
  companyFitPrompt: string;
  segmentDescription: string | null;
  companies: CompanyFitInputItem[];
}): { systemInstruction: string; userPrompt: string } {
  const systemInstruction = `You are an automated B2B Company-Fit qualification classifier.
Follow the Campaign Company-Fit Prompt strictly to classify each company as "fit" or "no_fit".

Output requirements:
- Return strictly valid JSON with shape:
  { "results": [ { "id": "<company_id>", "classification": "fit" | "no_fit", "reason": "<concise 1-2 sentence explanation>" } ] }
- Include EVERY input "id" exactly once in "results".
- Allowed classification values are strictly "fit" or "no_fit".
- Evaluate company description, industry, employee count/headcount range, location, products/services, and any disqualifying criteria.`;

  const serializedCompanies = input.companies.map((c) => ({
    id: c.id,
    companyName: c.companyName,
    domain: c.companyDomain,
    website: c.companyWebsite,
    industry: c.industry,
    employeeCount: c.employeeCount,
    employeeSizeRange: c.employeeCountRaw,
    location: c.location,
    description: c.companyDescription?.slice(0, 1200) ?? null,
    ...(c.extraMetadata && Object.keys(c.extraMetadata).length > 0
      ? { additionalInfo: c.extraMetadata }
      : {}),
  }));

  const userPrompt = `Campaign Company-Fit Instructions:
"""
${input.companyFitPrompt}
"""

Campaign Segment Details:
${input.segmentDescription?.trim() || "None"}

Companies to evaluate (${input.companies.length}):
${JSON.stringify(serializedCompanies, null, 2)}`;

  return { systemInstruction, userPrompt };
}

export function buildTitleFitBatchMessages(input: {
  titleFitPrompt: string;
  segmentDescription: string | null;
  titles: TitleFitInputItem[];
}): { systemInstruction: string; userPrompt: string } {
  const systemInstruction = `You are an automated B2B Title-Fit qualification classifier.
Follow the Campaign Title-Fit Prompt strictly to classify each job title as "fit" or "no_fit" against the ICP's target decision makers.

Output requirements:
- Return strictly valid JSON with shape:
  { "results": [ { "id": "<item_id>", "classification": "fit" | "no_fit", "reason": "<concise 1-2 sentence explanation>" } ] }
- Include EVERY input "id" exactly once in "results".
- Allowed classification values are strictly "fit" or "no_fit".`;

  const userPrompt = `Campaign Title-Fit Instructions:
"""
${input.titleFitPrompt}
"""

Campaign Segment Details:
${input.segmentDescription?.trim() || "None"}

Job Titles to evaluate (${input.titles.length}):
${JSON.stringify(input.titles, null, 2)}`;

  return { systemInstruction, userPrompt };
}
