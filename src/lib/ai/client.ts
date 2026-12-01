import { ZodType } from "zod";
import { getServerEnv } from "@/lib/env";
import {
  AsyncSemaphore,
  computeBackoffMs,
  RateLimitCoordinator,
  sleep,
} from "@/lib/ai/rate-limiter";

export class AiClientError extends Error {
  public readonly code: string;
  public readonly retryable: boolean;
  public readonly statusCode?: number;

  constructor(
    message: string,
    options: { code: string; retryable: boolean; statusCode?: number }
  ) {
    super(message);
    this.name = "AiClientError";
    this.code = options.code;
    this.retryable = options.retryable;
    this.statusCode = options.statusCode;
  }
}

export interface AiJsonRequestOptions<T> {
  systemInstruction: string;
  userPrompt: string;
  schema: ZodType<T>;
  temperature?: number;
  maxRetries?: number;
  timeoutMs?: number;
}

export interface AiJsonResult<T> {
  data: T;
  provider: "gemini" | "openai";
  model: string;
}

export type FetchLike = typeof fetch;

/**
 * Extracts and parses a JSON object from raw model text, stripping optional
 * markdown code fences or surrounding commentary.
 */
export function extractJsonFromModelText(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new AiClientError("AI model returned an empty response.", {
      code: "AI_EMPTY_RESPONSE",
      retryable: true,
    });
  }

  // Try direct JSON parse first
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip ```json ... ``` fence if present
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch?.[1]) {
      try {
        return JSON.parse(fenceMatch[1].trim());
      } catch {
        // Fall through to brace extraction
      }
    }

    // Attempt outermost JSON object or array extraction
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
      } catch {
        // Fall through to error
      }
    }

    throw new AiClientError("AI model returned malformed JSON.", {
      code: "AI_MALFORMED_JSON",
      retryable: true,
    });
  }
}

export interface AiClientConfig {
  provider: "gemini" | "openai";
  model: string;
  apiKey: string;
  concurrency: number;
  fetcher?: FetchLike;
}

export class StructuredAiClient {
  private readonly semaphore: AsyncSemaphore;
  private readonly rateLimiter: RateLimitCoordinator;
  private readonly fetcher: FetchLike;

  constructor(private readonly config: AiClientConfig) {
    if (!config.apiKey.trim()) {
      throw new AiClientError(
        `Missing API key for AI provider "${config.provider}". Configure ${
          config.provider === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY"
        } in .env.`,
        { code: "AI_MISSING_CREDENTIALS", retryable: false }
      );
    }

    this.semaphore = new AsyncSemaphore(config.concurrency);
    this.rateLimiter = new RateLimitCoordinator(150);
    this.fetcher = config.fetcher ?? fetch;
  }

  get model(): string {
    return this.config.model;
  }

  get provider(): "gemini" | "openai" {
    return this.config.provider;
  }

  get concurrency(): number {
    return this.config.concurrency;
  }

  async generateJson<T>(
    options: AiJsonRequestOptions<T>
  ): Promise<AiJsonResult<T>> {
    const maxRetries = options.maxRetries ?? 3;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      try {
        return await this.semaphore.run(async () => {
          await this.rateLimiter.waitTurn();
          const rawText =
            this.config.provider === "openai"
              ? await this.callOpenAi(options)
              : await this.callGemini(options);

          const parsedJson = extractJsonFromModelText(rawText);
          const validated = options.schema.safeParse(parsedJson);
          if (!validated.success) {
            const issueSummary = validated.error.issues
              .slice(0, 3)
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join("; ");
            throw new AiClientError(
              `AI response failed Zod validation: ${issueSummary}`,
              { code: "AI_SCHEMA_MISMATCH", retryable: true }
            );
          }

          return {
            data: validated.data,
            provider: this.config.provider,
            model: this.config.model,
          };
        });
      } catch (err) {
        lastError = err;
        const isRetryable =
          err instanceof AiClientError
            ? err.retryable
            : err instanceof Error && err.name === "AbortError";

        if (!isRetryable || attempt > maxRetries) {
          throw err instanceof AiClientError
            ? err
            : new AiClientError(
                err instanceof Error ? err.message : "AI request failed.",
                { code: "AI_REQUEST_FAILED", retryable: false }
              );
        }

        const backoffMs = computeBackoffMs(attempt);
        if (err instanceof AiClientError && err.statusCode === 429) {
          this.rateLimiter.triggerCooldown(backoffMs);
        }
        await sleep(backoffMs);
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new AiClientError("AI request exhausted retries.", {
          code: "AI_RETRY_EXHAUSTED",
          retryable: false,
        });
  }

  private async callGemini<T>(
    options: AiJsonRequestOptions<T>
  ): Promise<string> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.config.model
    )}:generateContent`;

    const response = await this.fetcher(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": this.config.apiKey,
      },
      signal: AbortSignal.timeout(options.timeoutMs ?? 45_000),
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: options.systemInstruction }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: options.userPrompt }],
          },
        ],
        generationConfig: {
          temperature: options.temperature ?? 0.1,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!response.ok) {
      await this.throwHttpError("gemini", response);
    }

    const json = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        finishReason?: string;
      }>;
    };

    const text = json.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("")
      .trim();

    if (!text) {
      throw new AiClientError(
        `Gemini returned no text content (finishReason: ${
          json.candidates?.[0]?.finishReason ?? "unknown"
        }).`,
        { code: "AI_EMPTY_RESPONSE", retryable: true }
      );
    }

    return text;
  }

  private async callOpenAi<T>(
    options: AiJsonRequestOptions<T>
  ): Promise<string> {
    const response = await this.fetcher(
      "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        signal: AbortSignal.timeout(options.timeoutMs ?? 45_000),
        body: JSON.stringify({
          model: this.config.model,
          temperature: options.temperature ?? 0.1,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: options.systemInstruction },
            { role: "user", content: options.userPrompt },
          ],
        }),
      }
    );

    if (!response.ok) {
      await this.throwHttpError("openai", response);
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };

    const text = json.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new AiClientError("OpenAI returned an empty message content.", {
        code: "AI_EMPTY_RESPONSE",
        retryable: true,
      });
    }
    return text;
  }

  private async throwHttpError(
    provider: string,
    response: Response
  ): Promise<never> {
    let errorDetail = "";
    try {
      const bodyText = await response.text();
      errorDetail = bodyText.slice(0, 300);
    } catch {
      // Ignore read errors
    }

    const status = response.status;
    if (status === 429) {
      const retryAfter = response.headers.get("retry-after");
      const delay = computeBackoffMs(1, retryAfter, 1500);
      this.rateLimiter.triggerCooldown(delay);
      throw new AiClientError(
        `${provider} rate limit exceeded (HTTP 429). ${errorDetail}`,
        { code: "AI_RATE_LIMITED", retryable: true, statusCode: 429 }
      );
    }

    const retryable = status >= 500 || status === 408;
    throw new AiClientError(
      `${provider} API error (HTTP ${status}): ${errorDetail || response.statusText}`,
      {
        code: `AI_HTTP_${status}`,
        retryable,
        statusCode: status,
      }
    );
  }
}

export function createAiClientFromEnv(fetcher?: FetchLike): StructuredAiClient {
  const env = getServerEnv();
  const provider = env.AI_PROVIDER;
  const apiKey =
    provider === "openai" ? env.OPENAI_API_KEY : env.GEMINI_API_KEY;

  return new StructuredAiClient({
    provider,
    model: env.AI_MODEL,
    apiKey,
    concurrency: env.AI_CONCURRENCY,
    fetcher,
  });
}
