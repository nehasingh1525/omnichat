import { SsrfError, validateExternalUrl } from "../security/ssrf.js";
import { redactSecrets } from "../security/redact.js";
import { ProviderAdapterError, type ProviderRuntimeConfig } from "./types.js";

export function buildAuthHeaders(cfg: ProviderRuntimeConfig): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...cfg.customHeaders,
  };

  if (cfg.apiKey) {
    switch (cfg.authType) {
      case "bearer":
        headers["Authorization"] = `Bearer ${cfg.apiKey}`;
        break;
      case "x_api_key":
        headers[cfg.authHeaderName || "x-api-key"] = cfg.apiKey;
        break;
      case "api_key_header":
        headers[cfg.authHeaderName || "X-API-Key"] = cfg.apiKey;
        break;
      case "basic": {
        const encoded = Buffer.from(cfg.apiKey.includes(":") ? cfg.apiKey : `${cfg.apiKey}:`).toString("base64");
        headers["Authorization"] = `Basic ${encoded}`;
        break;
      }
      case "query_param":
      case "none":
        break;
    }
  }
  return headers;
}

export function classifyHttpError(status: number, bodyText: string, providerName: string): ProviderAdapterError {
  const safeBody = redactSecrets(bodyText).slice(0, 400);
  let extractedMsg = "";
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === "string") extractedMsg = parsed.error;
    else if (parsed.error?.message) extractedMsg = parsed.error.message;
    else if (parsed.message) extractedMsg = parsed.message;
  } catch {
    extractedMsg = safeBody;
  }
  const detail = redactSecrets(extractedMsg || safeBody || `HTTP ${status}`).slice(0, 350);

  if (status === 401 || status === 403) {
    return new ProviderAdapterError(
      "AUTH_ERROR",
      `${providerName} authentication failed (${status}): ${detail}`,
      { status, retryable: false }
    );
  }
  if (status === 404) {
    return new ProviderAdapterError(
      "INVALID_MODEL",
      `${providerName} endpoint or model not found (404): ${detail}`,
      { status, retryable: false }
    );
  }
  if (status === 429) {
    return new ProviderAdapterError(
      "RATE_LIMIT",
      `${providerName} rate limit exceeded (429): ${detail}`,
      { status, retryable: true }
    );
  }
  if (status === 400 || status === 422) {
    return new ProviderAdapterError(
      "BAD_REQUEST",
      `${providerName} rejected the request (${status}): ${detail}`,
      { status, retryable: false }
    );
  }
  if (status >= 500) {
    return new ProviderAdapterError(
      "PROVIDER_ERROR",
      `${providerName} server error (${status}): ${detail}`,
      { status, retryable: true }
    );
  }
  return new ProviderAdapterError(
    "PROVIDER_ERROR",
    `${providerName} returned HTTP ${status}: ${detail}`,
    { status, retryable: false }
  );
}

export function normalizeThrownError(err: unknown, providerName: string): ProviderAdapterError {
  if (err instanceof ProviderAdapterError) return err;
  if (err instanceof SsrfError) {
    return new ProviderAdapterError("SSRF_BLOCKED", err.message, { retryable: false });
  }
  if (err instanceof Error) {
    if (err.name === "AbortError") {
      return new ProviderAdapterError("ABORTED", `${providerName} request was cancelled or timed out.`, {
        retryable: false,
      });
    }
    if (err.name === "TimeoutError") {
      return new ProviderAdapterError("TIMEOUT", `${providerName} request timed out.`, {
        retryable: true,
      });
    }
    return new ProviderAdapterError("NETWORK_ERROR", redactSecrets(`${providerName}: ${err.message}`), {
      retryable: true,
    });
  }
  return new ProviderAdapterError("PROVIDER_ERROR", `${providerName} encountered an unknown error.`);
}

export interface FetchOptions {
  method: string;
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
  maxRetries: number;
  signal?: AbortSignal;
  providerName: string;
}

export async function safeProviderFetch(url: string, opts: FetchOptions): Promise<Response> {
  // Always validate target URL against SSRF rules before opening connection
  await validateExternalUrl(url);

  let attempt = 0;
  let lastError: ProviderAdapterError | null = null;

  while (attempt <= opts.maxRetries) {
    attempt += 1;
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(new DOMException("Request timed out", "TimeoutError")), opts.timeoutMs);

    const onExternalAbort = () => timeoutController.abort(opts.signal?.reason ?? new DOMException("Aborted", "AbortError"));
    if (opts.signal) {
      if (opts.signal.aborted) {
        clearTimeout(timer);
        throw new ProviderAdapterError("ABORTED", `${opts.providerName} request cancelled.`);
      }
      opts.signal.addEventListener("abort", onExternalAbort, { once: true });
    }

    try {
      const response = await fetch(url, {
        method: opts.method,
        headers: opts.headers,
        body: opts.body,
        signal: timeoutController.signal,
        redirect: "manual",
      });

      // Refuse unexpected redirects to prevent SSRF via 30x redirects
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (location) {
          throw new ProviderAdapterError(
            "SSRF_BLOCKED",
            `${opts.providerName} returned a redirect (${response.status}), which is blocked for security. Configure the final endpoint URL directly.`
          );
        }
      }

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        const apiErr = classifyHttpError(response.status, text, opts.providerName);
        if (apiErr.retryable && attempt <= opts.maxRetries) {
          lastError = apiErr;
          await sleepWithAbort(350 * Math.pow(2, attempt - 1), opts.signal);
          continue;
        }
        throw apiErr;
      }

      return response;
    } catch (err) {
      if (opts.signal?.aborted) {
        throw new ProviderAdapterError("ABORTED", `${opts.providerName} request cancelled.`);
      }
      const normalized =
        err instanceof ProviderAdapterError
          ? err
          : timeoutController.signal.aborted &&
            (timeoutController.signal.reason as { name?: string } | undefined)?.name === "TimeoutError"
          ? new ProviderAdapterError("TIMEOUT", `${opts.providerName} request timed out after ${opts.timeoutMs}ms.`, {
              retryable: true,
            })
          : normalizeThrownError(err, opts.providerName);

      if (normalized.retryable && attempt <= opts.maxRetries) {
        lastError = normalized;
        await sleepWithAbort(350 * Math.pow(2, attempt - 1), opts.signal);
        continue;
      }
      throw normalized;
    } finally {
      clearTimeout(timer);
      if (opts.signal) {
        opts.signal.removeEventListener("abort", onExternalAbort);
      }
    }
  }

  throw lastError ?? new ProviderAdapterError("PROVIDER_ERROR", `${opts.providerName} failed after retries.`);
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (signal) {
      const onAbort = () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      };
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

export interface SseEvent {
  event?: string;
  data: string;
}

export async function* parseSseStream(
  body: ReadableStream<Uint8Array>
): AsyncGenerator<SseEvent, void, unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? "";

      for (const block of parts) {
        if (!block.trim()) continue;
        let eventName: string | undefined;
        const dataLines: string[] = [];
        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith(":")) continue;
          if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            dataLines.push(line.slice(5).trimStart());
          }
        }
        if (dataLines.length > 0) {
          yield { event: eventName, data: dataLines.join("\n") };
        }
      }
    }

    // Flush trailing buffered event
    const trailing = buffer.trim();
    if (trailing) {
      let eventName: string | undefined;
      const dataLines: string[] = [];
      for (const line of trailing.split(/\r?\n/)) {
        if (line.startsWith("event:")) eventName = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
      }
      if (dataLines.length > 0) {
        yield { event: eventName, data: dataLines.join("\n") };
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function getByPath(obj: unknown, pathStr: string | undefined): unknown {
  if (!obj || !pathStr) return undefined;
  const segments = pathStr.split(".").map((s) => s.trim()).filter(Boolean);
  let cur: unknown = obj;
  for (const seg of segments) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) return undefined;
      cur = cur[idx];
    } else if (typeof cur === "object") {
      cur = (cur as Record<string, unknown>)[seg];
    } else {
      return undefined;
    }
  }
  return cur;
}

export function setByPath(target: Record<string, unknown>, pathStr: string, value: unknown): void {
  const segments = pathStr.split(".").map((s) => s.trim()).filter(Boolean);
  if (segments.length === 0) return;
  let cur: Record<string, unknown> = target;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    if (seg === "__proto__" || seg === "constructor" || seg === "prototype") return;
    if (typeof cur[seg] !== "object" || cur[seg] === null || Array.isArray(cur[seg])) {
      cur[seg] = {};
    }
    cur = cur[seg] as Record<string, unknown>;
  }
  const leaf = segments[segments.length - 1];
  if (leaf === "__proto__" || leaf === "constructor" || leaf === "prototype") return;
  cur[leaf] = value;
}
