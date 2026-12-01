export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(
    message: string,
    options: { code?: string; status?: number; details?: unknown } = {}
  ) {
    super(message);
    this.name = "ApiClientError";
    this.code = options.code ?? "API_ERROR";
    this.status = options.status ?? 500;
    this.details = options.details;
  }
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export async function apiFetch<T>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<T> {
  const isFormData =
    typeof FormData !== "undefined" && init?.body instanceof FormData;

  const headers = new Headers(init?.headers);
  if (!isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(input, {
    ...init,
    headers,
  });

  let payload: ApiEnvelope<T> | null = null;
  try {
    payload = (await response.json()) as ApiEnvelope<T>;
  } catch {
    throw new ApiClientError(
      `Request failed with status ${response.status}.`,
      { status: response.status }
    );
  }

  if (!response.ok || !payload.ok || payload.data === undefined) {
    throw new ApiClientError(
      payload.error?.message ?? `Request failed with status ${response.status}.`,
      {
        code: payload.error?.code,
        status: response.status,
        details: payload.error?.details,
      }
    );
  }

  return payload.data;
}
