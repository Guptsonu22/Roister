import { describe, expect, it } from "vitest";
import {
  AiClientError,
  extractJsonFromModelText,
  StructuredAiClient,
} from "@/lib/ai/client";
import { buildCompanyFitBatchMessages, computeCompanyKey } from "@/lib/ai/prompts";
import { AsyncSemaphore } from "@/lib/ai/rate-limiter";
import {
  batchFitResponseSchema,
  singleFitResultSchema,
} from "@/lib/ai/schemas";

describe("AI JSON Extraction & Zod Validation", () => {
  it("parses raw JSON and markdown-fenced JSON", () => {
    expect(
      extractJsonFromModelText('{"classification":"fit","reason":"Matches ICP"}')
    ).toEqual({ classification: "fit", reason: "Matches ICP" });

    expect(
      extractJsonFromModelText(
        'Here is the output:\n```json\n{"classification":"no_fit","reason":"Wrong industry"}\n```'
      )
    ).toEqual({ classification: "no_fit", reason: "Wrong industry" });
  });

  it("throws AiClientError on malformed JSON", () => {
    expect(() => extractJsonFromModelText("not valid json at all")).toThrowError(
      AiClientError
    );
  });

  it("retries HTTP 429 and malformed JSON, and rejects invalid classification values", async () => {
    let callCount = 0;
    const mockFetch: typeof fetch = async () => {
      callCount++;
      if (callCount === 1) {
        return new Response("Rate limit exceeded", {
          status: 429,
          headers: { "retry-after": "0" },
        });
      }
      if (callCount === 2) {
        return new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: "broken { json" }] } },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      classification: "fit",
                      reason: "B2B SaaS in target employee range",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    };

    const client = new StructuredAiClient({
      provider: "gemini",
      model: "gemini-3-flash-preview",
      apiKey: "test-key",
      concurrency: 2,
      fetcher: mockFetch,
    });

    const result = await client.generateJson({
      systemInstruction: "Classify company",
      userPrompt: "Test",
      schema: singleFitResultSchema,
      maxRetries: 3,
    });

    expect(callCount).toBe(3);
    expect(result.data).toEqual({
      classification: "fit",
      reason: "B2B SaaS in target employee range",
    });
  });

  it("throws explicit error instead of falling back to no_fit when Zod validation fails", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  results: [
                    { id: "c1", classification: "maybe", reason: "Unclear" },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200 }
      );

    const client = new StructuredAiClient({
      provider: "openai",
      model: "gpt-4o-mini",
      apiKey: "test-openai-key",
      concurrency: 1,
      fetcher: mockFetch,
    });

    await expect(
      client.generateJson({
        systemInstruction: "Classify",
        userPrompt: "Test",
        schema: batchFitResponseSchema,
        maxRetries: 0,
      })
    ).rejects.toThrowError(/Zod validation/);
  });
});

describe("Concurrency Limiter & Company Deduplication", () => {
  it("bounds simultaneous executions to maxConcurrency", async () => {
    const semaphore = new AsyncSemaphore(2);
    let active = 0;
    let peak = 0;

    await Promise.all(
      Array.from({ length: 6 }, () =>
        semaphore.run(async () => {
          active++;
          peak = Math.max(peak, active);
          await new Promise((r) => setTimeout(r, 15));
          active--;
        })
      )
    );

    expect(peak).toBe(2);
  });

  it("computes deterministic companyKey and formats prompt batch messages", () => {
    const k1 = computeCompanyKey({
      companyName: "TeraSky",
      companyDomain: "terasky.com",
      industry: "IT Services",
      employeeCount: 139,
      employeeCountRaw: "201-500",
      location: "New York, US",
      companyDescription: "Cloud & AI execution partner",
    });
    const k2 = computeCompanyKey({
      companyName: " terasky ",
      companyDomain: "TERASKY.COM",
      industry: "it services",
      employeeCount: 139,
      employeeCountRaw: "201-500",
      location: "new york, us",
      companyDescription: "Cloud & AI execution partner",
    });

    expect(k1).toBe(k2);

    const msg = buildCompanyFitBatchMessages({
      companyFitPrompt: "Evaluate SaaS/Consulting companies 51-200 employees.",
      segmentDescription: "North America & Europe",
      companies: [
        {
          id: k1,
          companyName: "TeraSky",
          companyDomain: "terasky.com",
          companyWebsite: "http://www.terasky.com",
          industry: "IT Services",
          employeeCount: 139,
          employeeCountRaw: "201-500",
          location: "New York, US",
          companyDescription: "Cloud & AI execution partner",
        },
      ],
    });

    expect(msg.userPrompt).toContain("TeraSky");
    expect(msg.systemInstruction).toContain('"fit" | "no_fit"');
  });
});
