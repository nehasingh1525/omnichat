const SECRET_PATTERNS = [
  /sk-[a-zA-Z0-9_-]{12,}/g,
  /sk-ant-[a-zA-Z0-9_-]{12,}/g,
  /xai-[a-zA-Z0-9_-]{12,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /Bearer\s+[a-zA-Z0-9._~+/=-]{12,}/gi,
  /("?(?:api[_-]?key|authorization|x-api-key|password|secret|token)"?\s*[:=]\s*["']?)([^"'\s,}]+)/gi,
];

export function redactSecrets(input: string): string {
  let out = input;
  for (let i = 0; i < SECRET_PATTERNS.length; i++) {
    const pattern = SECRET_PATTERNS[i];
    if (i === SECRET_PATTERNS.length - 1) {
      out = out.replace(pattern, "$1[REDACTED]");
    } else if (i === 4) {
      out = out.replace(pattern, "Bearer [REDACTED]");
    } else {
      out = out.replace(pattern, "[REDACTED]");
    }
  }
  return out;
}
